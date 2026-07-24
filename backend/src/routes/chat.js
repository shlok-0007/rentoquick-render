/**
 * Chat Guardrails Routes
 *
 * GET   /api/chat/templates                  — Quick-reply templates (public)
 * GET   /api/chat/trust-level                — Current user's trust level
 * POST  /api/chat/analyze/:conversationId    — Risk-analyze a conversation
 * GET   /api/chat/flagged-messages           — Admin: list flagged messages
 * GET   /api/chat/flagged-conversations      — Admin: list flagged conversations
 * PATCH /api/chat/flagged-messages/:id       — Admin: review flagged message
 * PATCH /api/chat/flagged-conversations/:id  — Admin: review flagged conversation
 */

const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../middleware/auth');
const {
    getQuickReplyTemplates,
    getUserTrustInfo,
    analyzeConversation,
    getFlaggedMessages,
    getFlaggedConversations,
    reviewFlaggedMessage,
    reviewFlaggedConversation,
} = require('../controllers/chatGuardrailsController');

// ── Public routes ──
router.get('/templates', getQuickReplyTemplates);

// ── Authenticated user routes ──
router.get('/trust-level', protect, getUserTrustInfo);
router.post('/analyze/:conversationId', protect, analyzeConversation);

// ── Admin-only routes ──
router.get('/flagged-messages', protect, authorize('admin'), getFlaggedMessages);
router.get('/flagged-conversations', protect, authorize('admin'), getFlaggedConversations);
router.patch('/flagged-messages/:id', protect, authorize('admin'), reviewFlaggedMessage);
router.patch('/flagged-conversations/:id', protect, authorize('admin'), reviewFlaggedConversation);

module.exports = router;
