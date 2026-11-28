const mongoose = require('mongoose');
const Coupon = require('../models/Coupon');
const { couponDiscount } = require('../utils/couponPricing');
const Booking = require('../models/Booking');
const Listing = require('../models/Listing');
const Review = require('../models/Review');
const { sendNotification, getIO } = require('../utils/notifications');
const User = require('../models/User');
const SavedSearch = require('../models/SavedSearch');
const Notification = require('../models/Notification');
const { isCloudinaryConfigured } = require('../utils/cloudinary');

const BOOKING_POPULATE = [
    { path: 'listing', select: '_id title images category slug location pricePerDay' },
    { path: 'renter', select: '_id name avatar email phone' },
    { path: 'owner', select: '_id name avatar email phone' }
];

function calcPricing(listing, startDate, endDate) {
    const start = new Date(startDate);
    const end = new Date(endDate);
    const days = Math.ceil((end - start) / (1000 * 60 * 60 * 24)) || 1;
    let pricePerDay = listing.pricePerDay;

    // Apply weekly/monthly discount rates
    if (days >= 30 && listing.pricePerMonth) {
        pricePerDay = listing.pricePerMonth / 30;
    } else if (days >= 7 && listing.pricePerWeek) {
        pricePerDay = listing.pricePerWeek / 7;
    }

    const subtotal = Math.round(pricePerDay * days);
    const securityDeposit = listing.securityDeposit || 0;
    const { PLATFORM_FEE_RATE } = require('../config/constants');
    const platformFee = Math.round(subtotal * PLATFORM_FEE_RATE);
    const totalAmount = subtotal + securityDeposit + platformFee;

    return {
        pricePerDay,
        subtotal,
        securityDeposit,
        platformFee,
        totalAmount
    };
}

const reservedStatuses = ['pending', 'approved', 'active', 'confirmed', 'disputed'];
const PAGE_SIZE = 20;
const getPage = value => Math.min(10000, Math.max(1, parseInt(value, 10) || 1));
const bookingError = (status, message) => Object.assign(new Error(message), { status });

async function checkExtensionDates(parent, endDate, session) {
    const listing = await Listing.findOneAndUpdate(
        { _id: parent.listing }, { $inc: { reservationVersion: 1 } }, { session, timestamps: false },
    );
    if (!listing || endDate <= parent.endDate || endDate <= new Date()) throw bookingError(400, 'Choose a later return date');
    if (listing.availability?.unavailableDates?.some(date => date >= parent.endDate && date < endDate)) {
        throw bookingError(409, 'The owner has blocked dates in this extension');
    }
    const conflict = await Booking.exists({
        listing: parent.listing, status: { $in: reservedStatuses },
        startDate: { $lt: endDate }, endDate: { $gt: parent.endDate },
    }).session(session);
    if (conflict) throw bookingError(409, 'Those dates are already reserved');
    return listing;
}

exports.requestExtension = async (req, res, next) => {
    try {
        const endDate = new Date(req.body.endDate);
        if (typeof req.body.endDate !== 'string' || !Number.isFinite(+endDate)) throw bookingError(400, 'Choose a valid return date');
        const quoteOnly = req.body.quoteOnly === true;
        const extension = await mongoose.connection.transaction(async (session) => {
            const parent = await Booking.findOne({
                _id: req.params.id, renter: req.user._id, status: 'active', paymentStatus: 'paid', extensionOf: null,
            }).session(session);
            if (!parent) throw bookingError(404, 'Active rental not found');
            const listing = await checkExtensionDates(parent, endDate, session);
            if (await Booking.exists({ extensionOf: parent._id, status: { $in: ['extension_requested', 'approved'] } }).session(session)) {
                throw bookingError(409, 'An extension is already awaiting approval or payment');
            }
            const pricing = calcPricing(listing, parent.endDate, endDate);
            pricing.totalAmount -= pricing.securityDeposit;
            pricing.securityDeposit = 0;
            if (pricing.totalAmount <= 0) throw bookingError(400, 'This extension cannot be priced');
            if (quoteOnly) return { pricing };
            if (pricing.totalAmount !== req.body.quotedAmount) throw bookingError(409, 'The extension price changed. Get a new quote.');
            const [request] = await Booking.create([{
                listing: parent.listing, owner: parent.owner, renter: parent.renter, pricing,
                startDate: parent.endDate, endDate, extensionOf: parent._id, status: 'extension_requested',
            }], { session });
            return request;
        });
        if (quoteOnly) return res.json({ success: true, pricing: extension.pricing });
        await sendNotification({
            recipient: extension.owner, sender: req.user._id, type: 'booking_request',
            title: 'Rental extension requested', content: 'Review the dates and price in Bookings.', link: '/bookings',
        });
        res.status(201).json({ success: true, booking: extension });
    } catch (error) {
        if (error.status) return res.status(error.status).json({ success: false, message: error.message });
        next(error);
    }
};

