const User = require('../models/User');
const { getIO } = require('../utils/notifications');
const Listing = require('../models/Listing');
const Booking = require('../models/Booking');

// GET /api/admin/stats
exports.getStats = async (req, res, next) => {
    try {
        const stats = {
            totalUsers: await User.countDocuments(),
            totalListings: await Listing.countDocuments(),
            totalBookings: await Booking.countDocuments(),
            paymentReconciliations: await Booking.countDocuments({ 'paymentDetails.reconciliationRequired': true }),
            pendingListings: await Listing.countDocuments({ moderationPending: true, isActive: false, deletedAt: null }),
            revenue: await Booking.aggregate([
                { $match: { paymentStatus: 'paid' } },
                { $group: {
                    _id: null,
                    total: { $sum: '$pricing.totalAmount' },
                    deposit: { $sum: '$pricing.securityDeposit' },
                    platformFee: { $sum: '$pricing.platformFee' },
                } }
            ])
        };

        res.status(200).json({ success: true, stats });
    } catch (err) {
        next(err);
    }
};

// GET /api/admin/users
exports.getUsers = async (req, res, next) => {
    try {
        const { page = 1, limit = 20 } = req.query;
        const skip = (Number(page) - 1) * Number(limit);
        const users = await User.find()
            .select('name email avatar role isSuspended isVerified isEmailVerified createdAt')
            .sort('-createdAt')
            .skip(skip)
            .limit(Number(limit));
        const total = await User.countDocuments();
        res.status(200).json({ success: true, users, pagination: { total, page: Number(page), totalPages: Math.ceil(total / Number(limit)) } });
    } catch (err) {
        next(err);
    }
};

// GET /api/admin/listings
exports.getListings = async (req, res, next) => {
    try {
        const page = Math.min(10000, Math.max(1, parseInt(req.query.page, 10) || 1));
        const listings = await Listing.find({ deletedAt: null }).sort({ createdAt: -1, _id: -1 })
            .skip((page - 1) * 20).limit(21).populate('owner', 'name email');
        const hasNext = listings.length > 20;
        if (hasNext) listings.pop();
        res.json({ success: true, listings, pagination: { page, hasNext } });
    } catch (err) {
        next(err);
    }
};

// PATCH /api/admin/listings/:id/approve
exports.approveListing = async (req, res, next) => {
    try {
        const listing = await Listing.findOneAndUpdate({ _id: req.params.id, deletedAt: null, moderationPending: true }, { isActive: true, moderationPending: false }, { new: true });
        if (!listing) return res.status(404).json({ success: false, message: 'Listing not found' });
        res.status(200).json({ success: true, listing });
    } catch (err) {
        next(err);
    }
};

// PATCH /api/admin/users/:id/suspend
exports.suspendUser = async (req, res, next) => {
    try {
        const user = await User.findByIdAndUpdate(req.params.id, { $set: { isSuspended: true }, $inc: { tokenVersion: 1 } }, { new: true });
        if (user) getIO()?.in('session:' + user._id).disconnectSockets(true);
        if (!user) return res.status(404).json({ success: false, message: 'User not found' });
        res.json({ success: true, user });
    } catch (err) {
        next(err);
    }
};

// PATCH /api/admin/users/:id/activate
exports.activateUser = async (req, res, next) => {
    try {
        const user = await User.findByIdAndUpdate(req.params.id, { isSuspended: false }, { new: true });
        if (!user) return res.status(404).json({ success: false, message: 'User not found' });
        res.json({ success: true, user });
    } catch (err) {
        next(err);
    }
};

// DELETE /api/admin/listings/:id
exports.deleteListing = async (req, res, next) => {
    try {
        const listing = await Listing.findByIdAndUpdate(req.params.id, { isActive: false, deletedAt: new Date(), moderationPending: false });
        if (!listing) return res.status(404).json({ success: false, message: 'Listing not found' });
        res.json({ success: true, message: 'Listing removed' });
    } catch (err) {
        next(err);
    }
};

// GET /api/admin/revenue
exports.getRevenueReport = async (req, res, next) => {
    try {
        const { period = 'monthly' } = req.query;
        let groupFormat;
        if (period === 'weekly') {
            groupFormat = { $isoWeek: '$createdAt' };
        } else if (period === 'daily') {
            groupFormat = { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } };
        } else {
            groupFormat = { $dateToString: { format: '%Y-%m', date: '$createdAt' } };
        }

        const revenueData = await Booking.aggregate([
            { $match: { paymentStatus: 'paid' } },
            {
                $group: {
                    _id: groupFormat,
                    revenue: { $sum: '$pricing.totalAmount' },
                    count: { $sum: 1 },
                }
            },
            { $sort: { _id: 1 } }
        ]);

        res.json({ success: true, revenue: revenueData });
    } catch (err) {
        next(err);
    }
};

// GET /api/admin/bookings
exports.getBookings = async (req, res, next) => {
    try {
        const filter = req.query.reconciliation === 'true' ? { 'paymentDetails.reconciliationRequired': true } : {};
        const bookings = await Booking.find(filter)
            .sort('-createdAt')
            .populate('listing', 'title slug')
            .populate('renter', 'name email')
            .populate('owner', 'name email');
        res.json({ success: true, bookings });
    } catch (err) {
        next(err);
    }
};
