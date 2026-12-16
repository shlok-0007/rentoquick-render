/**
 * QR Handover Service
 *
 * Generates and verifies JWT-encoded QR codes that tie physical item
 * handover to on-platform payment. The flow:
 *
 *   1. Owner requests QR → service checks paymentStatus === 'paid'
 *   2. QR encodes booking ID, owner, renter, listing info as a JWT (1 hr expiry)
 *   3. Renter scans QR → service verifies JWT + marks handover confirmed
 *   4. The booking records renter confirmation of the handover
 *
 * If payment was done offline (paymentStatus !== 'paid'), QR generation
 * is refused with a clear error message.
 */

const jwt = require('jsonwebtoken');
const Booking = require('../models/Booking');

const QR_TOKEN_EXPIRY = '1h';

/**
 * Generate a QR payload for a booking handover.
 *
 * @param {string} bookingId — MongoDB ObjectId as string
 * @param {string} requesterId — The user requesting the QR (must be the owner)
 * @returns {Promise<{ success: boolean, qrPayload?: string, expiresAt?: Date, error?: string }>}
 */
async function generateHandoverQR(bookingId, requesterId) {
    if (!bookingId || !requesterId) {
        return { success: false, error: 'Booking ID and requester ID are required.' };
    }

    const booking = await Booking.findById(bookingId)
        .populate('listing', 'title slug')
        .populate('renter', 'name email')
        .populate('owner', 'name email');

    if (!booking) {
        return { success: false, error: 'Booking not found.' };
    }

    // Only the owner can generate the QR
    if (booking.owner._id.toString() !== requesterId.toString()) {
        return { success: false, error: 'Only the listing owner can generate a handover QR code.' };
    }

    // Booking must be in a valid state for handover
    if (!['confirmed', 'active'].includes(booking.status)) {
        return { success: false, error: `Booking is in "${booking.status}" state. Handover QR can only be generated for confirmed or active bookings.` };
    }

    // ── CRITICAL GATE: Payment must be on-platform ──
    if (booking.paymentStatus !== 'paid') {
        return {
            success: false,
            error: 'Payment must be completed on the platform before handover.',
        };
    }

    // Generate JWT
    const jwtSecret = process.env.JWT_SECRET;
    if (!jwtSecret) {
        return { success: false, error: 'Server configuration error: JWT secret not set.' };
    }

    const payload = {
        type: 'handover_qr',
        bookingId: booking._id.toString(),
        listingTitle: booking.listing?.title || 'Unknown',
        ownerId: booking.owner._id.toString(),
        ownerName: booking.owner.name || '',
        renterId: booking.renter._id.toString(),
        renterName: booking.renter.name || '',
        startDate: booking.startDate,
        endDate: booking.endDate,
        totalAmount: booking.pricing?.totalAmount || 0,
    };

    const token = jwt.sign(payload, jwtSecret, {
        expiresIn: QR_TOKEN_EXPIRY,
        algorithm: 'HS256',
    });

    // Calculate expiry time
    const decoded = jwt.decode(token);
    const expiresAt = new Date(decoded.exp * 1000);

    return {
        success: true,
        qrPayload: token,
        expiresAt,
        booking: {
            id: booking._id,
            listing: booking.listing?.title,
            renter: booking.renter?.name,
            status: booking.status,
        },
    };
}

/**
 * Verify a scanned QR code and confirm item handover.
 *
 * @param {string} qrToken     — the JWT string from the QR code
 * @param {string} scannerId   — the user scanning the QR (must be the renter)
 * @returns {Promise<{ success: boolean, booking?: Object, error?: string }>}
 */
async function verifyHandoverQR(qrToken, scannerId, expectedBookingId) {
    if (!qrToken || !scannerId) {
        return { success: false, error: 'QR token and scanner ID are required.' };
    }

    const jwtSecret = process.env.JWT_SECRET;
    if (!jwtSecret) {
        return { success: false, error: 'Server configuration error.' };
    }

    // Decode and verify JWT
    let decoded;
    try {
        decoded = jwt.verify(qrToken, jwtSecret, { algorithms: ['HS256'] });
    } catch (err) {
        if (err.name === 'TokenExpiredError') {
            return { success: false, error: 'QR code has expired. Please ask the owner to generate a new one.' };
        }
        return { success: false, error: 'Invalid QR code.' };
    }

    if (decoded.type !== 'handover_qr') {
        return { success: false, error: 'Invalid QR code type.' };
    }

    // Only the renter can confirm receipt
    if (decoded.renterId !== scannerId.toString()) {
        return { success: false, error: 'Only the renter can confirm item receipt via QR scan.' };
    }

    if (expectedBookingId !== undefined && decoded.bookingId !== expectedBookingId) {
        return { success: false, error: 'This pickup code belongs to another booking.' };
    }

    // Fetch and update booking
    const booking = await Booking.findById(decoded.bookingId);
    if (!booking) {
        return { success: false, error: 'Booking not found.' };
    }

    // Double-check payment is still valid
    if (booking.paymentStatus !== 'paid') {
        return { success: false, error: 'Payment status is no longer valid. Contact support.' };
    }

    // Mark handover as confirmed
    if (!['confirmed', 'active'].includes(booking.status)) {
        return { success: false, error: `Booking is in "${booking.status}" state. Cannot confirm handover.` };
    }

    const confirmed = await Booking.findOneAndUpdate({
        _id: booking._id, renter: scannerId, paymentStatus: 'paid',
        status: { $in: ['confirmed', 'active'] }, handoverConfirmedAt: null,
        'timeline.status': { $ne: 'handover_confirmed' },
    }, {
        $set: { status: 'active', handoverConfirmedAt: new Date() },
        $push: { timeline: { status: 'handover_confirmed', note: 'Renter confirmed item receipt via QR scan.' } },
    }, { new: true });
    const current = confirmed || await Booking.findById(booking._id);
    const handoverConfirmedAt = current?.handoverConfirmedAt
        || current?.timeline.find(event => event.status === 'handover_confirmed')?.timestamp;
    if (!handoverConfirmedAt) return { success: false, error: 'Booking changed. Please refresh.' };

    return {
        success: true,
        booking: {
            id: booking._id,
            status: current.status,
            handoverConfirmedAt,
            listingTitle: decoded.listingTitle,
        },
    };
}

module.exports = {
    generateHandoverQR,
    verifyHandoverQR,
    QR_TOKEN_EXPIRY,
};
