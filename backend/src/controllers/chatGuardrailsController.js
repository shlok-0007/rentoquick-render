/**
 * Chat Guardrails Controller
 *
 * Endpoints:
 *
 *   GET  /api/chat/templates                    — Quick-reply templates
 *   GET  /api/chat/trust-level                  — Current user's trust level
 *   POST /api/chat/analyze/:conversationId      — Risk-analyze a conversation
 *   GET  /api/chat/flagged-messages              — Admin: list flagged messages
 *   GET  /api/chat/flagged-conversations         — Admin: list flagged conversations
 *   PATCH /api/chat/flagged-messages/:id         — Admin: review a flagged message
 *   PATCH /api/chat/flagged-conversations/:id    — Admin: review a flagged conversation
 */

const Message = require('../models/Message');
const Booking = require('../models/Booking');
const FlaggedMessage = require('../models/FlaggedMessage');
const FlaggedConversation = require('../models/FlaggedConversation');
const {
    sanitizeMessage,
    analyzeConversationRisk,
    getUserTrustLevel,
    getLeakagePenalty,
    QUICK_REPLY_TEMPLATES,
} = require('../services/chatGuardrails');
const { sendNotification } = require('../utils/notifications');

// ─── GET /api/chat/templates ─────────────────────────────────────────
exports.getQuickReplyTemplates = async (req, res) => {
    res.json({
        success: true,
        templates: QUICK_REPLY_TEMPLATES,
    });
};

// ─── GET /api/chat/trust-level ───────────────────────────────────────
exports.getUserTrustInfo = async (req, res, next) => {
    try {
        const userId = req.user._id;

        // Count completed rentals (as renter or owner)
        const completedAsRenter = await Booking.countDocuments({
            renter: userId,
            status: 'completed',
        });
        const completedAsOwner = await Booking.countDocuments({
            owner: userId,
            status: 'completed',
        });
        const totalCompleted = completedAsRenter + completedAsOwner;

        // Count leakage violations
        const leakageCount = await FlaggedMessage.countDocuments({
            sender: userId,
            status: { $ne: 'false_positive' },
        });

        // Determine trust level
        const trustInfo = getUserTrustLevel(totalCompleted, { leakageCount });

        res.json({
            success: true,
            trust: {
                ...trustInfo,
                completedRentals: totalCompleted,
                leakageCount,
                penalty: leakageCount > 0 ? getLeakagePenalty(leakageCount) : null,
            },
        });
    } catch (err) {
        next(err);
    }
};

// ─── POST /api/chat/analyze/:conversationId ──────────────────────────
exports.analyzeConversation = async (req, res, next) => {
    try {
        const { conversationId } = req.params;
        const userId = req.user._id;

        // Verify user is part of this conversation
        if (!conversationId.split('-').includes(userId.toString())) {
            return res.status(403).json({ success: false, message: 'Not authorized' });
        }

        // Fetch last 20 messages
        const messages = await Message.find({ conversationId })
            .sort({ createdAt: -1 })
            .limit(20)
            .lean();

        if (messages.length === 0) {
            return res.json({
                success: true,
                analysis: { signals: [], riskLevel: 'low', flagged: false },
            });
        }

        const analysis = analyzeConversationRisk(messages);

        // If flagged (2+ signals), create/update FlaggedConversation record
        if (analysis.flagged) {
            const participantIds = conversationId.split('-');

            let flaggedConv = await FlaggedConversation.findOne({ conversationId });

            if (!flaggedConv) {
                flaggedConv = await FlaggedConversation.create({
                    conversationId,
                    participants: participantIds,
                    signals: analysis.signals.map(s => ({
                        type: s.type,
                        messageSnippet: s.snippet,
                        detectedAt: new Date(),
                    })),
                    signalCount: analysis.signals.length,
                    warningsSent: 1,
                    lastWarningAt: new Date(),
                });
            } else {
                flaggedConv.signals.push(...analysis.signals.map(s => ({
                    type: s.type,
                    messageSnippet: s.snippet,
                    detectedAt: new Date(),
                })));
                flaggedConv.signalCount = flaggedConv.signals.length;
                flaggedConv.warningsSent += 1;
                flaggedConv.lastWarningAt = new Date();
                await flaggedConv.save();
            }

            // Send system warning to both participants
            for (const pid of participantIds) {
                await sendNotification({
                    recipient: pid,
                    type: 'system',
                    title: '⚠️ Payment Protection Notice',
                    content: 'For your safety, all transactions must go through the RentoQuick platform. Payments outside the app are not covered by our protection guarantee.',
                    link: `/messages?id=${conversationId}`,
                });
            }

            // Check if any user has been flagged 3+ times
            for (const pid of participantIds) {
                const userFlagCount = await FlaggedMessage.countDocuments({
                    sender: pid,
                    status: { $ne: 'false_positive' },
                });
                if (userFlagCount >= 3) {
                    // Note: In production, you'd update a User.chatRestriction field here
                    console.warn(`[ChatGuardrails] User ${pid} has ${userFlagCount} flags — should be restricted to template-only for 7 days`);
                }
            }
        }

        res.json({
            success: true,
            analysis,
        });
    } catch (err) {
        next(err);
    }
};

