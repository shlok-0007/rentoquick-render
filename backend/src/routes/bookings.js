const express = require('express');
const router = express.Router();
const {
    quoteBooking, createBooking, getMyBookings, getReceivedBookings, updateBookingStatus,
    addReview, getListingReviews, getListingBookedDates, watchAvailability,
    checkConditionAccess, addConditionReport, acknowledgeConditionReport, requestExtension, retryInspection
} = require('../controllers/bookingController');
const { protect } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { createBookingSchema } = require('../utils/validation');
const { upload, getPhoto } = require('../services/conditionInspection');

router.use(protect);

router.post('/quote', validate(createBookingSchema), quoteBooking);
router.post('/', validate(createBookingSchema), createBooking);
router.post('/availability-alert', validate(createBookingSchema), watchAvailability);
router.get('/my', getMyBookings);
router.get('/received', getReceivedBookings);
router.get('/listing/:listingId/dates', getListingBookedDates);
router.put('/:id/status', updateBookingStatus);
router.post('/:id/extensions', requestExtension);
router.post('/:id/condition', checkConditionAccess, upload.array('images', 3), addConditionReport);
router.get('/:id/condition/:reportId/photos/:index', getPhoto);
router.get('/:id/condition', checkConditionAccess, (req, res) => res.json({ conditionReports: req.conditionBooking.conditionReports }));
router.post('/:id/condition/:reportId/analyze', checkConditionAccess, retryInspection);
router.post('/:id/condition/:reportId/acknowledge', checkConditionAccess, acknowledgeConditionReport);
router.post('/:id/review', addReview);
router.get('/listing/:listingId', getListingReviews);

module.exports = router;
