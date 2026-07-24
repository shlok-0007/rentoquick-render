/**
 * QR Handover Controller
 *
 * Endpoints:
 *   POST /api/handover/generate-qr     — Owner generates QR (requires paid booking)
 *   POST /api/handover/verify-qr       — Renter scans QR to confirm receipt
 */

const { generateHandoverQR, verifyHandoverQR } = require('../services/qrHandover');

// ─── POST /api/handover/generate-qr ─────────────────────────────────
exports.generateQR = async (req, res, next) => {
    try {
        const { bookingId } = req.body;

        if (!bookingId) {
            return res.status(400).json({
                success: false,
                message: 'bookingId is required.',
            });
        }

        const result = await generateHandoverQR(bookingId, req.user._id);

        if (!result.success) {
            return res.status(400).json({
                success: false,
                message: result.error,
            });
        }

        res.json({
            success: true,
            qrPayload: result.qrPayload,
            expiresAt: result.expiresAt,
            booking: result.booking,
        });
    } catch (err) {
        next(err);
    }
};

// ─── POST /api/handover/verify-qr ───────────────────────────────────
exports.verifyQR = async (req, res, next) => {
    try {
        const { qrToken } = req.body;

        if (!qrToken) {
            return res.status(400).json({
                success: false,
                message: 'qrToken is required.',
            });
        }

        const result = await verifyHandoverQR(qrToken, req.user._id);

        if (!result.success) {
            return res.status(400).json({
                success: false,
                message: result.error,
            });
        }

        res.json({
            success: true,
            message: 'Item handover confirmed. Payment will be released to the owner.',
            booking: result.booking,
        });
    } catch (err) {
        next(err);
    }
};