// ─── GET /api/chat/flagged-messages ──────────────────────────────────
// Admin only
exports.getFlaggedMessages = async (req, res, next) => {
    try {
        const { page = 1, limit = 20, status } = req.query;
        const safeLimit = Math.min(Number(limit), 50);
        const safePage = Math.max(1, Number(page));
        const skip = (safePage - 1) * safeLimit;

        const query = {};
        if (status) query.status = status;

        const [messages, total] = await Promise.all([
            FlaggedMessage.find(query)
                .sort('-createdAt')
                .skip(skip)
                .limit(safeLimit)
                .populate('sender', 'name email avatar')
                .populate('receiver', 'name email avatar')
                .lean(),
            FlaggedMessage.countDocuments(query),
        ]);

        res.json({
            success: true,
            messages,
            pagination: {
                total,
                page: safePage,
                totalPages: Math.ceil(total / safeLimit),
            },
        });
    } catch (err) {
        next(err);
    }
};

// ─── GET /api/chat/flagged-conversations ─────────────────────────────
// Admin only
exports.getFlaggedConversations = async (req, res, next) => {
    try {
        const { page = 1, limit = 20, status } = req.query;
        const safeLimit = Math.min(Number(limit), 50);
        const safePage = Math.max(1, Number(page));
        const skip = (safePage - 1) * safeLimit;

        const query = {};
        if (status) query.status = status;

        const [conversations, total] = await Promise.all([
            FlaggedConversation.find(query)
                .sort('-signalCount')
                .skip(skip)
                .limit(safeLimit)
                .populate('participants', 'name email avatar')
                .lean(),
            FlaggedConversation.countDocuments(query),
        ]);

        res.json({
            success: true,
            conversations,
            pagination: {
                total,
                page: safePage,
                totalPages: Math.ceil(total / safeLimit),
            },
        });
    } catch (err) {
        next(err);
    }
};

// ─── PATCH /api/chat/flagged-messages/:id ────────────────────────────
// Admin only: mark as reviewed or false positive
exports.reviewFlaggedMessage = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { status, note } = req.body;

        if (!status || !['admin_reviewed', 'false_positive'].includes(status)) {
            return res.status(400).json({
                success: false,
                message: 'Status must be "admin_reviewed" or "false_positive".',
            });
        }

        const flagged = await FlaggedMessage.findByIdAndUpdate(
            id,
            {
                status,
                reviewedBy: req.user._id,
                reviewedAt: new Date(),
                reviewNote: (note || '').trim(),
            },
            { new: true }
        );

        if (!flagged) {
            return res.status(404).json({ success: false, message: 'Flagged message not found.' });
        }

        res.json({ success: true, flaggedMessage: flagged });
    } catch (err) {
        next(err);
    }
};

// ─── PATCH /api/chat/flagged-conversations/:id ──────────────────────
// Admin only
exports.reviewFlaggedConversation = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { status, note } = req.body;

        if (!status || !['admin_reviewed', 'dismissed', 'escalated'].includes(status)) {
            return res.status(400).json({
                success: false,
                message: 'Status must be "admin_reviewed", "dismissed", or "escalated".',
            });
        }

        const flagged = await FlaggedConversation.findByIdAndUpdate(
            id,
            {
                status,
                reviewedBy: req.user._id,
                reviewedAt: new Date(),
                reviewNote: (note || '').trim(),
            },
            { new: true }
        );

        if (!flagged) {
            return res.status(404).json({ success: false, message: 'Flagged conversation not found.' });
        }

        res.json({ success: true, flaggedConversation: flagged });
    } catch (err) {
        next(err);
    }
};
