/**
 * Chat Guardrails Service
 *
 * Protects the platform from users sharing contact details or moving
 * deals offline before a confirmed booking ensures commission.
 *
 * Features:
 *   1. Message sanitization — redacts phone, email, socials, keywords
 *   2. Conversation risk analysis — multi-signal detection
 *   3. Progressive trust levels based on rental history
 *   4. Quick-reply templates
 */

const Booking = require('../models/Booking');

// ═════════════════════════════════════════════════════════════════════
// Detection patterns (compiled once at module load)
// ═════════════════════════════════════════════════════════════════════

// 10-digit Indian phone numbers (with optional +91 / 0 prefix)
const PHONE_REGEX = /(?:\+91[\s-]?)?(?:0[\s-]?)?[6-9]\d{9}\b/g;

// Email addresses
const EMAIL_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;

// Social handles: @username (3+ chars, not preceded by an email domain)
const SOCIAL_HANDLE_REGEX = /(?<!\S)@[a-zA-Z0-9_]{3,}/g;

// Social media links
const SOCIAL_LINK_REGEX = /(?:https?:\/\/)?(?:www\.)?(?:instagram\.com|facebook\.com|fb\.com|twitter\.com|x\.com|linkedin\.com|t\.me|telegram\.me|wa\.me|chat\.whatsapp\.com)\/[^\s]*/gi;

// Leakage keywords (case-insensitive matching)
const LEAKAGE_KEYWORDS = [
    'whatsapp', 'telegram', 'signal',
    'call me', 'text me', 'dm me',
    'my number', 'pay me directly',
    'gpay', 'phonepe', 'cash',
    'outside the app', 'save commission', 'without platform',
];

// Risk signals for conversation analysis
const RISK_SIGNALS = {
    price_negotiation: [
        'lower price', 'reduce price', 'discount', 'too expensive',
        'negotiate', 'best price', 'final price', 'kya kam hoga',
        'thoda kam', 'kam kar do',
    ],
    contact_sharing: [
        'my number', 'call me', 'whatsapp', 'telegram',
        'dm me', 'text me', 'message me on', 'contact me',
    ],
    offline_payment: [
        'cash', 'gpay', 'phonepe', 'paytm', 'upi',
        'pay me directly', 'bank transfer', 'neft',
        'pay outside', 'direct payment',
    ],
    platform_avoidance: [
        'outside the app', 'without platform', 'save commission',
        'no need for app', 'directly deal', 'offline',
        'skip the app', 'avoid fees', 'commission bach',
    ],
};

// ═════════════════════════════════════════════════════════════════════
// Trust Levels
// ═════════════════════════════════════════════════════════════════════

const TRUST_LEVELS = [
    { name: 'New',    minRentals: 0,  maxRentals: 0,  commission: 0.15, chatPrivilege: 'templates_only_before_book' },
    { name: 'Bronze', minRentals: 1,  maxRentals: 5,  commission: 0.12, chatPrivilege: 'free_text_after_request' },
    { name: 'Silver', minRentals: 6,  maxRentals: 20, commission: 0.10, chatPrivilege: 'free_text_after_first_message' },
    { name: 'Gold',   minRentals: 21, maxRentals: Infinity, commission: 0.08, chatPrivilege: 'full_chat_anytime' },
];

const LEAKAGE_PENALTIES = {
    1: { action: 'warning', commissionOverride: 0.20, durationDays: 30, description: 'Warning + 20% commission for 30 days' },
    2: { action: 'template_only', durationDays: 90, description: 'Template-only chat for 90 days' },
    3: { action: 'permanent_ban', durationDays: Infinity, description: 'Permanent ban from chat' },
};

// ═════════════════════════════════════════════════════════════════════
// Quick-reply templates
// ═════════════════════════════════════════════════════════════════════

