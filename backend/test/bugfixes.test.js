const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { once } = require('node:events');
const { test } = require('node:test');
const express = require('express');
const jwt = require('jsonwebtoken');

process.env.JWT_SECRET ||= 'test-secret';

const User = require('../src/models/User');
const Listing = require('../src/models/Listing');
const SavedSearch = require('../src/models/SavedSearch');
const Notification = require('../src/models/Notification');
const PushSubscription = require('../src/models/PushSubscription');
const Dispute = require('../src/models/Dispute');
const { generateToken } = require('../src/utils/helpers');
const { createListing, updateListing } = require('../src/controllers/listingController');
const { suspendUser } = require('../src/controllers/adminController');

const userId = '6b0d2ae06e73949e0b38c50a';

test('sessions last longer than a working session (no refresh flow exists)', () => {
    const token = generateToken({ _id: userId, tokenVersion: 0, role: 'user' });
    const { iat, exp } = jwt.decode(token);
    assert.ok(exp - iat >= 24 * 60 * 60, 'token must not expire within a day');
});

test('only credential endpoints are rate limited, not /auth/me', async t => {
    const user = { _id: userId, name: 'A', isEmailVerified: true, isSuspended: false, tokenVersion: 0 };
    t.mock.method(User, 'findById', () => {
        const query = Promise.resolve(user);
        query.select = () => Promise.resolve(user);
        return query;
    });
    t.mock.method(User, 'findOne', () => ({ select: async () => null }));
    const app = express().use(express.json()).use('/api/auth', require('../src/routes/auth'));
    const server = app.listen(0);
    await once(server, 'listening');
    t.after(() => server.close());
    const base = `http://127.0.0.1:${server.address().port}/api/auth`;
    const token = generateToken(user);

    for (let i = 0; i < 40; i++) {
        const res = await fetch(base + '/me', { headers: { authorization: 'Bearer ' + token } });
        assert.equal(res.status, 200, `/me request ${i + 1} should not be throttled`);
    }
    let last;
    for (let i = 0; i < 31; i++) {
        last = await fetch(base + '/login', {
            method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ email: 'a@example.com', password: 'wrong' }),
        });
    }
    assert.equal(last.status, 429, 'login is still brute-force limited');
});

test('new listings do not alert date-specific availability watchers', async t => {
    let filter;
    const sent = [];
    t.mock.method(SavedSearch, 'find', query => {
        filter = query;
        return { select: async () => [
            { user: 'u1', name: 'Delhi cams', filters: { city: 'delhi' } },
            { user: 'u2', name: 'Mumbai', filters: { city: 'Mumbai' } },
        ] };
    });
    t.mock.method(Notification, 'create', async doc => { sent.push(doc); return doc; });
    t.mock.method(Listing, 'create', async data => ({
        ...data, isActive: true, slug: 'cam-1', title: 'Camera', category: 'Cameras', condition: 'Good',
        pricePerDay: 100, location: { city: 'New Delhi', state: 'Delhi' },
    }));

    const res = { status() { return this; }, json() {} };
    await createListing({ body: { title: 'Camera', category: 'Cameras & Photography', pricePerDay: 100, location: { state: 'Delhi' } }, user: { _id: userId } },
        res, error => { throw error; });
    await new Promise(resolve => setTimeout(resolve, 50));

    assert.equal(filter['availability.listing'], null, 'availability alerts are excluded');
    assert.deepEqual(sent.map(row => row.recipient), ['u1'], 'saved city matches as a substring of the listing city');
});

test('listing validation failures reach the shared error handler instead of a raw 500', async t => {
    const error = Object.assign(new Error('bad'), { name: 'ValidationError', errors: {} });
    t.mock.method(Listing, 'create', async () => { throw error; });
    let forwarded;
    await createListing({ body: { title: 'Camera', category: 'Cameras & Photography', location: {} }, user: { _id: userId } },
        { status() { throw new Error('must not respond directly'); } }, err => { forwarded = err; });
    assert.equal(forwarded, error);
});

test('listing eligibility permits low-cost durable items and rejects excluded goods and catch-all listings', () => {
    const { checkListingEligibility } = require('../src/services/listingEligibility');
    assert.equal(checkListingEligibility({ title: 'Used engineering textbook', category: 'Books & Textbooks', pricePerDay: 30 }), null);
    assert.equal(checkListingEligibility({ title: 'Camera with lens and tripod bundle', category: 'Cameras & Photography' }), null);
    assert.equal(checkListingEligibility({ title: 'Software license', category: 'Laptops & Computers' }).code, 'ITEM_NOT_RENTABLE');
    assert.equal(checkListingEligibility({ title: 'Desk fan', category: 'Other' }).code, 'RENTAL_CATEGORY_REQUIRED');
    assert.equal(checkListingEligibility({ title: 'सिगरेट का पैकेट', category: 'Electronics & Gadgets' }).code, 'ITEM_NOT_RENTABLE');
});