exports.checkConditionAccess = async (req, res, next) => {
    try {
        const booking = await Booking.findOne({
            _id: req.params.id,
            $or: [{ owner: req.user._id }, { renter: req.user._id }],
        });
        if (!booking) return res.status(404).json({ success: false, message: 'Booking not found' });
        if (booking.paymentStatus !== 'paid') {
            return res.status(409).json({ success: false, message: 'Condition records require a paid booking' });
        }
        req.conditionBooking = booking;
        next();
    } catch (error) { next(error); }
};

exports.addConditionReport = async (req, res, next) => {
    try {
        const { stage } = req.body;
        const allowed = stage === 'pickup' ? ['confirmed', 'approved', 'active'] : ['active', 'completed', 'disputed'];
        if (!['pickup', 'return'].includes(stage) || !req.files?.length) {
            return res.status(400).json({ success: false, message: 'Choose pickup or return and attach photos' });
        }
        const photos = req.files.map(file => ({
            url: isCloudinaryConfigured ? file.path : '/uploads/listings/' + file.filename,
        }));
        const report = { stage, photos, submittedBy: req.user._id };
        const booking = await Booking.findOneAndUpdate({
            _id: req.conditionBooking._id,
            status: { $in: allowed },
            conditionReports: { $not: { $elemMatch: { stage } } },
        }, { $push: { conditionReports: report } }, { new: true, runValidators: true });
        if (!booking) return res.status(409).json({ success: false, message: 'A report exists or this stage is unavailable' });
        res.status(201).json({ success: true, conditionReports: booking.conditionReports });
    } catch (error) { next(error); }
};

exports.acknowledgeConditionReport = async (req, res, next) => {
    try {
        const booking = await Booking.findOneAndUpdate({
            _id: req.conditionBooking._id,
            conditionReports: { $elemMatch: {
                _id: req.params.reportId, submittedBy: { $ne: req.user._id }, acknowledgedAt: null,
            } },
        }, { $set: { 'conditionReports.$.acknowledgedAt': new Date() } }, { new: true });
        if (!booking) return res.status(409).json({ success: false, message: 'This report cannot be acknowledged' });
        res.json({ success: true, conditionReports: booking.conditionReports });
    } catch (error) { next(error); }
};

async function notifyAvailability(booking, title) {
    const candidates = await SavedSearch.find({
        'availability.listing': booking.listing, alertEnabled: true,
        lastNotified: null, 'availability.startDate': { $lt: booking.endDate },
        'availability.endDate': { $gt: new Date(Math.max(Date.now(), +booking.startDate)) },
    }).select('_id').cursor();
    for await (const candidate of candidates) {
        const notification = await mongoose.connection.transaction(async (session) => {
            const listing = await Listing.findOneAndUpdate(
                { _id: booking.listing, isActive: true, 'availability.isAvailable': true },
                { $inc: { reservationVersion: 1 } }, { session, timestamps: false },
            );
            if (!listing) return null;
            const alert = await SavedSearch.findOne({ _id: candidate._id, alertEnabled: true, lastNotified: null }).session(session);
            if (!alert) return null;
            if (listing.availability.unavailableDates?.some(date =>
                date >= alert.availability.startDate && date < alert.availability.endDate)) return null;
            const occupied = await Booking.exists({
                listing: booking.listing, status: { $in: reservedStatuses },
                startDate: { $lt: alert.availability.endDate }, endDate: { $gt: alert.availability.startDate },
            }).session(session);
            if (occupied) return null;
            alert.lastNotified = new Date();
            await alert.save({ session });
            const [entry] = await Notification.create([{
                recipient: alert.user, type: 'system', title: 'Rental dates available',
                content: `${title} is available for your saved dates.`, link: `/listings/${booking.listing}`,
            }], { session });
            return entry;
        });
        if (notification) getIO()?.to(String(notification.recipient)).emit('notification', notification);
    }
}

