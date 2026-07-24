const mongoose = require('mongoose');

/**
 * FlaggedConversation — tracks conversations where the risk analyzer
 * detected multiple signals of offline-deal intent.
 */
const flaggedConversationSchema = new mongoose.Schema({
    conversationId: {
        type: String,
        required: true,
        index: true,
    },
    participants: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
    }],

    // ── Detected risk signals ──
    signals: [{
        type: {
            type: String,
            enum: [
                'price_negotiation',
                'contact_sharing',
                'offline_payment',
                'platform_avoidance',
            ],
        },
        messageSnippet: String,
        detectedAt: { type: Date, default: Date.now },
    }],

    // How many distinct signals triggered the flag
    signalCount: {
        type: Number,
        default: 0,
    },

    // ── System actions taken ──
    warningsSent: {
        type: Number,
        default: 0,
    },
    lastWarningAt: Date,

    // ── Admin workflow ──
    status: {
        type: String,
        enum: ['flagged', 'admin_reviewed', 'dismissed', 'escalated'],
        default: 'flagged',
    },
    reviewedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
    },
    reviewedAt: Date,
    reviewNote: {
        type: String,
        trim: true,
        default: '',
    },
}, {
    timestamps: true,
});

// ── Indexes ──
flaggedConversationSchema.index({ status: 1, signalCount: -1 }, { name: 'idx_flagged_conv_status' });
flaggedConversationSchema.index({ 'participants': 1 }, { name: 'idx_flagged_conv_participants' });

module.exports = mongoose.model('FlaggedConversation', flaggedConversationSchema);
