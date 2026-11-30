const { runTransaction } = require('../utils/transaction');
const Razorpay = require('razorpay');
const crypto = require('crypto');
const Booking = require('../models/Booking');
const Listing = require('../models/Listing');
const mongoose = require('mongoose');
const { recordRefund } = require('../services/refunds');

// Lazily initialise the Razorpay client so the server can boot even if the
// env vars aren't set yet (e.g. in CI). The actual endpoints will return a
// clean 500 if invoked without credentials.
let razorpayClient = null;
const closedStatuses = ['cancelled', 'declined', 'rejected', 'completed', 'disputed'];
function getRazorpay() {
    if (razorpayClient) return razorpayClient;
    if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) {
        throw Object.assign(new Error('Online payment is temporarily unavailable. You can retry from Bookings.'), { statusCode: 503 });
    }
    razorpayClient = new Razorpay({
        key_id: process.env.RAZORPAY_KEY_ID,
        key_secret: process.env.RAZORPAY_KEY_SECRET,
    });
    return razorpayClient;
}

async function reconcilePayment(booking, paymentId) {
    const orderId = booking.paymentDetails.orderId;
    const { items } = await getRazorpay().orders.fetchPayments(orderId);
    const payment = items.find(item => item.status === 'captured'
        && item.order_id === orderId && item.currency === 'INR'
            && item.amount === (booking.paymentDetails.amount ?? Math.round(booking.pricing?.totalAmount * 100))
            && (!paymentId || paymentId === item.id));
    if (!payment) return null;
    const details = {
        paymentStatus: 'paid', transactionId: payment.id,
        'paymentDetails.paymentId': payment.id,
        'paymentDetails.method': payment.method,
        'paymentDetails.verifiedAt': new Date(),
    };
    const query = { _id: booking._id, paymentStatus: 'unpaid', 'paymentDetails.orderId': orderId };
    const timeline = { status: 'paid', note: 'Captured payment verified with Razorpay' };
    if (booking.extensionOf) {
        return runTransaction(async session => {
            await Listing.updateOne({ _id: booking.listing }, { $inc: { reservationVersion: 1 } }, { session, timestamps: false });
            const extension = await Booking.findOne(query).session(session);
            if (!extension) return Booking.findOne({ _id: booking._id, paymentStatus: 'paid', transactionId: payment.id }).session(session);
            let applied = false;
            if (extension.status === 'approved') {
                const parent = await Booking.findOne({
                    _id: extension.extensionOf, status: 'active', endDate: extension.startDate,
                }).session(session);
                if (parent) {
                    parent.endDate = extension.endDate;
                    parent.timeline.push({ status: 'extension_paid', note: 'Paid extension added to return date.' });
                    await parent.save({ session });
                    applied = true;
                }
            }
            return Booking.findOneAndUpdate(query, {
                $set: { ...details, 'paymentDetails.reconciliationRequired': !applied, status: applied ? 'extension_paid' : 'disputed' },
                $push: { timeline: applied ? timeline : { status: 'disputed', note: 'Extension payment captured after rental changed. Review required.' } },
            }, { session, new: true });
        });
    }
    const confirmed = await Booking.findOneAndUpdate(
        { ...query, status: { $in: ['pending', 'approved'] } },
        { $set: { ...details, status: 'confirmed' }, $push: { timeline } }, { new: true },
    );
    if (confirmed) return confirmed;
    const closed = await Booking.findOneAndUpdate(
        { ...query, status: { $in: closedStatuses } },
        { $set: { ...details, 'paymentDetails.reconciliationRequired': true },
            $push: { timeline: { status: 'paid', note: 'Payment captured after closure. Reconciliation required.' } } },
        { new: true },
    );
    return closed || await Booking.findOneAndUpdate(
        { ...query, status: { $nin: closedStatuses } }, { $set: details, $push: { timeline } }, { new: true },
    )
        || await Booking.findOne({ _id: booking._id, paymentStatus: 'paid', transactionId: payment.id });
}

/**
 * POST /api/payments/create-order
 *
 * Body: { bookingId }
 *
 * Workflow:
 *   1. Look up the booking, verify ownership (renter only).
 *   2. Idempotency — if the booking is already paid or already has a
 *      pending order, refuse to create a duplicate.
 *   3. Compute the amount IN PAISE on the server (never trust the client).
 *      Round to integer paise to avoid Razorpay's "decimal not allowed" error.
 *   4. Create the Razorpay order.
 *   5. Persist `paymentDetails.orderId` on the booking so the verify step
 *      can confirm the order actually belongs to this booking.
 */
