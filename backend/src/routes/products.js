/**
 * Product Suggestion Routes
 *
 * GET  /api/products/search?q=...    — Proxy to SerpApi for product suggestions
 * POST /api/products/verify          — Verify a product via Gemini AI (or enqueue)
 *
 * All routes require authentication.
 */

const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { searchProducts } = require('../services/productSearchService');
const { verifyProduct } = require('../services/grokVerifyService');
const { enqueueVerification, isQueueAvailable } = require('../services/verificationQueue');
const Listing = require('../models/Listing');
const { blockedItem, rentalRejection } = require('../services/listingEligibility');

function rejectItem(res, issue = rentalRejection()) {
    return res.status(422).json({ success: false, ...issue, verification: null });
}

// ── Rate limiter for product search (generous but protective) ──
const searchLimiter = require('express-rate-limit')({
    windowMs: 60 * 1000,       // 1 minute
    max: 20,                    // 20 searches per minute
    message: { success: false, message: 'Too many product searches. Please wait a moment.' },
});

// ── Search products (proxy to SerpApi) ───────────────────────────────────
router.get('/search', protect, searchLimiter, async (req, res) => {
    try {
        const { q } = req.query;

        if (typeof q !== 'string' || q.trim().length < 2 || q.length > 200) {
            return res.status(400).json({
                success: false,
                message: 'Query must be at least 2 characters.',
                results: [],
            });
        }

        if (blockedItem({ title: q })) return rejectItem(res);

        const matches = await searchProducts(q.trim(), 8);
        const results = matches.filter(product => !blockedItem(product));

        res.json({
            success: true,
            query: q.trim(),
            results,
            count: results.length,
            excludedCount: matches.length - results.length,
        });
    } catch (err) {
        console.error('[ProductsRoute] /search error:', err);
        res.status(500).json({
            success: false,
            message: 'Product search failed. Please try again.',
            results: [],
        });
    }
});

// ── Verify a product via Gemini AI ──────────────────────────────────────
// Supports both sync (default) and async (background queue) modes.
// Use ?async=true or { mode: 'async' } to enqueue the verification.
router.post('/verify', protect, async (req, res) => {
    try {
        const { title, description, mode, listingId, category } = req.body;

        if (typeof title !== 'string' || title.trim().length < 2 || title.length > 200 ||
            (description !== undefined && typeof description !== 'string') ||
            (category !== undefined && typeof category !== 'string')) {
            return res.status(400).json({
                success: false,
                message: 'Product title is required (min 2 characters).',
            });
        }

        if (blockedItem({ title, category })) return rejectItem(res);
        const useAsync = mode === 'async' || req.query.async === 'true';

        // ── Async mode: enqueue and return immediately ──
        if (useAsync && isQueueAvailable() && listingId) {
            const listing = await Listing.findOne({ _id: listingId, owner: req.user._id, deletedAt: null })
                .select('title description category').lean();
            if (!listing) return res.status(404).json({ success: false, message: 'Listing not found.' });
            if (blockedItem(listing)) return rejectItem(res);
            const { enqueued, jobId } = await enqueueVerification({
                title: listing.title,
                description: listing.description,
                category: listing.category,
                listingId,
                userId: req.user._id.toString(),
            });

            if (enqueued) {
                return res.json({
                    success: true,
                    verification: null,
                    async: true,
                    jobId,
                    message: 'Product verification has been queued. You will be notified when complete.',
                });
            }

            // Queue unavailable — fall through to sync
            console.warn('[ProductsRoute] Queue unavailable, falling back to sync verification');
        }

        // ── Sync mode: verify inline (blocking) ──
        const verification = await verifyProduct({
            title: title.trim(),
            description: (description || '').trim(),
            category,
        });

        if (verification?.providerIssue === 'RATE_LIMITED') {
            return res.status(429).json({
                success: false,
                code: 'VERIFICATION_BUSY',
                message: 'Product verification is busy. Try again shortly.',
                verification: null,
            });
        }

        if (!verification || verification.providerIssue) {
            return res.status(503).json({
                success: false,
                code: 'VERIFICATION_UNAVAILABLE',
                message: 'Product verification could not finish. Try again or enter the item details manually.',
                verification: null,
            });
        }

        if (verification.eligibilityIssue) return rejectItem(res, verification.eligibilityIssue);

        res.json({
            success: true,
            verification,
            async: false,
        });
    } catch (err) {
        console.error('[ProductsRoute] /verify error:', err);
        res.status(500).json({
            success: false,
            message: 'Product verification failed. Please try again or add manually.',
            verification: null,
        });
    }
});

module.exports = router;
