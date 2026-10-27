const express = require('express');
const router = express.Router();
const { sendMessage, startConversation, getConversations, getMessages } = require('../controllers/messageController');
const { protect } = require('../middleware/auth');

router.use(protect);

router.post('/', sendMessage);
router.post('/conversations', startConversation);
router.get('/conversations', getConversations);
router.get('/:conversationId', getMessages);

module.exports = router;
