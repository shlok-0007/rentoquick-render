const socketio = require('socket.io');
const webpush = require('web-push');
const Notification = require('../models/Notification');
const PushSubscription = require('../models/PushSubscription');

let io;
const onlineUsers = new Map(); // userId -> Set of socketIds

// VAPID keys should be generated and set in .env
if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    webpush.setVapidDetails(
        process.env.VAPID_EMAIL || 'mailto:admin@rentoquick.com',
        process.env.VAPID_PUBLIC_KEY,
        process.env.VAPID_PRIVATE_KEY
    );
}

const initSocket = (server) => {
    io = socketio(server, {
        cors: {
            origin: process.env.CLIENT_URL || process.env.FRONTEND_URL || ['http://localhost:5173', 'http://localhost:3000'],
            methods: ['GET', 'POST']
        }
    });

    // Socket.io JWT authentication middleware
    io.use(async (socket, next) => {
        try {
            const token = socket.handshake.auth?.token || socket.handshake.headers?.authorization?.replace('Bearer ', '');
            if (token) {
                const jwt = require('jsonwebtoken');
                const decoded = jwt.verify(token, process.env.JWT_SECRET);
                const User = require('../models/User');
                const user = await User.findById(decoded.id);
                if (user) {
                    socket.userId = user._id.toString();
                    socket.userName = user.name;
                    socket.userAvatar = user.avatar;
                }
            }
        } catch (err) {
            // Allow connection without auth, but socket won't have userId
        }
        next();
    });

    io.on('connection', (socket) => {
        console.log('New client connected:', socket.id);
        let currentUserId = null;

        // ── Join user room & track online status ──
        socket.on('join', (userId) => {
            // Use authenticated userId if available, otherwise accept the provided one
            currentUserId = socket.userId || userId;
            if (!currentUserId) return; // Reject unauthenticated join
            socket.join(currentUserId);

            // Track online users (always keyed by the trusted, authenticated ID)
            if (!onlineUsers.has(currentUserId)) {
                onlineUsers.set(currentUserId, new Set());
            }
            onlineUsers.get(currentUserId).add(socket.id);

            // Broadcast online status to all joined rooms
            io.emit('user_online', { userId: currentUserId, online: true });
            console.log(`User ${currentUserId} joined (sockets: ${onlineUsers.get(currentUserId).size})`);
        });

        // ── Real-time private message ──
        socket.on('private_message', async (data, acknowledge) => {
            try {
                const { receiverId, content, listingId } = data;
                // Use authenticated socket user ID, ignore client-provided senderId
                const senderId = socket.userId;
                if (!senderId) {
                    acknowledge?.({ success: false, message: 'Please log in before sending messages.' });
                    return; // Reject unauthenticated messages
                }
                const senderName = socket.userName || 'User';
                const senderAvatar = socket.userAvatar || '';
                if (!receiverId || !content || !senderId) {
                    acknowledge?.({ success: false, message: 'Receiver and message content are required.' });
                    return;
                }

                // Dynamically import to avoid circular dependency
                const Message = require('../models/Message');
                const Conversation = require('../models/Conversation');
                const User = require('../models/User');
                const FlaggedMessage = require('../models/FlaggedMessage');
                const { sanitizeMessage } = require('../services/chatGuardrails');

                const conversationId = [senderId, receiverId].sort().join('-');

                // ── Chat Guardrails: sanitize message before saving (same as REST path) ──
                const sanitization = await sanitizeMessage(content, {
                    senderId: senderId.toString(),
                    receiverId: receiverId.toString(),
                });
                const finalContent = sanitization.wasModified ? sanitization.sanitized : content;

                // Save message to DB
                const message = await Message.create({
                    conversationId,
                    sender: senderId,
                    receiver: receiverId,
                    content: finalContent,
                    listing: listingId || undefined
                });
                await Conversation.findOneAndUpdate(
                    { _id: conversationId },
                    {
                        $setOnInsert: { participants: [senderId, receiverId], createdBy: senderId },
                        $set: { ...(listingId ? { listing: listingId } : {}), lastMessage: message._id },
                    },
                    { upsert: true, new: true, setDefaultsOnInsert: true }
                );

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
                        console.error('[ChatGuardrails] Failed to log flagged message:', err.message);
                    });
                }

                // Populate sender info
                const populated = await Message.findById(message._id)
                    .populate('sender', 'name avatar')
                    .populate('listing', 'title images pricePerDay');

                // Emit to receiver in real-time
                io.to(receiverId.toString()).emit('new_message', populated);

                // Also emit back to sender for consistency (e.g., multi-tab)
                io.to(senderId.toString()).emit('new_message', populated);

                // Let the sender's own client know if their message was redacted
                if (sanitization.warning) {
                    io.to(senderId.toString()).emit('message_warning', {
                        conversationId,
                        messageId: message._id,
                        warning: sanitization.warning,
                    });
                }

                // Send notification
                const receiver = await User.findById(receiverId).select('name');
                const { sendNotification } = require('./notifications');
                await sendNotification({
                    recipient: receiverId,
                    sender: senderId,
                    type: 'message',
                    title: `New message from ${senderName || 'Someone'}`,
                    content: finalContent.length > 50 ? finalContent.substring(0, 50) + '...' : finalContent,
                    link: `/messages?id=${conversationId}`
                });

                acknowledge?.({ success: true, message: populated });
            } catch (err) {
                console.error('Error handling private_message:', err);
                acknowledge?.({ success: false, message: 'Message could not be sent. Please try again.' });
            }
        });

        // ── Typing indicator ──
        socket.on('typing', ({ receiverId, conversationId }) => {
            if (receiverId) {
                socket.to(receiverId.toString()).emit('user_typing', {
                    userId: socket.userId || currentUserId,
                    conversationId
                });
            }
        });

        socket.on('stop_typing', ({ receiverId, conversationId }) => {
            if (receiverId) {
                socket.to(receiverId.toString()).emit('user_stop_typing', {
                    userId: socket.userId || currentUserId,
                    conversationId
                });
            }
        });

        // ── Message read receipt ──
        socket.on('messages_read', async ({ conversationId }) => {
            try {
                // Use the authenticated socket user, never a client-supplied ID —
                // otherwise any connected user could mark other people's conversations as read.
                const readerId = socket.userId;
                if (!readerId || !conversationId || !conversationId.split('-').includes(readerId)) return;

                const Message = require('../models/Message');
                await Message.updateMany(
                    { conversationId, receiver: readerId, isRead: false },
                    { isRead: true }
                );
                // Notify the other person in the conversation
                const otherUserId = conversationId.split('-').find(id => id !== readerId);
                if (otherUserId) {
                    io.to(otherUserId).emit('messages_read', { conversationId, readBy: readerId });
                }
            } catch (err) {
                console.error('Error handling messages_read:', err);
            }
        });

        // ── Check online status ──
        socket.on('check_online', (userIds) => {
            // userIds is an array of user IDs to check
            const status = {};
            if (Array.isArray(userIds)) {
                userIds.forEach(uid => {
                    status[uid] = onlineUsers.has(uid) && onlineUsers.get(uid).size > 0;
                });
            }
            socket.emit('online_status', status);
        });

        // ── Handle disconnect ──
        socket.on('disconnect', () => {
            console.log('Client disconnected:', socket.id);
            if (currentUserId && onlineUsers.has(currentUserId)) {
                onlineUsers.get(currentUserId).delete(socket.id);
                // If no more sockets for this user, they're offline
                if (onlineUsers.get(currentUserId).size === 0) {
                    onlineUsers.delete(currentUserId);
                    io.emit('user_online', { userId: currentUserId, online: false });
                }
            }
        });
    });

    return io;
};

const sendNotification = async ({ recipient, type, title, content, link, sender }) => {
    try {
        // 1. Save to DB
        const notification = await Notification.create({
            recipient, type, title, content, link, sender
        });

        // 2. Emit via Socket.io if recipient is online
        if (io) {
            io.to(recipient.toString()).emit('notification', notification);
        }

        // 3. Send via Web Push
        const subscriptions = await PushSubscription.find({ user: recipient });
        const pushPayload = JSON.stringify({
            title,
            body: content,
            data: { url: link || '/' },
            icon: '/logo192.png'
        });

        subscriptions.forEach(sub => {
            webpush.sendNotification(sub.subscription, pushPayload).catch(err => {
                if (err.statusCode === 404 || err.statusCode === 410) {
                    console.log('Push subscription expired or invalid, removing...');
                    PushSubscription.findByIdAndDelete(sub._id).exec();
                } else {
                    console.error('Error sending push notification:', err);
                }
            });
        });

        return notification;
    } catch (err) {
        console.error('Error sending notification:', err);
    }
};

module.exports = { initSocket, sendNotification, getIO: () => io };
