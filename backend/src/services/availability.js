const Booking = require('../models/Booking');
const reservedStatuses = require('../utils/reservations');

function durationAllowed(listing, days) {
    const { minRentalDays = 1, maxRentalDays = 30 } = listing.availability || {};
    return days >= minRentalDays && days <= maxRentalDays;
}

async function checkAvailability(listing, startDate, endDate, session) {
    if (!listing.isActive || listing.deletedAt || !listing.availability?.isAvailable) return 'Listing is not available';
    if (!durationAllowed(listing, Math.ceil((endDate - startDate) / 86400000))) return 'Duration is outside the rental limits';
    if (listing.availability.unavailableDates?.some(date => date >= startDate && date < endDate)) {
        return 'The owner has blocked dates in this rental';
    }
    const conflict = await Booking.exists({
        listing: listing._id, status: { $in: reservedStatuses },
        startDate: { $lt: endDate }, endDate: { $gt: startDate },
    }).session(session || null);
    return conflict ? 'Listing is not available for selected dates' : null;
}

module.exports = { checkAvailability, durationAllowed };