exports.watchAvailability = async (req, res, next) => {
    try {
        const { listingId, startDate, endDate } = req.body;
        const listing = await Listing.findOne({ _id: listingId, isActive: true }).select('title owner');
        if (!listing) throw bookingError(404, 'Listing not found');
        if (listing.owner.equals(req.user._id)) throw bookingError(400, 'You own this listing');
        const key = {
            user: req.user._id, 'availability.listing': listingId,
            'availability.startDate': startDate, 'availability.endDate': endDate,
        };
        const alert = await SavedSearch.findOneAndUpdate(
            key,
            { $setOnInsert: { name: listing.title }, $set: { alertEnabled: true } },
            { upsert: true, new: true },
        );
        res.json({ success: true, savedSearch: alert });
    } catch (error) {
        if (error.status) return res.status(error.status).json({ success: false, message: error.message });
        next(error);
    }
};

exports.createBooking = async (req, res, next) => {
    try {
        const { listingId, startDate, endDate, deliveryMethod, notes, couponCode, requestId } = req.body;
        const renter = req.user._id;
        const result = await mongoose.connection.transaction(async (session) => {
            // Serialize bookings for this listing before querying its reservations.
            const listing = await Listing.findOneAndUpdate(
                { _id: listingId }, { $inc: { reservationVersion: 1 } },
                { session, timestamps: false },
            );
            if (!listing) throw bookingError(404, 'Listing not found');
            if (requestId) {
                const previous = await Booking.findOne({ renter, requestId }).session(session);
                if (previous) {
                    if (!previous.listing.equals(listing._id)
                        || +previous.startDate !== +startDate || +previous.endDate !== +endDate) {
                        throw bookingError(409, 'Request ID already used for another reservation');
                    }
                    return { booking: previous, created: false };
                }
            }
            if (!listing.isActive || !listing.availability?.isAvailable) throw bookingError(400, 'Listing is not available');
            if (listing.owner.equals(renter)) throw bookingError(400, 'Cannot book your own listing');
            const rentalDays = Math.ceil((endDate - startDate) / 86400000);
            const { minRentalDays = 1, maxRentalDays = 30 } = listing.availability;
            if (rentalDays < minRentalDays || rentalDays > maxRentalDays) {
                throw bookingError(400, 'Select a rental of ' + minRentalDays + ' to ' + maxRentalDays + ' days');
            }
            if (listing.availability.unavailableDates?.some(date => date >= startDate && date < endDate)) {
                throw bookingError(409, 'The owner has blocked dates in this rental');
            }

            // The return date is excluded from the occupied interval.
            const conflict = await Booking.exists({
                listing: listingId, status: { $in: reservedStatuses },
                startDate: { $lt: endDate }, endDate: { $gt: startDate },
            }).session(session);
            if (conflict) throw bookingError(409, 'Listing is not available for selected dates');

            const pricing = calcPricing(listing, startDate, endDate);
            let coupon;
            let discount = 0;
            if (couponCode) {
                const now = new Date();
                coupon = await Coupon.findOneAndUpdate({
                    code: couponCode.trim().toUpperCase(), isActive: true,
                    validFrom: { $lte: now }, validUntil: { $gte: now },
                    minBookingAmount: { $lte: pricing.subtotal }, usedBy: { $ne: renter },
                    $or: [{ maxUses: null }, { $expr: { $lt: ['$usedCount', '$maxUses'] } }],
                }, { $inc: { usedCount: 1 }, $addToSet: { usedBy: renter } }, { session });
                if (!coupon) throw bookingError(400, 'Coupon is unavailable for this booking');
                discount = couponDiscount(coupon, pricing.subtotal);
            }
            const user = await User.findById(renter).select('referralCredits').session(session);
            const credit = Math.min(Math.max(0, user?.referralCredits || 0), pricing.subtotal - discount);
            if (credit > 0) {
                const debit = await User.updateOne(
                    { _id: renter, referralCredits: { $gte: credit } },
                    { $inc: { referralCredits: -credit } }, { session },
                );
                if (debit.modifiedCount !== 1) throw bookingError(409, 'Referral balance changed. Try again.');
            }
            const [booking] = await Booking.create([{
                listing: listingId, renter, owner: listing.owner, startDate, endDate, requestId,
                pricing: { ...pricing, totalAmount: pricing.totalAmount - discount - credit },
                discount: discount + credit, coupon: coupon?._id,
                deliveryMethod: deliveryMethod || 'pickup', notes: { renter: notes || '' },
                timeline: [{ status: 'pending', note: 'Booking request sent.' }],
            }], { session });
            return { booking, created: true, listingTitle: listing.title };
        });

        result.booking.$session(null);
        if (result.created) {
            await sendNotification({
                recipient: result.booking.owner, sender: renter,
                type: 'booking_request', title: 'New Booking Request',
                content: req.user.name + ' wants to rent your ' + result.listingTitle, link: '/bookings',
            });
        }
        await result.booking.populate(BOOKING_POPULATE);
        res.status(result.created ? 201 : 200).json({ success: true, booking: result.booking });
    } catch (err) {
        if (err.code === 11000 && err.keyPattern?.requestId) {
            return res.status(409).json({ success: false, message: 'Reservation request already exists. Retry the same reservation.' });
        }
        if (err.status) return res.status(err.status).json({ success: false, message: err.message });
        next(err);
    }
};