const QUICK_REPLY_TEMPLATES = [
    { id: 'available',      text: 'Is this still available?' },
    { id: 'photos',         text: 'Can I see more photos?' },
    { id: 'deposit',        text: 'What\'s the security deposit?' },
    { id: 'delivery',       text: 'Can you deliver to my location?' },
    { id: 'condition',      text: 'What condition is this in?' },
    { id: 'price',          text: 'Is the price negotiable?' },
    { id: 'booking',        text: 'I\'m interested — sending a booking request now.' },
];

// ═════════════════════════════════════════════════════════════════════
// Core functions
// ═════════════════════════════════════════════════════════════════════

/**
 * Check whether sender and receiver have a confirmed/active booking together.
 *
 * @param {string} senderId  — MongoDB ObjectId as string
 * @param {string} receiverId — MongoDB ObjectId as string
 * @returns {Promise<boolean>}
 */
async function hasConfirmedBooking(senderId, receiverId) {
    const booking = await Booking.findOne({
        status: { $in: ['confirmed', 'active'] },
        $or: [
            { renter: senderId, owner: receiverId },
            { renter: receiverId, owner: senderId },
        ],
    }).lean();
    return !!booking;
}

/**
 * Sanitize a chat message by detecting and redacting contact details.
 *
 * @param {string} content   — raw message text
 * @param {Object} options
 * @param {string} options.senderId
 * @param {string} options.receiverId
 * @param {boolean} [options.skipBookingCheck=false] — if true, always sanitize (for testing)
 *
 * @returns {Promise<{
 *   sanitized: string,
 *   wasModified: boolean,
 *   patterns: Array<{ type: string, match: string, position: number }>,
 *   warning: string | null,
 * }>}
 */
async function sanitizeMessage(content, { senderId, receiverId, skipBookingCheck = false } = {}) {
    if (!content || typeof content !== 'string') {
        return { sanitized: '', wasModified: false, patterns: [], warning: null };
    }

    // If users have a confirmed booking, allow everything
    if (!skipBookingCheck && senderId && receiverId) {
        const confirmed = await hasConfirmedBooking(senderId, receiverId);
        if (confirmed) {
            return { sanitized: content, wasModified: false, patterns: [], warning: null };
        }
    }

    let sanitized = content;
    const patterns = [];

    // ── Phone numbers ──
    const phoneMatches = content.matchAll(PHONE_REGEX);
    for (const m of phoneMatches) {
        patterns.push({ type: 'phone_number', match: m[0], position: m.index });
    }
    sanitized = sanitized.replace(PHONE_REGEX, '[hidden]');

    // ── Email addresses ──
    const emailMatches = content.matchAll(EMAIL_REGEX);
    for (const m of emailMatches) {
        patterns.push({ type: 'email', match: m[0], position: m.index });
    }
    sanitized = sanitized.replace(EMAIL_REGEX, '[hidden]');

    // ── Social links (before handles to avoid double-matching) ──
    const linkMatches = content.matchAll(SOCIAL_LINK_REGEX);
    for (const m of linkMatches) {
        patterns.push({ type: 'social_link', match: m[0], position: m.index });
    }
    sanitized = sanitized.replace(SOCIAL_LINK_REGEX, '[hidden]');

    // ── Social handles ──
    const handleMatches = content.matchAll(SOCIAL_HANDLE_REGEX);
    for (const m of handleMatches) {
        patterns.push({ type: 'social_handle', match: m[0], position: m.index });
    }
    sanitized = sanitized.replace(SOCIAL_HANDLE_REGEX, '[hidden]');

    // ── Leakage keywords ──
    const lowerContent = sanitized.toLowerCase();
    for (const kw of LEAKAGE_KEYWORDS) {
        const idx = lowerContent.indexOf(kw);
        if (idx !== -1) {
            patterns.push({ type: 'keyword_leakage', match: kw, position: idx });
            // Replace keyword with [hidden], case-insensitive
            sanitized = sanitized.replace(new RegExp(escapeRegex(kw), 'gi'), '[hidden]');
        }
    }

    const wasModified = patterns.length > 0;
    const warning = wasModified
        ? 'Contact details are hidden until booking is confirmed for your safety.'
        : null;

    return { sanitized, wasModified, patterns, warning };
}

