/**
 * Rentability Routes
 *
 * POST  /api/rentability/check         — Score a product (authenticated)
 * POST  /api/rentability/import        — Import a product through the filter (authenticated)
 * GET   /api/rentability/pending       — Admin: list pending imports
 * PATCH /api/rentability/pending/:id   — Admin: approve/reject pending import
 */

const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../middleware/auth');
const {
    checkRentability,
    importProduct,
    getPendingImports,
    reviewPendingImport,
} = require('../controllers/rentabilityController');

// ── Authenticated user routes ──
router.post('/check', protect, checkRentability);
router.post('/import', protect, importProduct);

// ── Admin-only routes ──
router.get('/pending', protect, authorize('admin'), getPendingImports);
router.patch('/pending/:id', protect, authorize('admin'), reviewPendingImport);

module.exports = router;
