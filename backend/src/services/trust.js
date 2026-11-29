const mongoose = require('mongoose');
const Booking = require('../models/Booking');
const Review = require('../models/Review');
const User = require('../models/User');

async function getTrust(id) {
    const user = await User.findById(id).select('isEmailVerified verification.email verification.phone').lean();
    if (!user) return null;
    const [ratings, rentals] = await Promise.all([
        Review.aggregate([{ $match: { reviewee: id, type: { $in: ['owner', 'renter'] } } },
            { $group: { _id: '$type', count: { $sum: 1 }, average: { $avg: '$rating' } } }]),
        Booking.aggregate([
            { $match: { extensionOf: null, $or: [{ owner: id }, { renter: id }], status: { $in: ['completed', 'cancelled'] } } },
            { $group: {
                _id: { $cond: [{ $eq: ['$owner', id] }, 'owner', 'renter'] },
                completed: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
                cancelled: { $sum: { $cond: [{ $and: [{ $eq: ['$status', 'cancelled'] },
                    { $eq: ['$cancellation.cancelledBy', id] }] }, 1, 0] } },
                returns: { $sum: { $cond: [{ $and: [{ $eq: ['$status', 'completed'] }, { $ne: [{ $ifNull: ['$returnedAt', null] }, null] }] }, 1, 0] } },
                onTime: { $sum: { $cond: [{ $and: [{ $eq: ['$status', 'completed'] },
                    { $ne: [{ $ifNull: ['$returnedAt', null] }, null] }, { $lte: [{ $dateTrunc: { date: '$returnedAt', unit: 'day', timezone: 'Asia/Kolkata' } },
                        { $dateTrunc: { date: '$endDate', unit: 'day', timezone: 'Asia/Kolkata' } }] }] }, 1, 0] } },
            } },
        ]),
    ]);
    const result = { emailVerified: Boolean(user.isEmailVerified || user.verification?.email), phoneVerified: Boolean(user.verification?.phone) };
    for (const side of ['owner', 'renter']) {
        const rating = ratings.find(row => row._id === side);
        const stats = rentals.find(row => row._id === side);
        result[side] = { rating: rating?.average ?? null, reviews: rating?.count || 0,
            completed: stats?.completed || 0, cancelled: stats?.cancelled || 0 };
        if (side === 'renter') Object.assign(result[side], { returns: stats?.returns || 0, onTime: stats?.onTime || 0 });
    }
    return result;
}

async function trustProfile(req, res, next) {
    try {
        if (!mongoose.isObjectIdOrHexString(req.params.id)) return res.sendStatus(404);
        const trust = await getTrust(new mongoose.Types.ObjectId(req.params.id));
        if (!trust) return res.sendStatus(404);
        res.json({ trust });
    } catch (error) { next(error); }
}

module.exports = { trustProfile };
