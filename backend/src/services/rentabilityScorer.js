/**
 * Rentability Scorer Service
 *
 * Determines whether a product from SerpAPI (Google Shopping) can
 * sensibly be rented on a P2P marketplace. Returns a score that maps
 * to one of three outcomes:
 *
 *   score < 0        → BLOCKED  (cannot be listed)
 *   score 0 – 19     → PENDING  (admin review required)
 *   score >= 20      → ALLOWED  (auto-approved for listing)
 *
 * Scoring is deterministic and based on category matching, keyword
 * analysis, and price heuristics — no external API calls needed.
 */

// ═════════════════════════════════════════════════════════════════════
// Dictionaries (normalised to lowercase for matching)
// ═════════════════════════════════════════════════════════════════════

const { blockedItem, rentalRejection } = require('./listingEligibility');

const BLOCKED_CATEGORIES = new Set([
    'food', 'grocery', 'beverage', 'snack',
    'pharmacy', 'medicine', 'supplement', 'vitamin',
    'cosmetic', 'makeup', 'skincare', 'perfume', 'deodorant',
    'personal hygiene', 'sanitary', 'diaper', 'wipes', 'tissue',
    'soap', 'shampoo',
    'underwear', 'lingerie', 'sock',
    'stationery', 'pen', 'pencil', 'eraser', 'notebook',
    'digital download', 'ebook', 'software license', 'subscription',
    'pet food',
    'fertilizer', 'seed',
    'firework', 'weapon',
]);

const BLOCKED_KEYWORDS = [
    'pack of', 'combo', 'bundle',
    'disposable', 'single use', 'consumable',
    'trial pack', 'monthly supply',
    'edible', 'perishable', 'expiry',
];

const ALLOWED_CATEGORIES = new Set([
    'electronics', 'camera', 'laptop', 'computer', 'phone', 'tablet',
    'drone', 'projector', 'speaker', 'headphone', 'gaming console', 'tv',
    'vehicle', 'bike', 'bicycle', 'scooter', 'motorcycle', 'car',
    'tool', 'power tool', 'equipment', 'machinery', 'generator',
    'sports', 'camping', 'outdoor', 'tent', 'kayak', 'skateboard', 'surfboard',
    'musical instrument', 'guitar', 'piano', 'drum',
    'furniture', 'appliance', 'refrigerator', 'washing machine', 'microwave', 'ac',
    'event clothing', 'dress', 'suit', 'costume', 'traditional wear',
    'jewelry', 'watch', 'luxury bag', 'luggage',
    'party supply', 'event decoration', 'lighting',
    'baby gear', 'stroller', 'carrier', 'car seat',
]);

const POSITIVE_KEYWORDS = ['professional', 'heavy duty', 'premium', 'industrial', 'durable'];
const NEGATIVE_KEYWORDS = ['used', 'pre-owned', 'intimate', 'worn'];

// ═════════════════════════════════════════════════════════════════════
// Internal helpers
// ═════════════════════════════════════════════════════════════════════

/**
 * Check if *any* entry in a Set appears as a substring of `text`.
 * Returns the first match or null.
 */
function findInSet(text, set) {
    for (const entry of set) {
        if (text.includes(entry)) return entry;
    }
    return null;
}

/**
 * Count occurrences of keywords in text, returning matched list.
 */
function matchKeywords(text, keywords) {
    const matched = [];
    for (const kw of keywords) {
        if (text.includes(kw)) matched.push(kw);
    }
    return matched;
}

// ═════════════════════════════════════════════════════════════════════
// Public API
// ═════════════════════════════════════════════════════════════════════

/**
 * Score a product's rentability.
 *
 * @param {Object} product
 * @param {string} product.title    — product title / name
 * @param {string} [product.category] — product category (from SerpAPI or user)
 * @param {number} [product.price]  — product market price (₹)
 *
 * @returns {{ rentable: boolean, score: number, reason: string, details: Object }}
 */