// GET /api/bookings/my — renter's bookings
exports.getMyBookings = async (req, res, next) => {
    try {
        const { status } = req.query;
        const page = getPage(req.query.page);
        const query = { renter: req.user._id };
        if (status) query.status = status;

        const bookings = await Booking.find(query)
            .sort({ createdAt: -1, _id: -1 })
            .skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE + 1)
            .populate(BOOKING_POPULATE)
            .lean();

        // Check for rich reviews on completed bookings (item + owner)
        const hasNext = bookings.length > PAGE_SIZE;
        if (hasNext) bookings.pop();
        const completedIds = bookings.filter(b => b.status === 'completed').map(b => b._id);
        const existingReviews = completedIds.length > 0
            ? await Review.find({ booking: { $in: completedIds }, reviewer: req.user._id }).select('booking type')
            : [];
        // A booking is fully reviewed when BOTH item and owner reviews exist (for renters)
        const reviewTypesByBooking = {};
        existingReviews.forEach(r => {
            const bid = r.booking.toString();
            if (!reviewTypesByBooking[bid]) reviewTypesByBooking[bid] = new Set();
            reviewTypesByBooking[bid].add(r.type);
        });

        const withReviewFlag = bookings.map(b => ({
            ...b,
            hasReview: (reviewTypesByBooking[b._id.toString()]?.has('item') && reviewTypesByBooking[b._id.toString()]?.has('owner')) || !!b.review?.rating
        }));

        res.json({ success: true, bookings: withReviewFlag, pagination: { page, hasNext } });
    } catch (err) {
        next(err);
    }
};

// GET /api/bookings/received — owner's incoming bookings
exports.getReceivedBookings = async (req, res, next) => {
    try {
        const { status } = req.query;
        const page = getPage(req.query.page);
        const query = { owner: req.user._id };
        if (status) query.status = status;

        const bookings = await Booking.find(query)
            .sort({ createdAt: -1, _id: -1 })
            .skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE + 1)
            .populate(BOOKING_POPULATE)
            .lean();

        // Check for rich reviews on completed bookings (owner reviews renters)
        const hasNext = bookings.length > PAGE_SIZE;
        if (hasNext) bookings.pop();
        const completedIds = bookings.filter(b => b.status === 'completed').map(b => b._id);
        const existingReviews = completedIds.length > 0
            ? await Review.find({ booking: { $in: completedIds }, reviewer: req.user._id }).select('booking type')
            : [];
        const reviewedBookingIds = new Set(existingReviews.map(r => r.booking.toString()));

        const withReviewFlag = bookings.map(b => ({
            ...b,
            hasReview: reviewedBookingIds.has(b._id.toString()) || !!b.review?.rating
        }))

        res.json({ success: true, bookings: withReviewFlag, pagination: { page, hasNext } });
    } catch (err) {
        next(err);
    }
};

