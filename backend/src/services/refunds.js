const { runTransaction } = require('../utils/transaction');
const mongoose = require('mongoose');
const Booking = require('../models/Booking');
const { toPaise } = require('./commission');

const keys = ['depositPaise', 'rentalPaise', 'renterFeePaise'];

function allocation(booking, amount, input, except) {
    const limits = [toPaise(booking.pricing.securityDeposit || 0),
        Math.max(0, toPaise(booking.pricing.subtotal) - toPaise(booking.discount || 0)),
        toPaise(booking.pricing.platformFee || 0)];
    const values = keys.map(key => input[key] == null || input[key] === '' ? 0 : Number(input[key]));
    if (values.reduce((sum, value) => sum + value, 0) !== amount
        || !values.every((value, i) => Number.isSafeInteger(value) && value >= 0 && value
            + booking.refunds.filter(row => row.providerId !== except)
                .reduce((sum, row) => sum + (row[keys[i]] || 0), 0) <= limits[i])) return null;
    return Object.fromEntries(keys.map((key, i) => [key, values[i]]));
}

async function updateDecisionHold(booking, total, session) {
    if (booking.paymentStatus !== 'refunded' && booking.refunds.some(entry => entry.rentalPaise == null)) return;
    const Dispute = require('../models/Dispute');
    const decisions = await Dispute.find({ booking: booking._id, status: 'resolved' })
        .select('resolution.refundAmount').session(session);
    const decided = decisions.reduce((sum, entry) => sum + toPaise(entry.resolution?.refundAmount || 0), 0);
    booking.refundDecisionPending = total < decided;
}

async function classifyRefund(req, res, next) {
    try {
        await runTransaction(async session => {
            const booking = await Booking.findById(req.params.id).session(session);
            const refund = booking?.refunds.find(row => row.providerId === req.params.providerId);
            if (!refund) throw Object.assign(new Error('Confirmed refund not found'), { statusCode: 404 });
            const breakdown = allocation(booking, refund.amountPaise, req.body || {}, refund.providerId);
            if (!breakdown) throw Object.assign(new Error('The allocation must match the refund and captured components'), { statusCode: 400 });
            if (refund.rentalPaise != null && keys.some(key => refund[key] !== breakdown[key])) {
                throw Object.assign(new Error('This refund already has an allocation'), { statusCode: 409 });
            }
            Object.assign(refund, breakdown, { classifiedBy: req.user._id });
            await updateDecisionHold(booking, booking.refunds.reduce((sum, row) => sum + row.amountPaise, 0), session);
            await booking.save({ session });
        });
        res.sendStatus(204);
    } catch (error) { next(error); }
}

async function recordRefund(refund, occurredAt) {
    if (!refund?.id || !refund.payment_id || refund.currency !== 'INR' || refund.status !== 'processed'
        || !Number.isSafeInteger(refund.amount) || refund.amount <= 0) return;
    await runTransaction(async session => {
        const booking = await Booking.findOne({ 'paymentDetails.paymentId': refund.payment_id,
            'paymentDetails.verifiedAt': { $ne: null } }).session(session);
        if (!booking) throw Object.assign(new Error('Capture must be reconciled before recording refund'), { statusCode: 503 });
        if (booking.refunds.some(entry => entry.providerId === refund.id)) return;
        const captured = booking.paymentDetails.amount ?? toPaise(booking.pricing.totalAmount);
        const total = booking.refunds.reduce((sum, entry) => sum + entry.amountPaise, refund.amount);
        if (total > captured) throw new Error('Refunds exceed the captured payment');
        const breakdown = allocation(booking, refund.amount, refund.notes || {});
        booking.refunds.push({
            providerId: refund.id, amountPaise: refund.amount,
            processedAt: occurredAt,
            ...breakdown,
        });
        booking.paymentStatus = total === captured ? 'refunded' : 'partially_refunded';
        if (booking.paymentStatus === 'refunded') booking.paymentDetails.reconciliationRequired = false;
        await updateDecisionHold(booking, total, session);
        await booking.save({ session });
    });
}

module.exports = { recordRefund, classifyRefund };
