const express = require('express');
const router = express.Router();
const { subscribePush, unsubscribePush } = require('../controllers/pushController');
const { protect } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { subscribePushSchema, unsubscribePushSchema } = require('../utils/validation');

// All routes require auth. Validation guarantees a concrete endpoint so the
// upsert filter can never collapse to {} and overwrite another subscription.
router.use(protect);

router.post('/subscribe', validate(subscribePushSchema), subscribePush);
router.delete('/unsubscribe', validate(unsubscribePushSchema), unsubscribePush);

module.exports = router;