/**
 * Analyze the last N messages in a conversation for risk signals.
 *
 * @param {Array<{ content: string, sender: string }>} messages — last 20 messages
 * @returns {{ signals: Array<{ type: string, snippet: string }>, riskLevel: string, flagged: boolean }}
 */
function analyzeConversationRisk(messages) {
    if (!Array.isArray(messages) || messages.length === 0) {
        return { signals: [], riskLevel: 'low', flagged: false };
    }

    const combined = messages.map(m => (m.content || '').toLowerCase()).join(' ');
    const detectedSignals = [];

    for (const [signalType, keywords] of Object.entries(RISK_SIGNALS)) {
        for (const kw of keywords) {
            if (combined.includes(kw)) {
                // Find the message that contains this keyword for the snippet
                const sourceMsg = messages.find(m => (m.content || '').toLowerCase().includes(kw));
                detectedSignals.push({
                    type: signalType,
                    snippet: sourceMsg ? sourceMsg.content.substring(0, 100) : kw,
                });
                break; // One match per signal type is enough
            }
        }
    }

    const uniqueTypes = new Set(detectedSignals.map(s => s.type));
    const flagged = uniqueTypes.size >= 2;

    let riskLevel = 'low';
    if (uniqueTypes.size >= 3) riskLevel = 'high';
    else if (uniqueTypes.size >= 2) riskLevel = 'medium';

    return { signals: detectedSignals, riskLevel, flagged };
}

/**
 * Determine a user's trust level based on their completed rental count.
 *
 * @param {number} completedRentals — number of completed rentals
 * @param {Object} [penalties]       — optional penalty overrides
 * @param {number} [penalties.leakageCount]  — number of leakage violations
 * @param {Date}   [penalties.penaltyUntil]  — penalty expiration date
 * @returns {{ level: Object, effectiveCommission: number, chatRestricted: boolean }}
 */
function getUserTrustLevel(completedRentals, penalties = {}) {
    const count = Number(completedRentals) || 0;
    const level = TRUST_LEVELS.find(l => count >= l.minRentals && count <= l.maxRentals)
        || TRUST_LEVELS[0];

    let effectiveCommission = level.commission;
    let chatRestricted = false;

    const { leakageCount = 0, penaltyUntil } = penalties;
    const penaltyActive = penaltyUntil && new Date(penaltyUntil) > new Date();

    if (leakageCount >= 3) {
        chatRestricted = true; // Permanent ban
    } else if (leakageCount >= 2 && penaltyActive) {
        chatRestricted = true; // Template-only
    } else if (leakageCount >= 1 && penaltyActive) {
        effectiveCommission = Math.max(effectiveCommission, 0.20); // 20% penalty rate
    }

    return {
        level: { name: level.name, chatPrivilege: level.chatPrivilege },
        effectiveCommission,
        chatRestricted,
    };
}

/**
 * Get the penalty definition for a given leakage count.
 */
function getLeakagePenalty(leakageCount) {
    const count = Math.min(leakageCount, 3);
    return LEAKAGE_PENALTIES[count] || null;
}

// ═════════════════════════════════════════════════════════════════════
// Helpers
// ═════════════════════════════════════════════════════════════════════

function escapeRegex(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

module.exports = {
    sanitizeMessage,
    hasConfirmedBooking,
    analyzeConversationRisk,
    getUserTrustLevel,
    getLeakagePenalty,
    QUICK_REPLY_TEMPLATES,
    TRUST_LEVELS,
    LEAKAGE_PENALTIES,
    // Exposed for testing
    PHONE_REGEX,
    EMAIL_REGEX,
    SOCIAL_HANDLE_REGEX,
    SOCIAL_LINK_REGEX,
    LEAKAGE_KEYWORDS,
    RISK_SIGNALS,
};