// PUT /api/bookings/:id/status
exports.updateBookingStatus = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { status, note } = req.body;

        const booking = await Booking.findById(id);
        if (!booking) return res.status(404).json({ success: false, message: 'Booking not found' });

        const isOwner = booking.owner.toString() === req.user._id.toString();
        const isRenter = booking.renter.toString() === req.user._id.toString();

        if (!isOwner && !isRenter) {
            return res.status(403).json({ success: false, message: 'Not authorized' });
        }

        // Validate state transitions
        const OWNER_TRANSITIONS = {
            extension_requested: ['approved', 'declined'],
            pending: ['confirmed', 'approved', 'declined', 'rejected', 'cancelled'],
            confirmed: ['active', 'cancelled'],
            approved: ['active', 'cancelled'],
            active: ['completed'],
        };
        const RENTER_TRANSITIONS = {
            extension_requested: ['cancelled'],
            pending: ['cancelled'],
            confirmed: ['cancelled'],
            approved: ['cancelled'],
        };

        const allowed = isOwner ? OWNER_TRANSITIONS[booking.status] : RENTER_TRANSITIONS[booking.status];
        if (!allowed || !allowed.includes(status)) {
            return res.status(400).json({
                success: false,
                message: `Cannot change status from ${booking.status} to ${status}`,
            });
        }

        if (booking.extensionOf && !['approved', 'declined', 'cancelled'].includes(status)) {
            throw bookingError(400, 'Extension dates are added after payment');
        }
        if (booking.extensionOf && status === 'approved') {
            await mongoose.connection.transaction(async session => {
                const parent = await Booking.findOne({ _id: booking.extensionOf, status: 'active', endDate: booking.startDate }).session(session);
                if (!parent) throw bookingError(409, 'The original rental has changed');
                await checkExtensionDates(parent, booking.endDate, session);
                const result = await Booking.updateOne({ _id: booking._id, status: 'extension_requested' }, {
                    $set: { status: 'approved' }, $push: { timeline: { status, note: 'Extension approved' } },
                }, { session });
                if (!result.modifiedCount) throw bookingError(409, 'Extension has already changed');
            });
            await sendNotification({
                recipient: booking.renter, sender: req.user._id, type: 'booking_status',
                title: 'Extension approved', content: 'Pay in Bookings to confirm the new return date.', link: '/bookings',
            });
            return res.json({ success: true, booking: await Booking.findById(id).populate(BOOKING_POPULATE) });
        }
        const previousStatus = booking.status;
        booking.status = status;
        booking.timeline.push({
            status,
            timestamp: new Date(),
            note: note || `Status changed to ${status}`
        });

        const updated = await Booking.updateOne({ _id: booking._id, status: previousStatus }, {
            $set: { status }, $push: { timeline: booking.timeline.at(-1).toObject() },
        });
        if (!updated.modifiedCount) throw bookingError(409, 'Booking changed. Please refresh.');
        if (status === 'completed') {
            // Increment totalRentals on the listing
            await Listing.findByIdAndUpdate(booking.listing, { $inc: { totalRentals: 1 } });
        }


        // Send notification to the other party
        const listing = await Listing.findById(booking.listing).select('title');
        const listingTitle = listing?.title || 'your listing';
        if (['cancelled', 'rejected', 'declined'].includes(status)) {
            await notifyAvailability(booking, listingTitle).catch(error =>
                console.error('[Availability] Notification failed:', error.message));
        }

        const statusMessages = {
            confirmed: { title: 'Booking Confirmed! ✅', content: `Your booking for "${listingTitle}" has been confirmed by the owner.` },
            approved: { title: 'Booking Approved! ✅', content: `Your booking for "${listingTitle}" has been approved by the owner.` },
            declined: { title: 'Booking Declined ❌', content: `Your booking for "${listingTitle}" was declined by the owner.` },
            rejected: { title: 'Booking Rejected ❌', content: `Your booking for "${listingTitle}" was rejected by the owner.` },
            cancelled: { title: 'Booking Cancelled', content: `A booking for "${listingTitle}" has been cancelled.` },
            active: { title: 'Rental Started! 🚀', content: `Your rental for "${listingTitle}" is now active.` },
            completed: { title: 'Rental Completed 🎉', content: `Your rental for "${listingTitle}" has been marked as completed.` },
        };

        const msg = statusMessages[status] || { title: 'Booking Updated', content: `Your booking for "${listingTitle}" was updated to ${status}.` };

        if (isOwner) {
            // Owner made the change => notify the renter
            await sendNotification({
                recipient: booking.renter,
                sender: req.user._id,
                type: 'booking_status',
                title: msg.title,
                content: msg.content,
                link: '/bookings'
            });
        } else {
            // Renter made the change (e.g. cancelled) => notify the owner
            await sendNotification({
                recipient: booking.owner,
                sender: req.user._id,
                type: 'booking_status',
                title: msg.title,
                content: `${req.user.name} cancelled a booking for "${listingTitle}".`,
                link: '/bookings'
            });
        }

        const populated = await Booking.findById(booking._id).populate(BOOKING_POPULATE);
        res.json({ success: true, booking: populated });
    } catch (err) {
        if (err.status) return res.status(err.status).json({ success: false, message: err.message });
        next(err);
    }
};

