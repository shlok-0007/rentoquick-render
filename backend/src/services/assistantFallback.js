const weekdays = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const dateToken = String.raw`\d{4}-\d{2}-\d{2}|today|tomorrow|sunday|monday|tuesday|wednesday|thursday|friday|saturday`;
const dateRange = new RegExp('\\b(?:from\\s+)?(' + dateToken + ')\\s*(?:to|until|through|[–—])\\s*(' + dateToken + ')\\b');
const itemSearch = /\b(?:find(?: me)?|show(?: me)?|looking for|search for|can i rent|rent)\s+(?:(?:an?|the|this|some)\s+)?(.+?)(?=\s+(?:for|from|between|under|below|up to|within|on|in|this weekend)\b|[?!.]|$)/;

function dateAfter(token, base, strict = false) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(token)) return token;
    const weekdayIndex = weekdays.indexOf(token);
    if (weekdayIndex < 0 && token !== 'today' && token !== 'tomorrow') return null;
    const date = new Date(base);
    let offset = token === 'tomorrow' ? 1 : 0;
    if (weekdayIndex >= 0) {
        offset = (weekdayIndex - date.getUTCDay() + 7) % 7;
        if (strict && offset === 0) offset = 7;
    }
    date.setUTCDate(date.getUTCDate() + offset);
    return date.toISOString().slice(0, 10);
}

function fallbackPlan({ question, listingId, bookingId }, today) {
    const text = question.toLowerCase();
    if (/\b(?:how much (?:can|could|will) i earn|my (?:earnings|revenue)|earnings (?:this|for the) month)\b/.test(text)) {
        return { action: 'earnings' };
    }
    if (bookingId && /\b(?:booking|summary|payment status|return date)\b/.test(text)) return { action: 'booking' };
    const term = text.match(itemSearch)?.[1]?.trim().slice(0, 80);
    const range = text.match(dateRange);
    const ownedTerm = text.match(/\b(?:charge for|why (?:isn’t|isn't|is) my)\s+(?:my\s+)?([^?!.]+?)(?=\s+not getting|\s+getting|[?!.]|$)/)?.[1]?.trim().slice(0, 80);
    if (/\b(?:not getting|no bookings|getting no)\b/.test(text) && (listingId || ownedTerm)) return { action: 'diagnostics', term: ownedTerm };
    if (/\bcharge for\b/.test(text) && (listingId || ownedTerm)) return { action: 'pricing', term: ownedTerm };
    const policyIndex = [
        /\b(?:list(?:ing)?\b.*\bfree|free to list)\b/,
        /\b(?:deposits?|service fee|how much will i pay)\b/,
        /\b(?:damage[d]?|disputes?|rental goes wrong)\b/,
        /\b(?:where|see|view)\b.*\b(?:owner )?earnings\b/,
        /\bhow do i check\b.*\b(?:available|availability)\b/,
    ].findIndex(pattern => pattern.test(text));
    if (!term && !range && (policyIndex >= 0 || /\bpolic(?:y|ies)\b/.test(text))) return { action: 'policy', policyIndex };
    if (/\b(?:booking status|booking summary|summari[sz]e (?:my |this )?booking)\b/.test(text)) return { action: 'booking' };

    const days = Number(text.match(/\b(\d{1,3})\s*days?\b/)?.[1]);
    const budgetValue = Number(text.match(/(?:under|below|up to|budget(?: of)?)\s*(?:₹|inr\s*|rs\.?\s*)?([\d,]+(?:\.\d{1,2})?)/)?.[1]?.replaceAll(',', ''));
    const availability = /\b(?:available|availability|can i rent)\b/.test(text) || Boolean(range);
    if (listingId || (term && term !== 'item')) {
        let start;
        let end;
        if (range) {
            start = dateAfter(range[1], today);
            // Relative weekdays in a range are the next occurrence after pickup.
            const base = new Date(start);
            const validStart = Number.isFinite(+base);
            end = dateAfter(range[2], weekdays.includes(range[2]) && validStart ? start : today, true);
        }
        return { action: availability ? 'availability' : 'search', term, start, end,
            days: days >= 1 && days <= 366 ? days : undefined,
            budget: Number.isFinite(budgetValue) && budgetValue <= 10000000 ? budgetValue : undefined };
    }
    return { action: 'clarify' };
}

module.exports = { fallbackPlan };