test('high product confidence cannot approve ineligible items', () => {
    const { checkListingEligibility, assessProductMatch } = require('../src/services/listingEligibility');
    const match = { isValid: true, rentalEligible: true, confidenceScore: 99, standardizedCategory: 'Kitchen Appliances' };

    for (const title of ['Cadbury Dairy Milk', 'Lay’s Classic Potato Chips', 'Coca-Cola 750 ml', 'Chocolate cake', 'नमकीन का पैकेट']) {
        const item = { title, category: 'Kitchen Appliances' };
        assert.equal(checkListingEligibility(item).code, 'ITEM_NOT_RENTABLE', title);
        assert.equal(assessProductMatch(item, match).code, 'ITEM_NOT_RENTABLE', title);
    }
    for (const title of ['Digital camera', 'Apple MacBook Pro', 'Rice cooker', 'Coffee machine', 'Chocolate fountain']) {
        assert.equal(assessProductMatch({ title }, match), null, title);
    }
    assert.equal(assessProductMatch({ title: 'Unknown brand' }, { ...match, rentalEligible: false }).code, 'ITEM_NOT_RENTABLE');
    assert.equal(assessProductMatch({ title: 'Unknown brand' }, { ...match, rentalEligible: undefined }).code, 'RENTAL_ELIGIBILITY_UNCONFIRMED');
    assert.equal(assessProductMatch({ title: 'Unknown brand' }, { ...match, standardizedCategory: 'Food & Beverages' }).code, 'ITEM_NOT_RENTABLE');
});

test('product search, verification and suggestions reject food before calling providers', async t => {
    const user = { _id: userId, isEmailVerified: true, isSuspended: false, tokenVersion: 0 };
    t.mock.method(User, 'findById', async () => user);
    const app = express().use(express.json())
        .use('/products', require('../src/routes/products'))
        .use('/ai', require('../src/routes/ai'));
    const server = app.listen(0);
    t.after(() => server.close());
    await once(server, 'listening');
    const base = `http://127.0.0.1:${server.address().port}`;
    const headers = { Authorization: `Bearer ${generateToken(user)}`, 'Content-Type': 'application/json' };
    for (const [route, data] of [
        ['/products/search?q=Cadbury%20Chocolate', null],
        ['/products/verify', { title: 'Cadbury Chocolate', category: 'Kitchen Appliances' }],
        ['/ai/suggest', { productTitle: 'Cadbury Chocolate' }],
    ]) {
        const response = await fetch(base + route, { method: data ? 'POST' : 'GET', headers, body: data ? JSON.stringify(data) : undefined });
        assert.equal(response.status, 422, route);
        const result = await response.json();
        assert.equal(result.code, 'ITEM_NOT_RENTABLE', route);
        assert.equal(result.verification?.confidenceScore, undefined);
    }
});

test('AI response with 99% confidence and an ineligible item produces no verification or suggestions', async t => {
    const OpenAI = require('openai');
    const ProductCache = require('../src/models/ProductCache');
    const { verifyProduct } = require('../src/services/grokVerifyService');
    const { suggestListing } = require('../src/services/aiSuggestService');
    const originalKey = process.env.GROQ_API_KEY;
    process.env.GROQ_API_KEY = 'test-key';
    t.after(() => {
        if (originalKey === undefined) delete process.env.GROQ_API_KEY;
        else process.env.GROQ_API_KEY = originalKey;
    });
    t.mock.method(OpenAI.Chat.Completions.prototype, 'create', async () => ({
        choices: [{ message: { content: JSON.stringify({
            isValid: true, confidenceScore: 99, rentalEligible: false,
            standardizedCategory: 'Kitchen Appliances', category: 'Kitchen Appliances',
        }) } }],
    }));
    t.mock.method(ProductCache, 'findOne', () => ({ lean: async () => null }));
    const cacheWrite = t.mock.method(ProductCache, 'findOneAndUpdate', async () => {});

    const verification = await verifyProduct({ title: 'Sample specialty product' });
    assert.equal(verification.eligibilityIssue.code, 'ITEM_NOT_RENTABLE');
    assert.equal(verification.confidenceScore, undefined);
    const suggestion = await suggestListing('Sample specialty product');
    assert.equal(suggestion.code, 'ITEM_NOT_RENTABLE');
    assert.equal(suggestion.result, null);
    assert.equal(cacheWrite.mock.callCount(), 0);
});

