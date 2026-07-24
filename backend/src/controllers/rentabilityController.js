/**
 * Rentability Controller
 *
 * Endpoints for the product rentability filter system:
 *
 *   POST /api/rentability/check            — Score a product
 *   POST /api/rentability/import           — Import a product (runs scorer, routes to listing or pending)
 *   GET  /api/rentability/pending          — Admin: list pending imports
 *   PATCH /api/rentability/pending/:id     — Admin: approve/reject a pending import
 */

const { scoreRentability, isHardBlocked } = require('../services/rentabilityScorer');
const PendingImport = require('../models/PendingImport');
const Listing = require('../models/Listing');

// ─── POST /api/rentability/check ─────────────────────────────────────
// Quick check endpoint — returns the score without saving anything.
exports.checkRentability = async (req, res, next) => {
    try {
        const { title, category, price } = req.body;

        if (!title || typeof title !== 'string' || title.trim().length < 2) {
            return res.status(400).json({
                success: false,
                message: 'Product title is required (min 2 characters).',
            });
        }

        const result = scoreRentability({ title, category, price: Number(price) || 0 });

        res.json({
            success: true,
            rentability: result,
        });
    } catch (err) {
        next(err);
    }
};

// ─── POST /api/rentability/import ────────────────────────────────────
// Runs the scorer and either:
//   - Blocks the product (score < 0 or score === -100)
//   - Queues it for admin review (score 0–19)
//   - Returns approval (score >= 20) — caller can proceed to create listing
exports.importProduct = async (req, res, next) => {
    try {
        const { title, category, price, description, imageUrl, sourceUrl } = req.body;

        if (!title || typeof title !== 'string' || title.trim().length < 2) {
            return res.status(400).json({
                success: false,
                message: 'Product title is required (min 2 characters).',
            });
        }

        const result = scoreRentability({ title, category, price: Number(price) || 0 });

        // ── HARD BLOCK ──
        if (result.score === -100 || result.score < 0) {
            return res.status(400).json({
                success: false,
                message: 'This type of product cannot be listed for rent.',
                rentability: result,
            });
        }

        // ── NEEDS ADMIN REVIEW (0–19) ──
        if (result.score < 20) {
            const pending = await PendingImport.create({
                title: title.trim(),
                category: (category || '').trim(),
                price: Number(price) || 0,
                description: (description || '').trim(),
                imageUrl: (imageUrl || '').trim(),
                sourceUrl: (sourceUrl || '').trim(),
                rentabilityScore: result.score,
                rentabilityReason: result.reason,
                submittedBy: req.user._id,
            });

            return res.status(202).json({
                success: true,
                message: 'Product has been queued for admin review. You will be notified once reviewed.',
                status: 'pending_review',
                pendingImport: pending,
                rentability: result,
            });
        }

        // ── AUTO-APPROVED (>= 20) ──
        res.json({
            success: true,
            message: 'Product approved for listing.',
            status: 'approved',
            rentability: result,
        });
    } catch (err) {
        next(err);
    }
};

// ─── GET /api/rentability/pending ────────────────────────────────────
// Admin only: list all pending imports with pagination
exports.getPendingImports = async (req, res, next) => {
    try {
        const { page = 1, limit = 20, status = 'pending' } = req.query;
        const safeLimit = Math.min(Number(limit), 50);
        const safePage = Math.max(1, Number(page));
        const skip = (safePage - 1) * safeLimit;

        const query = {};
        if (status && ['pending', 'approved', 'rejected'].includes(status)) {
            query.status = status;
        }

        const [imports, total] = await Promise.all([
            PendingImport.find(query)
                .sort('-createdAt')
                .skip(skip)
                .limit(safeLimit)
                .populate('submittedBy', 'name email avatar')
                .populate('reviewedBy', 'name email')
                .lean(),
            PendingImport.countDocuments(query),
        ]);

        res.json({
            success: true,
            imports,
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

// ─── PATCH /api/rentability/pending/:id ──────────────────────────────
// Admin only: approve or reject a pending import
exports.reviewPendingImport = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { decision, note } = req.body;

        if (!decision || !['approved', 'rejected'].includes(decision)) {
            return res.status(400).json({
                success: false,
                message: 'Decision must be "approved" or "rejected".',
            });
        }

        const pending = await PendingImport.findById(id);
        if (!pending) {
            return res.status(404).json({ success: false, message: 'Pending import not found.' });
        }

        if (pending.status !== 'pending') {
            return res.status(400).json({
                success: false,
                message: `This import has already been ${pending.status}.`,
            });
        }

        pending.status = decision;
        pending.reviewedBy = req.user._id;
        pending.reviewedAt = new Date();
        pending.reviewNote = (note || '').trim();

        await pending.save();

        res.json({
            success: true,
            message: `Import ${decision} successfully.`,
            import: pending,
        });
    } catch (err) {
        next(err);
    }
};
