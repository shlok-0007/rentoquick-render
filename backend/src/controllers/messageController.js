const { getIO, sendNotification } = require('../utils/notifications');
const { Types } = require('mongoose');
const User = require('../models/User');
const Message = require('../models/Message');
const FlaggedMessage = require('../models/FlaggedMessage');
const { sanitizeMessage } = require('../services/chatGuardrails');

// POST /api/messages
exports.sendMessage = async (req, res, next) => {
    try {
        const { receiverId, content, listingId } = req.body;
        const senderId = req.user._id;

        if (!content || typeof content !== 'string' || !content.trim()) {
            return res.status(400).json({ success: false, message: 'Message content is required' });
        }
        if (typeof receiverId !== 'string' || !Types.ObjectId.isValid(receiverId)
            || receiverId.toLowerCase() === String(senderId)
            || (listingId != null && (typeof listingId !== 'string' || !Types.ObjectId.isValid(listingId)))) {
            return res.status(400).json({ success: false, message: 'Invalid recipient or listing' });
        }
        const recipient = await User.findById(receiverId).select('name avatar');
        if (!recipient) return res.status(404).json({ success: false, message: 'Recipient not found' });

        // Create a unique conversation ID (alphabetical order of IDs to be consistent)
        const conversationId = [String(senderId), String(recipient._id)].sort().join('-');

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
        const delivered = {
            ...message.toObject(),
            sender: { _id: senderId, name: req.user.name, avatar: req.user.avatar },
            receiver: { _id: recipient._id, name: recipient.name, avatar: recipient.avatar },
        };
        if (message.listing) {
            await message.populate('listing', 'title images pricePerDay').catch(() => {});
            delivered.listing = message.listing;
        }
        getIO()?.to([String(senderId), String(recipient._id)]).emit('new_message', delivered);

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
        const response = { success: true, message: delivered };
        if (sanitization.warning) {
            response.warning = sanitization.warning;
        }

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

        res.json({ success: true, conversations: populated });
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

        const filter = { conversationId };
        if (req.query.before) {
            if (!Types.ObjectId.isValid(req.query.before)) return res.status(400).json({ success: false, message: 'Invalid history cursor' });
            const anchor = await Message.findOne({ conversationId, _id: req.query.before }).select('createdAt');
            if (!anchor) return res.status(404).json({ success: false, message: 'History cursor not found' });
            filter.$or = [{ createdAt: { $lt: anchor.createdAt } }, { createdAt: anchor.createdAt, _id: { $lt: anchor._id } }];
        }
        const page = await Message.find(filter).sort({ createdAt: -1, _id: -1 }).limit(51)
            .populate('sender', 'name avatar').populate('listing', 'title images pricePerDay');
        const hasMore = page.length > 50;
        const messages = page.slice(0, 50).reverse();
        const ids = messages.filter(message => message.receiver.equals(userId) && !message.isRead).map(message => message._id);
        if (ids.length) {
            await Message.updateMany({ conversationId, receiver: userId, _id: { $in: ids } }, { isRead: true });
            const peer = conversationId.split('-').find(id => id !== String(userId));
            if (peer) getIO()?.to(peer).emit('messages_read', { conversationId, readBy: userId, messageIds: ids });
        }
        res.json({ success: true, messages, nextBefore: hasMore ? messages[0]._id : null });
    } catch (err) {
        next(err);
    }
};
