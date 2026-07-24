/**
 * QR Handover Routes
 *
 * POST /api/handover/generate-qr   — Owner generates handover QR code
 * POST /api/handover/verify-qr     — Renter verifies QR to confirm receipt
 */

const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { generateQR, verifyQR } = require('../controllers/handoverController');

router.use(protect);

router.post('/generate-qr', generateQR);
router.post('/verify-qr', verifyQR);

module.exports = router;
