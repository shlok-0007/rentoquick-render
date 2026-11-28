const express = require('express');
const router = express.Router();
const analyticsController = require('../controllers/analyticsController');
const { protect } = require('../middleware/auth');

router.get('/owner', protect, analyticsController.getOwnerAnalytics);
router.get('/owner/statement', protect, analyticsController.exportOwnerStatement);


// 6.9 — Standardized route protection (all routes require auth)
router.use(protect);

module.exports = router;