exports.createOrder = async (req, res, next) => {
    try {
        const { bookingId } = req.body;
        if (!bookingId) {
            return res.status(400).json({ success: false, message: 'bookingId is required' });
        }

        const booking = await Booking.findById(bookingId);
        if (!booking) {
            return res.status(404).json({ success: false, message: 'Booking not found' });
        }

        // Only the renter can pay for a booking
        if (booking.renter.toString() !== req.user._id.toString()) {
            return res.status(403).json({ success: false, message: 'Not authorized to pay for this booking' });
        }

        if (closedStatuses.includes(booking.status)) {
            return res.status(409).json({ success: false, message: 'This booking is closed for payment' });
        }
        if (booking.extensionOf && !['approved', 'extension_paid'].includes(booking.status)) {
            return res.status(409).json({ success: false, message: 'The owner must approve the extension before payment' });
        }

        // Idempotency — refuse to create a new order if already paid
        if (booking.paymentStatus === 'paid') {
            return res.json({ success: true, booking, paymentStatus: 'paid' });
        }

        if (booking.paymentStatus !== 'unpaid') return res.status(409).json({ message: 'This payment has been refunded' });

        // ── Server-side amount calculation ──
        // We deliberately ignore any amount sent from the client and recompute
        // from the booking's stored pricing. This prevents tampering.
        const amountInRupees = Number(booking.pricing?.totalAmount || 0);
        if (!amountInRupees || amountInRupees <= 0) {
            return res.status(400).json({ success: false, message: 'Invalid booking amount' });
        }
        // Razorpay requires amount in paise as an integer
        const amountInPaise = Math.round(amountInRupees * 100);

        const receipt = 'rcpt_' + booking._id;
        let order;
        try {
            const orders = getRazorpay().orders;
            if (booking.paymentDetails?.orderId) {
                order = await orders.fetch(booking.paymentDetails.orderId);
            } else {
                const recent = await orders.all({ receipt });
                order = recent.items.find(item => item.receipt === receipt);
                if (!order) {
                    try {
                        order = await orders.create({ amount: amountInPaise, currency: 'INR', receipt });
                    } catch (err) {
                        // An earlier or competing call may have created the unique receipt.
                        const recovered = await orders.all({ receipt });
                        order = recovered.items.find(item => item.receipt === receipt);
                        if (!order) throw err;
                    }
                }
                const stored = await Booking.findOneAndUpdate({
                    _id: booking._id, paymentStatus: 'unpaid',
                    'paymentDetails.orderId': null, status: { $nin: closedStatuses },
                }, { $set: { 'paymentDetails.orderId': order.id, 'paymentDetails.amount': order.amount, 'paymentDetails.currency': order.currency } });
                if (!stored) {
                    const current = await Booking.findById(booking._id);
                    if (current?.paymentStatus === 'paid') return res.json({ success: true, booking: current, paymentStatus: 'paid' });
                    if (current?.paymentDetails?.orderId !== order.id || closedStatuses.includes(current?.status)) {
                        return res.status(409).json({ success: false, message: 'Booking changed. Refresh before paying.' });
                    }
                }
                booking.paymentDetails.orderId = order.id;
                booking.paymentDetails.amount = order.amount;
            }
        } catch (error) {
            console.error('[Payments] Could not obtain order:', error.statusCode || error.name);
            return res.status(503).json({ success: false, message: 'Payment is temporarily unavailable. Retry from your booking.' });
        }
        if (order.amount !== amountInPaise || order.currency !== 'INR') {
            return res.status(409).json({ success: false, message: 'Payment order amount does not match this booking' });
        }
        if (order.status === 'paid') {
            const paid = await reconcilePayment(booking);
            if (paid) return res.json({ success: true, booking: paid, paymentStatus: 'paid' });
            return res.status(409).json({ success: false, message: 'Payment is awaiting reconciliation. Check again shortly.' });
        }
        res.status(200).json({
            success: true,
            order,
            key_id: process.env.RAZORPAY_KEY_ID,
            amount: amountInPaise,
            currency: 'INR',
        });
    } catch (err) {
        next(err);
    }
};

/**
 * POST /api/payments/verify
 *
 * Body: { razorpay_order_id, razorpay_payment_id, razorpay_signature, bookingId }
 *
 * Workflow:
 *   1. Look up the booking, verify ownership.
 *   2. Verify the booking has a stored `paymentDetails.orderId` that
 *      matches the incoming `razorpay_order_id` (prevents swapping).
 *   3. Idempotency — if already paid, return success without re-verifying.
 *   4. Compute the expected HMAC-SHA256 signature using timing-safe compare.
 *   5. On match: set `paymentStatus = 'paid'`, `status = 'confirmed'`,
 *      store all payment details, push a timeline entry.
 */
