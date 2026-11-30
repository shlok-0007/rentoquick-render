const Booking = require('../models/Booking');
const Listing = require('../models/Listing');
const { summarize, earnedAmounts } = require('../services/earnings');
const { fromPaise, settings } = require('../services/commission');
const Dispute = require('../models/Dispute');
const { ANALYTICS_WINDOW_MONTHS } = require('../config/constants');

exports.exportOwnerStatement = async (req, res, next) => {
    try {
        const { month } = req.query;
        if (typeof month !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
            return res.status(400).json({ success: false, message: 'Choose a statement month' });
        }
        const start = new Date(month + '-01T00:00:00.000Z');
        const end = new Date(start);
        end.setUTCMonth(end.getUTCMonth() + 1);
        const dateRange = { $gte: start, $lt: end };
        const rows = Booking.aggregate([
            { $match: {
                owner: req.user._id,
                paymentStatus: { $in: ['paid', 'refunded', 'partially_refunded'] },
                $or: [
                    { 'paymentDetails.verifiedAt': dateRange },
                    { 'paymentDetails.verifiedAt': null, createdAt: dateRange },
                ],
            } },
            { $sort: { createdAt: 1, _id: 1 } },
            { $lookup: {
                from: Dispute.collection.name,
                localField: '_id',
                foreignField: 'booking',
                pipeline: [
                    { $match: { status: 'resolved' } },
                    { $group: { _id: null, refund: { $sum: '$resolution.refundAmount' } } },
                ],
                as: 'adjustments',
            } },
            { $lookup: { from: Booking.collection.name, localField: 'extensionOf', foreignField: '_id', as: 'parents' } },
        ]).cursor();
        const lines = ['Booking ID,Recorded payment date (UTC),Rental subtotal (INR),Deposit (INR),Platform fee (INR),Discount (INR),Original total (INR),Dispute refund decision (INR),Payment status,Owner commission charged (INR),Renter fee charged (INR),Earned owner net (INR),Recognized gross fees (INR),Recognized legacy fees (INR),Confirmed refunds (INR)'];
        for await (const row of rows) {
            const { subtotal, securityDeposit, platformFee, totalAmount } = row.pricing || {};
            const earned = earnedAmounts(row, row.extensionOf ? row.parents[0] || null : row);
            lines.push([
                row._id, (row.paymentDetails?.verifiedAt || row.createdAt).toISOString(),
                subtotal || 0, securityDeposit || 0, platformFee || 0, row.discount || 0, totalAmount || 0,
                row.adjustments[0]?.refund || 0, row.paymentStatus,
                row.pricing?.ownerCommission ?? '', row.pricing?.renterServiceFee ?? '',
                earned?.ownerNetEarnings == null ? '' : fromPaise(earned.ownerNetEarnings),
                earned?.platformGrossRevenue == null ? '' : fromPaise(earned.platformGrossRevenue),
                earned?.legacyFee == null ? '' : fromPaise(earned.legacyFee),
                fromPaise((row.refunds || []).reduce((sum, refund) => sum + refund.amountPaise, 0)),
            ].join(','));
        }
        res.attachment('rentoquick-statement-' + month + '.csv').send(lines.join('\r\n') + '\r\n');
    } catch (err) { next(err); }
};

// GET /api/analytics/owner
exports.getOwnerAnalytics = async (req, res, next) => {
    try {
        const ownerId = req.user._id;
        const windowStart = new Date();
        windowStart.setUTCDate(1);
        windowStart.setUTCHours(0, 0, 0, 0);
        windowStart.setUTCMonth(windowStart.getUTCMonth() - (ANALYTICS_WINDOW_MONTHS - 1));

        // 4.2 — Run all independent queries in parallel
        const [
            finance, activeRentals, totalListings,
            topListings, bookingTrends,
            totalReceived, acceptedBookings
        ] = await Promise.all([
            summarize({ owner: ownerId }),
            Booking.countDocuments({ owner: ownerId, status: 'active' }),
            Listing.countDocuments({ owner: ownerId, deletedAt: null }),
            Listing.find({ owner: ownerId, isActive: true }).sort('-views').limit(5)
                .select('title slug images views totalRentals pricePerDay'),
            Booking.aggregate([
                { $match: { owner: ownerId, createdAt: { $gte: windowStart } } },
                { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$createdAt' } }, total: { $sum: 1 } } },
                { $sort: { _id: 1 } }
            ]),
            Booking.countDocuments({ owner: ownerId }),
            Booking.countDocuments({ owner: ownerId, status: { $in: ['confirmed', 'approved', 'active', 'completed'] } })
        ]);

        const stats = {
            totalEarnings: finance.earned.ownerNetEarnings, finance, commissionSettings: settings,
            activeRentals, totalListings, totalReceived, acceptedBookings,
            acceptanceRate: totalReceived > 0 ? Math.round((acceptedBookings / totalReceived) * 100) : 0
        };

        res.json({ success: true, stats, monthlyRevenue: finance.months.filter(row => row._id >= windowStart.toISOString().slice(0, 7)), topListings, bookingTrends });
    } catch (err) { next(err); }
};
