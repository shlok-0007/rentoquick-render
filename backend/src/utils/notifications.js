const socketio = require('socket.io');
const webpush = require('web-push');
const Notification = require('../models/Notification');
const PushSubscription = require('../models/PushSubscription');

const { authenticate } = require('../middleware/auth');
const jwt = require('jsonwebtoken');

let io;
const onlineUsers = new Map(); // userId -> Set of socketIds

// VAPID keys should be generated and set in .env
if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    webpush.setVapidDetails(
        // render.yaml / .env.example name this VAPID_SUBJECT; keep VAPID_EMAIL for older setups.
        process.env.VAPID_SUBJECT || process.env.VAPID_EMAIL || 'mailto:admin@rentoquick.com',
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
                const user = await authenticate(token);
                if (user) {
                    socket.userId = user._id.toString();
                    socket.userName = user.name;
                    socket.userAvatar = user.avatar;
                    socket.sessionExpiry = jwt.decode(token).exp;
                }
            }
        } catch (err) {
            return next(new Error('Authentication required'));
        }
        return next(socket.userId ? undefined : new Error('Authentication required'));
    });

    io.on('connection', (socket) => {
        console.log('New client connected:', socket.id);
        socket.join('session:' + socket.userId);
        const expiryTimer = socket.sessionExpiry && setTimeout(() => socket.disconnect(true), Math.max(0, socket.sessionExpiry * 1000 - Date.now()));
        let currentUserId = null;

        // ── Join user room & track online status ──
        socket.on('join', () => {
            if (currentUserId) return;
            currentUserId = socket.userId;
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
        socket.on('private_message', async (data) => {
            try {
                const { receiverId, content, listingId } = data;
                // Use authenticated socket user ID, ignore client-provided senderId
                const senderId = socket.userId;
                if (!senderId) return; // Reject unauthenticated messages
                const senderName = socket.userName || 'User';
                const senderAvatar = socket.userAvatar || '';
                // Same constraints as the REST endpoint: valid peer, non-empty bounded text.
                if (typeof receiverId !== 'string' || !/^[a-f\d]{24}$/i.test(receiverId) || receiverId === senderId
                    || typeof content !== 'string' || !content.trim() || content.length > 5000
                    || (listingId != null && listingId !== '' && (typeof listingId !== 'string' || !/^[a-f\d]{24}$/i.test(listingId)))) return;

                // Dynamically import to avoid circular dependency
                const Message = require('../models/Message');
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
            } catch (err) {
                console.error('Error handling private_message:', err);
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
        socket.on('messages_read', async ({ conversationId, messageIds }) => {
            try {
                // Use the authenticated socket user, never a client-supplied ID —
                // otherwise any connected user could mark other people's conversations as read.
                const readerId = socket.userId;
                if (!readerId || typeof conversationId !== 'string' || !conversationId.split('-').includes(readerId)
                    || !Array.isArray(messageIds) || !messageIds.length || messageIds.length > 50
                    || !messageIds.every(id => typeof id === 'string' && /^[a-f\d]{24}$/i.test(id))) return;

                const Message = require('../models/Message');
                await Message.updateMany(
                    { conversationId, receiver: readerId, isRead: false, _id: { $in: messageIds } },
                    { isRead: true }
                );
                // Notify the other person in the conversation
                const otherUserId = conversationId.split('-').find(id => id !== readerId);
                if (otherUserId) {
                    io.to(otherUserId).emit('messages_read', { conversationId, readBy: readerId, messageIds });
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
            clearTimeout(expiryTimer);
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

        // 3. Send via Web Push (only when VAPID keys are configured)
        if (!process.env.VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY) return notification;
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