exports.verifyPayment = async (req, res, next) => {
    try {
        const {
            razorpay_order_id,
            razorpay_payment_id,
            razorpay_signature,
            bookingId,
        } = req.body;

        if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature || !bookingId) {
            return res.status(400).json({ success: false, message: 'Missing required payment fields' });
        }

        const booking = await Booking.findById(bookingId);
        if (!booking) {
            return res.status(404).json({ success: false, message: 'Booking not found' });
        }

        if (booking.renter.toString() !== req.user._id.toString()) {
            return res.status(403).json({ success: false, message: 'Not authorized' });
        }

        // ── Order-id binding check ──
        // The order id we stored on the booking at create-order time must
        // match the order id Razorpay is now reporting as paid. This stops
        // an attacker from paying for booking B and using that signature to
        // mark booking A as paid.
        if (!booking.paymentDetails?.orderId || booking.paymentDetails.orderId !== razorpay_order_id) {
            return res.status(400).json({ success: false, message: 'Order ID does not match this booking' });
        }

        // ── Idempotency ──
        // If the booking is already paid, just return success without
        // re-running the signature check (the signature is single-use anyway).
        if (booking.paymentStatus === 'paid') {
            return res.status(200).json({
                success: true,
                message: 'Payment already verified',
                booking,
            });
        }

        // ── Signature verification (timing-safe) ──
        const body = `${razorpay_order_id}|${razorpay_payment_id}`;
        const expectedSignature = crypto
            .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
            .update(body)
            .digest('hex');

        // Convert both to Buffers and use timingSafeEqual to prevent
        // timing side-channel attacks.
        const a = Buffer.from(expectedSignature, 'utf8');
        const b = Buffer.from(String(razorpay_signature), 'utf8');
        let signaturesMatch = false;
        if (a.length === b.length) {
            signaturesMatch = crypto.timingSafeEqual(a, b);
        }

        if (!signaturesMatch) {
            // Persist the failure for audit trail
            booking.timeline.push({
                status: 'payment_failed',
                timestamp: new Date(),
                note: 'Razorpay signature verification failed.',
            });
            await Booking.updateOne({ _id: booking._id, paymentStatus: 'unpaid' }, {
                $push: { timeline: booking.timeline.at(-1).toObject() },
            });
            return res.status(400).json({ success: false, message: 'Invalid signature — payment verification failed' });
        }

        const paid = await reconcilePayment(booking, razorpay_payment_id);
        if (!paid) return res.status(409).json({ success: false, message: 'Payment is awaiting capture. Check again shortly.' });

        const populated = await Booking.findById(booking._id)
            .populate('listing', 'title slug images')
            .populate('renter', 'name email phone')
            .populate('owner', 'name email phone');

        res.status(200).json({
            success: true,
            message: 'Payment verified successfully',
            booking: populated,
        });
    } catch (err) {
        next(err);
    }
};

/**
 * POST /api/payments/status
 *
 * Body: { bookingId }
 *
 * Returns the current payment status of a booking. Useful for the frontend
 * to poll after a checkout that may have been interrupted (user closed
 * the tab, network dropped, etc.).
 */
exports.getPaymentStatus = async (req, res, next) => {
    try {
        const { bookingId } = req.body;
        if (!bookingId) return res.status(400).json({ success: false, message: 'bookingId is required' });

        const booking = await Booking.findById(bookingId).select('paymentStatus paymentDetails status renter owner listing extensionOf pricing');
        if (!booking) return res.status(404).json({ success: false, message: 'Booking not found' });

        if (booking.renter.toString() !== req.user._id.toString() &&
            booking.owner?.toString() !== req.user._id.toString()) {
            return res.status(403).json({ success: false, message: 'Not authorized' });
        }

        const current = booking.paymentStatus === 'unpaid' && booking.paymentDetails?.orderId
            ? await reconcilePayment(booking) || booking : booking;
        res.json({
            success: true,
            paymentStatus: current.paymentStatus,
            bookingStatus: current.status,
            orderId: booking.paymentDetails?.orderId || null,
            paymentId: current.paymentDetails?.paymentId || null,
            verifiedAt: current.paymentDetails?.verifiedAt || null,
        });
    } catch (err) {
        next(err);
    }
};

exports.handleWebhook = async (req, res, next) => {
    try {
        const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
        if (!secret) return res.sendStatus(503);
        if (!Buffer.isBuffer(req.body)) return res.sendStatus(400);
        const signature = req.get('x-razorpay-signature') || '';
        const expected = crypto.createHmac('sha256', secret).update(req.body).digest('hex');
        if (signature.length !== expected.length || !/^[a-f0-9]+$/.test(signature)
            || !crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return res.sendStatus(400);
        const event = JSON.parse(req.body.toString('utf8'));
        const payment = event.payload?.payment?.entity;
        if (event.event === 'payment.captured' && payment?.order_id && payment?.id) {
            const booking = await Booking.findOne({ 'paymentDetails.orderId': payment.order_id });
            if (!booking || (booking.paymentStatus === 'unpaid' && !await reconcilePayment(booking, payment.id))) {
                return res.sendStatus(503);
            }
        }
        if (event.event === 'refund.processed') {
            await recordRefund(event.payload?.refund?.entity, new Date((event.created_at || Date.now() / 1000) * 1000));
        }
        res.sendStatus(204);
    } catch (error) { next(error); }
};
