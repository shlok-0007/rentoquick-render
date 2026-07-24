const mongoose = require('mongoose');

/**
 * FlaggedMessage — logs every chat message where the system detected
 * an attempt to share contact details or bypass the platform.
 */
const flaggedMessageSchema = new mongoose.Schema({
    // The original Message document id
    messageId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Message',
    },
    conversationId: {
        type: String,
        required: true,
        index: true,
    },
    sender: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true,
    },
    receiver: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true,
    },

    // ── What was detected ──
    originalContent: {
        type: String,
        required: true,
    },
    sanitizedContent: {
        type: String,
        required: true,
    },
    detectedPatterns: [{
        type: {
            type: String,
            enum: [
                'phone_number',
                'email',
                'social_handle',
                'social_link',
                'keyword_leakage',
            ],
        },
        match: String,       // The exact text that matched
        position: Number,    // Character offset in original
    }],

    // ── Resolution ──
    status: {
        type: String,
        enum: ['auto_redacted', 'admin_reviewed', 'false_positive'],
        default: 'auto_redacted',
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
flaggedMessageSchema.index({ sender: 1, createdAt: -1 }, { name: 'idx_flagged_sender' });
flaggedMessageSchema.index({ status: 1, createdAt: -1 }, { name: 'idx_flagged_status' });

module.exports = mongoose.model('FlaggedMessage', flaggedMessageSchema);
