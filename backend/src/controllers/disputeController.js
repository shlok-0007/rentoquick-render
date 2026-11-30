const { runTransaction } = require('../utils/transaction');
const mongoose = require('mongoose');
const Dispute = require('../models/Dispute');
const Booking = require('../models/Booking');
const { sendNotification } = require('../utils/notifications');

// POST /api/disputes
exports.raiseDispute = async (req, res, next) => {
    try {
        const { bookingId, reason, description, evidence } = req.body;

        const result = await runTransaction(async session => {
            const booking = await Booking.findById(bookingId).session(session);
            if (!booking) return { status: 404, message: 'Booking not found' };
            const isRenter = booking.renter.equals(req.user._id);
            if (!isRenter && !booking.owner.equals(req.user._id)) return { status: 403, message: 'Not authorized' };
            if (!['confirmed', 'active', 'completed'].includes(booking.status) || booking.paymentStatus !== 'paid') {
                return { status: 409, message: 'Only paid rentals can be disputed' };
            }

            const existing = await Dispute.exists({ booking: bookingId, status: { $in: ['open', 'under_review'] } }).session(session);
            if (existing) return { status: 409, message: 'An active dispute already exists for this booking' };
            const against = isRenter ? booking.owner : booking.renter;
            const [dispute] = await Dispute.create([{
                booking: bookingId, raisedBy: req.user._id, against, reason, description,
                evidence: evidence || [], previousBookingStatus: booking.status,
                timeline: [{ status: 'open', note: 'Dispute raised' }],
            }], { session });
            booking.status = 'disputed';
            booking.timeline.push({ status: 'disputed', note: 'A dispute has been raised.' });
            await booking.save({ session });
            return { dispute, against };
        });
        if (!result.dispute) return res.status(result.status).json({ success: false, message: result.message });
        const { dispute, against } = result;

        // Notify the other party
        await sendNotification({
            recipient: against,
            sender: req.user._id,
            type: 'dispute',
            title: 'Dispute Raised ⚠️',
            content: `A dispute has been raised for a booking: ${reason}`,
            link: '/disputes',
        });

        const populated = await Dispute.findById(dispute._id)
            .populate('raisedBy', 'name avatar')
            .populate('against', 'name avatar')
            .populate('booking', 'listing startDate endDate');

        res.status(201).json({ success: true, dispute: populated });
    } catch (err) {
        next(err);
    }
};

// GET /api/disputes/my
exports.getMyDisputes = async (req, res, next) => {
    try {
        const disputes = await Dispute.find({
            $or: [{ raisedBy: req.user._id }, { against: req.user._id }]
        })
            .sort('-createdAt')
            .populate('raisedBy', 'name avatar')
            .populate('against', 'name avatar')
            .populate({
                path: 'booking',
                select: 'listing startDate endDate status',
                populate: { path: 'listing', select: 'title images slug' }
            });

        res.json({ success: true, disputes });
    } catch (err) {
        next(err);
    }
};

// GET /api/disputes/:id
exports.getDisputeById = async (req, res, next) => {
    try {
        const dispute = await Dispute.findById(req.params.id)
            .populate('raisedBy', 'name avatar email')
            .populate('against', 'name avatar email')
            .populate('responses.user', 'name avatar')
            .populate({
                path: 'booking',
                populate: [
                    { path: 'listing', select: 'title images slug pricePerDay' },
                    { path: 'renter', select: 'name avatar' },
                    { path: 'owner', select: 'name avatar' }
                ]
            });

        if (!dispute) return res.status(404).json({ success: false, message: 'Dispute not found' });

        const isInvolved = [dispute.raisedBy._id.toString(), dispute.against._id.toString()].includes(req.user._id.toString());
        if (!isInvolved && req.user.role !== 'admin') {
            return res.status(403).json({ success: false, message: 'Not authorized' });
        }

        res.json({ success: true, dispute });
    } catch (err) {
        next(err);
    }
};

