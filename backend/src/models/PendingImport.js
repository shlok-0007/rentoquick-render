const mongoose = require('mongoose');

/**
 * PendingImport — holds products that scored in the "grey zone" (0–19)
 * on the rentability scorer and need admin review before they can
 * become full Listings.
 */
const pendingImportSchema = new mongoose.Schema({
    // ── Product details (from SerpAPI / user input) ──
    title: {
        type: String,
        required: [true, 'Product title is required'],
        trim: true,
        maxlength: 200,
    },
    category: {
        type: String,
        trim: true,
        default: '',
    },
    price: {
        type: Number,
        default: 0,
    },
    description: {
        type: String,
        trim: true,
        default: '',
    },
    imageUrl: {
        type: String,
        trim: true,
        default: '',
    },
    sourceUrl: {
        type: String,
        trim: true,
        default: '',
    },

    // ── Rentability scoring result ──
    rentabilityScore: {
        type: Number,
        required: true,
    },
    rentabilityReason: {
        type: String,
        trim: true,
        default: '',
    },

    // ── Admin workflow ──
    status: {
        type: String,
        enum: ['pending', 'approved', 'rejected'],
        default: 'pending',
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

    // ── Who submitted this import ──
    submittedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true,
    },
}, {
    timestamps: true,
});

// ── Indexes ──
pendingImportSchema.index({ status: 1, createdAt: -1 }, { name: 'idx_pending_status_created' });
pendingImportSchema.index({ submittedBy: 1, status: 1 }, { name: 'idx_pending_user_status' });

module.exports = mongoose.model('PendingImport', pendingImportSchema);