// POST /api/bookings/:id/review (DEPRECATED — use /api/reviews instead)
exports.addReview = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { rating, comment } = req.body;

        const booking = await Booking.findById(id);
        if (!booking) return res.status(404).json({ success: false, message: 'Booking not found' });

        if (booking.renter.toString() !== req.user._id.toString()) {
            return res.status(403).json({ success: false, message: 'Only the renter can leave a review' });
        }

        if (booking.status !== 'completed') {
            return res.status(400).json({ success: false, message: 'Can only review completed bookings' });
        }

        if (booking.review && booking.review.rating) {
            return res.status(400).json({ success: false, message: 'Review already submitted' });
        }

        // Save embedded review for backward compatibility
        booking.review = {
            rating: Number(rating),
            comment,
            timestamp: new Date()
        };
        await booking.save();

        // Also create in the Review model for the unified system
        try {
            const existingReview = await Review.findOne({ booking: id, type: 'item', reviewer: req.user._id });
            if (!existingReview) {
                await Review.create({
                    booking: id,
                    listing: booking.listing,
                    reviewer: req.user._id,
                    type: 'item',
                    rating: Number(rating),
                    comment,
                });
            }
        } catch (reviewErr) {
            console.error('Error creating Review model entry:', reviewErr);
        }

        // 4.3 — Use MongoDB aggregation instead of in-memory (4.3)
        const [agg] = await Review.aggregate([
            { $match: { listing: booking.listing, type: 'item' } },
            { $group: { _id: null, avg: { $avg: '$rating' }, count: { $sum: 1 } } }
        ]);
        await Listing.findByIdAndUpdate(booking.listing, {
            rating: { average: agg ? Math.round(agg.avg * 10) / 10 : 0, count: agg ? agg.count : 0 }
        });

        res.json({ success: true, review: booking.review });
    } catch (err) {
        next(err);
    }
};

// GET /api/bookings/listing/:listingId
exports.getListingReviews = async (req, res, next) => {
    try {
        const { listingId } = req.params;
        let finalId = listingId;

        if (!listingId.match(/^[0-9a-fA-F]{24}$/)) {
            const listing = await Listing.findOne({ slug: listingId }).select('_id');
            if (!listing) return res.json({ success: true, reviews: [] });
            finalId = listing._id;
        }

        // Use the unified Review model
        const reviews = await Review.find({ listing: finalId, type: 'item' })
            .sort('-createdAt')
            .populate('reviewer', 'name avatar')
            .limit(50)
            .lean();

        res.json({ success: true, reviews });
    } catch (err) {
        next(err);
    }
};

// GET /api/bookings/listing/:listingId/dates
exports.getListingBookedDates = async (req, res, next) => {
    try {
        const { listingId } = req.params;
        let finalId = listingId;

        if (!listingId.match(/^[0-9a-fA-F]{24}$/)) {
            const listing = await Listing.findOne({ slug: listingId }).select('_id');
            if (!listing) return res.json({ success: true, dates: [] });
            finalId = listing._id;
        }

        const bookings = await Booking.find({
            listing: finalId,
            status: { $in: reservedStatuses },
            endDate: { $gte: new Date() }
        }).select('startDate endDate').lean();

        res.json({ success: true, dates: bookings });
    } catch (err) {
        next(err);
    }
};