test('retired Groq model settings migrate and missing custom models retry with the supported model', async t => {
    const OpenAI = require('openai');
    const { getListingModel, requestListingJson } = require('../src/services/groqListingClient');
    const previous = { GROQ_API_KEY: process.env.GROQ_API_KEY, GROQ_MODEL: process.env.GROQ_MODEL };
    t.after(() => {
        for (const [key, value] of Object.entries(previous)) {
            if (value === undefined) delete process.env[key];
            else process.env[key] = value;
        }
    });
    process.env.GROQ_API_KEY = 'test-key';
    process.env.GROQ_MODEL = 'llama-3.1-8b-instant';
    assert.equal(getListingModel(), 'openai/gpt-oss-20b');
    process.env.GROQ_MODEL = 'unavailable-custom-model';
    const models = [];
    t.mock.method(OpenAI.Chat.Completions.prototype, 'create', async request => {
        models.push(request.model);
        if (request.model === 'unavailable-custom-model') {
            throw Object.assign(new Error('Model not found'), { status: 404, code: 'model_not_found' });
        }
        assert.equal(request.reasoning_effort, 'low');
        assert.equal(request.max_completion_tokens, 1200);
        return { choices: [] };
    });
    await requestListingJson({ messages: [], maxTokens: 1200, timeout: 6000 });
    assert.deepEqual(models, ['unavailable-custom-model', 'openai/gpt-oss-20b']);
});

test('editing rental duration preserves pause and blocked dates and rejects inconsistent ranges', async t => {
    const listing = { owner: userId, title: 'Camera kit', category: 'Cameras & Photography',
        availability: { isAvailable: false, minRentalDays: 2, maxRentalDays: 30, unavailableDates: [new Date()] } };
    t.mock.method(Listing, 'findOne', async () => listing);
    const write = t.mock.method(Listing, 'findOneAndUpdate', async (_query, updates) => {
        assert.deepEqual(updates, { 'availability.maxRentalDays': 20 });
        return listing;
    });
    const res = { status(code) { this.code = code; return this; }, json() {} };
    const req = { user: { _id: userId }, params: { id: userId } };
    await updateListing({ ...req, body: { availability: { maxRentalDays: 20 } } }, res, assert.fail);
    await updateListing({ ...req, body: { availability: { maxRentalDays: 1 } } }, res, assert.fail);
    assert.equal(res.code, 400);
    assert.equal(write.mock.callCount(), 1);
});

test('push subscribe route rejects a subscription without an endpoint', async t => {
    const user = { _id: userId, isEmailVerified: true, isSuspended: false, tokenVersion: 0 };
    t.mock.method(User, 'findById', async () => user);
    const upsert = t.mock.method(PushSubscription, 'findOneAndUpdate', async () => ({}));
    const app = express().use(express.json()).use('/api/push', require('../src/routes/push'));
    const server = app.listen(0);
    await once(server, 'listening');
    t.after(() => server.close());
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/push/subscribe`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + generateToken(user) },
        body: JSON.stringify({ subscription: {} }),
    });
    assert.equal(res.status, 400);
    assert.equal(upsert.mock.callCount(), 0, 'an endpoint-less upsert would match and overwrite any subscription');
});

test('admins cannot suspend their own account', async t => {
    const update = t.mock.method(User, 'findByIdAndUpdate', async () => null);
    let status;
    await suspendUser({ params: { id: userId }, user: { _id: userId } },
        { status(code) { status = code; return this; }, json() {} }, error => { throw error; });
    assert.equal(status, 400);
    assert.equal(update.mock.callCount(), 0);
});

test('dispute reasons offered in the booking card match the Dispute model', () => {
    const source = fs.readFileSync(path.join(__dirname, '../../frontend/src/components/bookings/BookingCard.jsx'), 'utf8');
    const select = source.slice(source.indexOf('Select a reason'), source.indexOf('</select>', source.indexOf('Select a reason')));
    const offered = [...select.matchAll(/<option value="([^"]+)"/g)].map(match => match[1]);
    const allowed = Dispute.schema.path('reason').enumValues;
    assert.ok(offered.length > 0);
    for (const reason of offered) assert.ok(allowed.includes(reason), `${reason} is not an allowed dispute reason`);
});
