const User = require('../models/User');
const Listing = require('../models/Listing');
const Message = require('../models/Message');
const Conversation = require('../models/Conversation');
const FlaggedMessage = require('../models/FlaggedMessage');
const { sendNotification, getIO } = require('../utils/notifications');
const { sanitizeMessage } = require('../services/chatGuardrails');
const mongoose = require('mongoose');

const ensureConversation = async ({ senderId, receiverId, listingId }) => {
    const conversationId = [senderId.toString(), receiverId.toString()].sort().join('-');
    const update = {
        $setOnInsert: {
            participants: [senderId, receiverId],
            createdBy: senderId,
        },
    };
    if (listingId) update.$set = { listing: listingId };

    const conversation = await Conversation.findOneAndUpdate(
        { _id: conversationId },
        update,
        { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    return conversation;
};

// POST /api/messages/conversations — create or retrieve a chat before its first message.
exports.startConversation = async (req, res, next) => {
    try {
        const { otherUserId, listingId } = req.body;
        const senderId = req.user._id;

        if (!mongoose.isValidObjectId(otherUserId)) {
            return res.status(400).json({ success: false, message: 'A valid conversation participant is required.' });
        }
        if (otherUserId.toString() === senderId.toString()) {
            return res.status(400).json({ success: false, message: 'You cannot start a conversation with yourself.' });
        }

        const receiver = await User.findById(otherUserId).select('_id');
        if (!receiver) return res.status(404).json({ success: false, message: 'User not found.' });

        if (listingId) {
            if (!mongoose.isValidObjectId(listingId)) {
                return res.status(400).json({ success: false, message: 'Invalid listing.' });
            }
            const listing = await Listing.findById(listingId).select('owner');
            if (!listing) return res.status(404).json({ success: false, message: 'Listing not found.' });
            if (listing.owner.toString() !== otherUserId.toString()) {
                return res.status(400).json({ success: false, message: 'The recipient does not own this listing.' });
            }
        }

        const conversation = await ensureConversation({ senderId, receiverId: otherUserId, listingId });
        res.status(201).json({ success: true, conversation });
    } catch (err) {
        next(err);
    }
};

// POST /api/messages
exports.sendMessage = async (req, res, next) => {
    try {
        const { receiverId, content, listingId } = req.body;
        const senderId = req.user._id;

        if (!mongoose.isValidObjectId(receiverId)) {
            return res.status(400).json({ success: false, message: 'A valid message recipient is required.' });
        }
        if (receiverId.toString() === senderId.toString()) {
            return res.status(400).json({ success: false, message: 'You cannot message yourself.' });
        }
        if (!content || typeof content !== 'string' || !content.trim()) {
            return res.status(400).json({ success: false, message: 'Message content is required' });
        }

        if (listingId) {
            if (!mongoose.isValidObjectId(listingId)) {
                return res.status(400).json({ success: false, message: 'Invalid listing.' });
            }
            const listing = await Listing.findById(listingId).select('owner');
            if (!listing) return res.status(404).json({ success: false, message: 'Listing not found.' });
            if (listing.owner.toString() !== receiverId.toString()) {
                return res.status(400).json({ success: false, message: 'The recipient does not own this listing.' });
            }
        }

        await ensureConversation({ senderId, receiverId, listingId });

        // Create a unique conversation ID (alphabetical order of IDs to be consistent)
        const conversationId = [senderId.toString(), receiverId.toString()].sort().join('-');

        // ── Chat Guardrails: sanitize message before saving ──
        const sanitization = await sanitizeMessage(content, {
            senderId: senderId.toString(),
            receiverId: receiverId.toString(),
        });

        const finalContent = sanitization.wasModified
            ? sanitization.sanitized
            : content;

        const message = await Message.create({
            conversationId,
            sender: senderId,
            receiver: receiverId,
            content: finalContent,
            listing: listingId
        });
        await Conversation.findByIdAndUpdate(conversationId, {
            $set: { lastMessage: message._id },
        });

        const populatedMessage = await Message.findById(message._id)
            .populate('sender', 'name avatar')
            .populate('listing', 'title images pricePerDay');

        // If content was redacted, log the flagged message
        if (sanitization.wasModified) {
            await FlaggedMessage.create({
                messageId: message._id,
                conversationId,
                sender: senderId,
                receiver: receiverId,
                originalContent: content,
                sanitizedContent: finalContent,
                detectedPatterns: sanitization.patterns,
            }).catch(err => {
                // Non-critical — don't fail the message send
                console.error('[ChatGuardrails] Failed to log flagged message:', err.message);
            });
        }

        // Build notification content (use sanitized version)
        const notifContent = finalContent.length > 50 ? finalContent.substring(0, 50) + '...' : finalContent;

        // Trigger notification
        await sendNotification({
            recipient: receiverId,
            sender: senderId,
            type: 'message',
            title: `New message from ${req.user.name}`,
            content: notifContent,
            link: `/messages?id=${conversationId}`
        });

        // Include warning in response if content was modified
        const response = { success: true, message };
        if (sanitization.warning) {
            response.warning = sanitization.warning;
        }

        const io = getIO();
        if (io) {
            io.to(receiverId.toString()).emit('new_message', populatedMessage);
            io.to(senderId.toString()).emit('new_message', populatedMessage);
        }

        response.message = populatedMessage;
        res.status(201).json(response);
    } catch (err) {
        next(err);
    }
};

// GET /api/messages/conversations
exports.getConversations = async (req, res, next) => {
    try {
        const userId = req.user._id;

        // Find all unique conversation IDs for the user
        const conversations = await Message.aggregate([
            { $match: { $or: [{ sender: userId }, { receiver: userId }] } },
            { $sort: { createdAt: -1 } },
            {
                $group: {
                    _id: '$conversationId',
                    lastMessage: { $first: '$$ROOT' },
                    unreadCount: {
                        $sum: { $cond: [{ $and: [{ $eq: ['$receiver', userId] }, { $eq: ['$isRead', false] }] }, 1, 0] }
                    }
                }
            },
            { $sort: { 'lastMessage.createdAt': -1 } }
        ]);

        const emptyConversations = await Conversation.find({ participants: userId, lastMessage: { $exists: false } })
            .populate('listing', 'title images pricePerDay')
            .lean();

        // Populate other user info
        const populated = await Promise.all(conversations.map(async (conv) => {
            const otherUserId = conv.lastMessage.sender.toString() === userId.toString()
                ? conv.lastMessage.receiver
                : conv.lastMessage.sender;

            const otherUser = await User.findById(otherUserId).select('name avatar');
            return {
                ...conv,
                otherUser
            };
        }));

        const populatedIds = new Set(populated.map(conv => conv._id));
        const empty = await Promise.all(emptyConversations
            .filter(conv => !populatedIds.has(conv._id))
            .map(async (conv) => {
                const otherUserId = conv.participants.find(id => id.toString() !== userId.toString());
                const otherUser = await User.findById(otherUserId).select('name avatar');
                return {
                    _id: conv._id,
                    lastMessage: {
                        content: '',
                        sender: conv.createdBy.toString(),
                        createdAt: conv.createdAt,
                    },
                    unreadCount: 0,
                    otherUser,
                    listing: conv.listing,
                };
            }));

        res.json({
            success: true,
            conversations: [...populated, ...empty].sort((a, b) =>
                new Date(b.lastMessage.createdAt) - new Date(a.lastMessage.createdAt)
            ),
        });
    } catch (err) {
        next(err);
    }
};

// GET /api/messages/:conversationId
exports.getMessages = async (req, res, next) => {
    try {
        const { conversationId } = req.params;
        const userId = req.user._id;

        // Verify user is part of conversation
        if (!conversationId.split('-').includes(userId.toString())) {
            return res.status(403).json({ success: false, message: 'Not authorized' });
        }

        const messages = await Message.find({ conversationId })
            .sort('createdAt')
            .populate('sender', 'name avatar')
            .populate('listing', 'title images pricePerDay');

        // Mark as read
        await Message.updateMany(
            { conversationId, receiver: userId, isRead: false },
            { isRead: true }
        );

        res.json({ success: true, messages });
    } catch (err) {
        next(err);
    }
};