function scoreRentability(product) {
    if (!product || typeof product.title !== 'string' || !product.title.trim()) {
        return {
            rentable: false,
            score: -100,
            reason: 'Product title is required for rentability assessment.',
            details: { hardBlock: true },
        };
    }

    if (blockedItem({ title: product.title, category: typeof product.category === 'string' ? product.category : '' })) {
        return { rentable: false, score: -100, reason: rentalRejection().message, details: { hardBlock: true } };
    }
    const title = product.title.toLowerCase().trim();
    const category = (product.category || '').toLowerCase().trim();
    const price = Number(product.price) || 0;

    let score = 0;
    const reasons = [];
    const breakdownLog = { category: 0, titleKeywords: 0, allowlist: 0, price: 0, positive: 0, negative: 0 };

    // ── 1. HARD BLOCK: Blocked categories ──
    const blockedCat = findInSet(category, BLOCKED_CATEGORIES) || findInSet(title, BLOCKED_CATEGORIES);
    if (blockedCat) {
        return {
            rentable: false,
            score: -100,
            reason: `Blocked category detected: "${blockedCat}". This type of product cannot be listed for rent.`,
            details: { hardBlock: true, matchedCategory: blockedCat },
        };
    }

    // ── 2. HARD BLOCK: Blocked title keywords ──
    const blockedKw = BLOCKED_KEYWORDS.find(kw => title.includes(kw));
    if (blockedKw) {
        return {
            rentable: false,
            score: -100,
            reason: `Blocked keyword detected: "${blockedKw}". Consumable or disposable products cannot be listed for rent.`,
            details: { hardBlock: true, matchedKeyword: blockedKw },
        };
    }

    // ── 3. ALLOWLIST BONUS (+40) ──
    const allowedCat = findInSet(category, ALLOWED_CATEGORIES) || findInSet(title, ALLOWED_CATEGORIES);
    if (allowedCat) {
        score += 40;
        breakdownLog.allowlist = 40;
        reasons.push(`Allowlisted category: "${allowedCat}" (+40)`);
    }

    // ── 4. PRICE HEURISTICS ──
    if (price > 0) {
        if (price < 200) {
            score -= 30;
            breakdownLog.price = -30;
            reasons.push(`Price ₹${price} is too low to be worth renting (-30)`);
        } else if (price >= 1000 && price <= 5000) {
            score += 20;
            breakdownLog.price = 20;
            reasons.push(`Mid-range price ₹${price} (+20)`);
        } else if (price > 5000) {
            score += 30;
            breakdownLog.price = 30;
            reasons.push(`High-value product ₹${price} (+30)`);
        }
    }

    // ── 5. POSITIVE KEYWORDS (+10 each) ──
    const posMatches = matchKeywords(title, POSITIVE_KEYWORDS);
    for (const kw of posMatches) {
        score += 10;
        breakdownLog.positive += 10;
        reasons.push(`Positive keyword: "${kw}" (+10)`);
    }

    // ── 6. NEGATIVE KEYWORDS (-20 each) ──
    const negMatches = matchKeywords(title, NEGATIVE_KEYWORDS);
    for (const kw of negMatches) {
        score -= 20;
        breakdownLog.negative -= 20;
        reasons.push(`Negative keyword: "${kw}" (-20)`);
    }

    // ── Determine outcome ──
    let rentable;
    let statusLabel;

    if (score >= 20) {
        rentable = true;
        statusLabel = 'approved';
    } else if (score < 0) {
        rentable = false;
        statusLabel = 'blocked';
    } else {
        rentable = false; // needs admin review
        statusLabel = 'pending_review';
    }

    const summaryReason = reasons.length > 0
        ? reasons.join('; ')
        : 'No strong signals detected — defaulting to admin review.';

    return {
        rentable,
        score,
        reason: summaryReason,
        details: {
            hardBlock: false,
            status: statusLabel,
            breakdown: breakdownLog,
            positiveKeywords: posMatches,
            negativeKeywords: negMatches,
            matchedAllowlist: allowedCat || null,
        },
    };
}

// ═════════════════════════════════════════════════════════════════════
// Convenience: "is this product absolutely blocked?"
// ═════════════════════════════════════════════════════════════════════

/**
 * Quick pre-flight check. Returns `true` if the product is hard-blocked
 * and must never enter any listing or import flow.
 */
function isHardBlocked(product) {
    const result = scoreRentability(product);
    return result.score === -100;
}

/**
 * Quick check: does this product need admin review?
 * (score 0–19, not hard-blocked, not auto-approved)
 */
function needsAdminReview(product) {
    const result = scoreRentability(product);
    return result.details?.status === 'pending_review';
}

module.exports = {
    scoreRentability,
    isHardBlocked,
    needsAdminReview,
    // Exposed for testing
    BLOCKED_CATEGORIES,
    BLOCKED_KEYWORDS,
    ALLOWED_CATEGORIES,
    POSITIVE_KEYWORDS,
    NEGATIVE_KEYWORDS,
};