// PUT /api/disputes/:id/respond
exports.respondToDispute = async (req, res, next) => {
    try {
        const dispute = await Dispute.findOneAndUpdate({
            _id: req.params.id, status: { $in: ['open', 'under_review'] },
            $or: [{ raisedBy: req.user._id }, { against: req.user._id }],
        }, { $push: { responses: {
            user: req.user._id, message: req.body.message, attachments: req.body.attachments || [],
        } } }, { new: true, runValidators: true });
        if (!dispute) return res.status(404).json({ success: false, message: 'Open dispute not found' });

        // Notify other party
        const otherParty = dispute.raisedBy.toString() === req.user._id.toString()
            ? dispute.against : dispute.raisedBy;

        await sendNotification({
            recipient: otherParty,
            sender: req.user._id,
            type: 'dispute',
            title: 'Dispute Response',
            content: 'A new response has been added to your dispute.',
            link: '/disputes',
        });

        res.json({ success: true, dispute });
    } catch (err) {
        next(err);
    }
};

// PUT /api/disputes/:id/resolve (admin)
exports.resolveDispute = async (req, res, next) => {
    try {
        const { decision, refundAmount = 0, adminNotes = '' } = req.body;
        if (typeof decision !== 'string' || !decision.trim() || !Number.isFinite(Number(refundAmount)) || Number(refundAmount) < 0) {
            return res.status(400).json({ success: false, message: 'Invalid dispute decision or refund amount' });
        }
        const result = await runTransaction(async session => {
            const dispute = await Dispute.findById(req.params.id).session(session);
            if (!dispute) return { status: 404, message: 'Dispute not found' };
            if (dispute.status === 'resolved') return { dispute, changed: false };
            if (!['open', 'under_review'].includes(dispute.status)) return { status: 409, message: 'Dispute is closed' };
            const booking = await Booking.findById(dispute.booking).session(session);
            if (!booking || Number(refundAmount) > (booking.pricing?.totalAmount || 0)) {
                return { status: 400, message: 'Refund decision exceeds the booking total or booking is missing' };
            }
            if (booking.status === 'disputed') {
                const prior = dispute.previousBookingStatus;
                booking.status = ['confirmed', 'active', 'completed'].includes(prior) ? prior : 'cancelled';
                booking.timeline.push({ status: booking.status, note: 'Dispute resolved' });
            }
            const confirmed = booking.refunds.reduce((sum, row) => sum + row.amountPaise, 0);
            if (Math.round(Number(refundAmount) * 100) > confirmed) booking.refundDecisionPending = true;
            await booking.save({ session });
            dispute.status = 'resolved';
            dispute.resolution = { decision: decision.trim(), refundAmount, resolvedBy: req.user._id, resolvedAt: new Date() };
            dispute.adminNotes = adminNotes;
            dispute.timeline.push({ status: 'resolved', note: decision.trim() });
            await dispute.save({ session });
            return { dispute, changed: true };
        });
        if (!result.dispute) return res.status(result.status).json({ success: false, message: result.message });
        const { dispute } = result;
        if (!result.changed) return res.json({ success: true, dispute });

        // Notify both parties
        for (const uid of [dispute.raisedBy, dispute.against]) {
            await sendNotification({
                recipient: uid,
                sender: req.user._id,
                type: 'dispute',
                title: 'Dispute Resolved ✅',
                content: `Your dispute has been resolved: ${req.body.decision}`,
                link: '/disputes',
            });
        }

        res.json({ success: true, dispute });
    } catch (err) {
        next(err);
    }
};

// GET /api/disputes (admin - all disputes)
exports.getAllDisputes = async (req, res, next) => {
    try {
        const disputes = await Dispute.find()
            .sort('-createdAt')
            .populate('raisedBy', 'name avatar')
            .populate('against', 'name avatar')
            .populate({
                path: 'booking',
                select: 'listing startDate endDate status',
                populate: { path: 'listing', select: 'title slug' }
            });

        res.json({ success: true, disputes });
    } catch (err) {
        next(err);
    }
};
