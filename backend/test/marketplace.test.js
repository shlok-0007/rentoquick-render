const assert = require('node:assert/strict');
const { once } = require('node:events');
const { createServer } = require('node:http');
const { randomUUID } = require('node:crypto');
const { test } = require('node:test');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const User = require('../src/models/User');
const Listing = require('../src/models/Listing');
const Booking = require('../src/models/Booking');
const Coupon = require('../src/models/Coupon');
const { createBooking } = require('../src/controllers/bookingController');
const { getListings, recordView } = require('../src/controllers/listingController');
const { initSocket } = require('../src/utils/notifications');
const { couponDiscount } = require('../src/utils/couponPricing');
const { createBookingSchema, registerSchema } = require('../src/utils/validation');
const { sendVerificationEmail, sendPasswordResetEmail } = require('../src/utils/emailService');
const { createOrder } = require('../src/controllers/razorpayController');
const Razorpay = require('razorpay');
const { authenticate } = require('../src/middleware/auth');
const { generateToken } = require('../src/utils/helpers');

test('listing search rejects non-scalar filters before querying MongoDB', async () => {
    const req = { query: { category: ['Cameras'] } };
    const res = { status(code) { assert.equal(code, 400); return this; }, json(body) { assert.equal(body.success, false); } };
    await getListings(req, res, error => { throw error; });
});

test('view counting filters for public listings and deduplicates only within the recent window', async t => {
    const events = [];
    let views = 7;
    const queryResult = value => ({ select: () => ({ lean: async () => value }) });
    t.mock.method(Listing, 'findOneAndUpdate', (filter, update) => {
        assert.equal(filter.isActive, true);
        assert.equal(filter.deletedAt, null);
        const match = filter.viewedBy.$not.$elemMatch;
        if (events.some(view => view.id === match.id && view.kind === match.kind && view.at > match.at.$gt)) return queryResult(null);
        events.push(update.$push.viewedBy.$each[0]);
        views += update.$inc.views;
        return queryResult({ views });
    });
    t.mock.method(Listing, 'findOne', () => queryResult({ views }));
    const req = { params: { id: 'test-listing' }, user: { _id: new mongoose.Types.ObjectId() } };
    const results = [];
    const res = { json(body) { results.push(body); } };
    await recordView(req, res, error => { throw error; });
    await recordView(req, res, error => { throw error; });
    events[0].at = new Date(Date.now() - 25 * 3600 * 1000);
    await recordView(req, res, error => { throw error; });
    assert.deepEqual(results.map(({ counted, views }) => [counted, views]), [[true, 8], [false, 8], [true, 9]]);
});

test('coupons cannot discount more than the rental subtotal', () => {
    assert.equal(couponDiscount({ discountType: 'flat', discountValue: 70 }, 50), 50);
    assert.equal(couponDiscount({ discountType: 'percentage', discountValue: 50, maxDiscountAmount: 20 }, 100), 20);
});

test('registration and booking schemas preserve parsed fields', () => {
    const registration = registerSchema.parse({ name: 'Test user', password: 'password', email: 'TEST@example.com', referralCode: ' EXAMPLE ' });
    assert.equal(registration.email, 'test@example.com');
    assert.equal(registration.referralCode, 'EXAMPLE');
    const dates = { listingId: String(new mongoose.Types.ObjectId()), startDate: '2035-01-02', endDate: '2035-01-03' };
    assert.ok(createBookingSchema.parse(dates).startDate instanceof Date);
    assert.equal(createBookingSchema.safeParse({ ...dates, endDate: dates.startDate }).success, false);
});

test('reset email uses the Render service URL when a frontend URL is absent', async t => {
    const keys = ['CLIENT_URL', 'FRONTEND_URL', 'RESEND_API_KEY', 'EMAIL_FROM', 'RENDER_EXTERNAL_URL'];
    const original = Object.fromEntries(keys.map(key => [key, process.env[key]]));
    t.after(() => {
        for (const key of keys) {
            if (original[key] === undefined) delete process.env[key];
            else process.env[key] = original[key];
        }
    });
    delete process.env.CLIENT_URL;
    delete process.env.FRONTEND_URL;
    process.env.RESEND_API_KEY = 'test-key';
    process.env.EMAIL_FROM = 'test@example.com';
    process.env.RENDER_EXTERNAL_URL = 'https://rentoquick.example.com';
    const send = t.mock.method(globalThis, 'fetch', async (_url, options) => {
        assert.match(JSON.parse(options.body).html, /https:\/\/rentoquick\.example\.com\/reset-password\/test-token/);
        return new Response('{"id":"test"}');
    });
    assert.equal((await sendPasswordResetEmail('user@example.com', 'test-token')).ok, true);
    assert.equal(send.mock.callCount(), 1);
});

test('Razorpay retry recovers a previously created order by receipt', async t => {
    const keys = ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET'];
    const previous = keys.map(key => process.env[key]);
    keys.forEach(key => { process.env[key] = 'test'; });
    t.after(() => keys.forEach((key, i) => {
        if (previous[i] === undefined) delete process.env[key];
        else process.env[key] = previous[i];
    }));
    const booking = {
        _id: '1234', renter: 'renter', status: 'pending', paymentStatus: 'unpaid',
        pricing: { totalAmount: 100 }, paymentDetails: {},
    };
    const saved = { id: 'order_existing', receipt: 'rcpt_1234', amount: 10000, currency: 'INR', status: 'created' };
    let lookups = 0;
    let creations = 0;
    t.mock.method(Razorpay.prototype, 'addResources', function () {
        this.orders = {
            all: async () => ({ items: lookups++ === 0 ? [] : [saved] }),
            create: async () => { creations++; throw new Error('Request timed out after creation'); },
            fetch: async () => saved,
        };
    });
    t.mock.method(Booking, 'findById', async () => booking);
    t.mock.method(Booking, 'findOneAndUpdate', async () => booking);
    const req = { user: { _id: 'renter' }, body: { bookingId: booking._id } };
    const res = { status(code) { assert.equal(code, 200); return this; }, json(body) { assert.equal(body.order.id, saved.id); } };
    await createOrder(req, res, error => { throw error; });
    await createOrder(req, res, error => { throw error; });
    assert.equal(creations, 1);
    assert.equal(booking.paymentDetails.orderId, saved.id);
});

test('sockets join only the authenticated user room', async t => {
    const { io: connect } = require('../../frontend/node_modules/socket.io-client');
    const server = createServer();
    const io = initSocket(server);
    const [firstId, secondId] = [new mongoose.Types.ObjectId(), new mongoose.Types.ObjectId()];
    t.mock.method(User, 'findById', async id => ({ _id: id, tokenVersion: 0, isEmailVerified: true }));
    const previousSecret = process.env.JWT_SECRET;
    process.env.JWT_SECRET = 'local-regression-test-secret';
    t.after(async () => {
        if (previousSecret === undefined) delete process.env.JWT_SECRET;
        else process.env.JWT_SECRET = previousSecret;
        await io.close();
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const url = 'http://127.0.0.1:' + server.address().port;
    const anonymous = connect(url, { autoConnect: false, reconnection: false });
    const rejected = once(anonymous, 'connect_error');
    anonymous.connect();
    assert.match((await rejected)[0].message, /Authentication required/);
    anonymous.disconnect();
    const first = connect(url, {
        autoConnect: false, reconnection: false,
        auth: { token: jwt.sign({ id: String(firstId), v: 0 }, process.env.JWT_SECRET) },
    });
    t.after(() => first.disconnect());
    const connected = once(first, 'connect');
    first.connect();
    await connected;
    const joined = once(first, 'user_online');
    first.emit('join', String(secondId));
    assert.equal((await joined)[0].userId, String(firstId));
    assert.equal(io.sockets.adapter.rooms.has(String(secondId)), false);
    first.disconnect();
});

test('Gmail sends the verification message over HTTPS from the authorized mailbox', async t => {
    const settings = {
        GMAIL_SENDER: 'sender@example.com',
        GMAIL_OAUTH_CLIENT_ID: 'test-client',
        GMAIL_OAUTH_CLIENT_SECRET: 'test-secret',
        GMAIL_REFRESH_TOKEN: 'test-refresh',
    };
    for (const [key, value] of Object.entries(settings)) {
        const previous = process.env[key];
        process.env[key] = value;
        t.after(() => { if (previous === undefined) delete process.env[key]; else process.env[key] = previous; });
    }
    const fetch = t.mock.method(globalThis, 'fetch', async (url, options) => {
        if (url === 'https://oauth2.googleapis.com/token') {
            assert.equal(options.body.get('grant_type'), 'refresh_token');
            return new Response('{"access_token":"test-access"}');
        }
        assert.equal(url, 'https://gmail.googleapis.com/gmail/v1/users/sender%40example.com/messages/send');
        assert.equal(options.headers.Authorization, 'Bearer test-access');
        const message = Buffer.from(JSON.parse(options.body).raw, 'base64url').toString();
        assert.match(message, /^From: RentoQuick <sender@example\.com>/m);
        assert.match(message, /^To: recipient@example\.com/m);
        assert.match(message, /493756/);
        return new Response('{"id":"sent"}');
    });
    assert.equal((await sendVerificationEmail('recipient@example.com', '493756')).ok, true);
    assert.equal(fetch.mock.callCount(), 2);
});

test('sessions require a current version and an active verified account', async t => {
    const previous = process.env.JWT_SECRET;
    process.env.JWT_SECRET = 'local-regression-test-secret';
    t.after(() => { if (previous === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = previous; });
    const user = { _id: new mongoose.Types.ObjectId(), isEmailVerified: false, tokenVersion: 0 };
    t.mock.method(User, 'findById', async () => user);
    const oldToken = generateToken(user);
    assert.equal(await authenticate(oldToken), null);
    user.isEmailVerified = true;
    assert.equal(await authenticate(oldToken), user);
    user.tokenVersion++;
    assert.equal(await authenticate(oldToken), null);
    const freshToken = generateToken(user);
    assert.equal(await authenticate(freshToken), user);
    user.isSuspended = true;
    assert.equal(await authenticate(freshToken), null);
});

test('user serialization excludes stored authentication credentials', () => {
    const user = new User({
        name: 'Test user', email: 'test+alias@example.technology', password: 'password',
        emailVerificationOTP: '123456', passwordResetToken: 'reset',
        verification: { identityDoc: 'private' },
    });
    assert.equal(user.validateSync(), undefined);
    const account = user.toJSON();
    for (const field of ['password', 'emailVerificationOTP', 'passwordResetToken', 'tokenVersion']) {
        assert.equal(Object.hasOwn(account, field), false);
    }
    assert.equal(Object.hasOwn(account.verification, 'identityDoc'), false);
});

const { priceDays, applyDiscounts, quoteKey, settings } = require('../src/services/commission');
const { earnedAmounts, summarize } = require('../src/services/earnings');

test('commission snapshots price the rental subtotal and exclude deposits and discounts', () => {
    const rates = { ownerCommissionRate: 0.05, renterServiceFeeRate: 0.03 };
    const listing = { pricePerDay: 1000, pricePerWeek: 3500, securityDeposit: 500 };
    const cases = [
        [listing, 1, false, [1000, 50, 30, 950, 80, 1530]],
        [{ ...listing, pricePerDay: 113 }, 1, false, [113, 5.65, 3.39, 107.35, 9.04, 616.39]],
        [listing, 7, true, [3500, 175, 105, 3325, 280, 3605]],
    ];
    for (const [source, days, extension, expected] of cases) {
        const p = priceDays(source, days, { extension, rates });
        assert.deepEqual([p.rentalSubtotal, p.ownerCommission, p.renterServiceFee,
            p.ownerNetEarnings, p.platformGrossRevenue, p.totalAmount], expected);
    }
    const quote = applyDiscounts(priceDays(listing, 1, { rates }), 20, 50);
    const booking = new Booking({ pricing: quote });
    assert.equal(booking.pricing.totalAmount, 1460);
    assert.equal(booking.pricing.platformGrossRevenue, 80);
    assert.equal(quoteKey(booking.pricing), quoteKey(quote));
});

test('revenue requires verified completion and retains fees on a deposit-only refund', () => {
    const pricing = priceDays({ pricePerDay: 1000, securityDeposit: 500 }, 1, {
        rates: { ownerCommissionRate: 0.05, renterServiceFeeRate: 0.03 },
    });
    const booking = { status: 'completed', paymentStatus: 'paid', pricing, paymentDetails: { verifiedAt: new Date() } };
    const earned = earnedAmounts(booking);
    assert.equal(earned.platformGrossRevenue, 8000);
    assert.equal(earned.ownerNetEarnings, 95000);
    for (const change of [{ status: 'cancelled' }, { paymentStatus: 'refunded' }, { status: 'disputed' },
        { paymentStatus: 'partially_refunded', refunds: [{ amountPaise: 100 }] }]) {
        assert.equal(earnedAmounts({ ...booking, ...change }), null);
    }
    assert.deepEqual(earnedAmounts({ ...booking, paymentStatus: 'partially_refunded',
        refunds: [{ amountPaise: 50000, depositPaise: 50000, rentalPaise: 0, renterFeePaise: 0 }] }), earned);
    const child = { ...booking, extensionOf: 'parent', status: 'extension_paid' };
    assert.equal(earnedAmounts(child, { ...booking, status: 'active' }), null);
    assert.deepEqual(earnedAmounts(child, booking), earned);
});

test('rental assistant answers from marketplace data when Gemini is unavailable', async t => {
    const express = require('express');
    const router = require('../src/services/assistant');
    const originalKey = process.env.GEMINI_API_KEY;
    const originalSecret = process.env.JWT_SECRET;
    process.env.JWT_SECRET = 'assistant-regression-secret';
    t.after(() => {
        if (originalKey === undefined) delete process.env.GEMINI_API_KEY;
        else process.env.GEMINI_API_KEY = originalKey;
        if (originalSecret === undefined) delete process.env.JWT_SECRET;
        else process.env.JWT_SECRET = originalSecret;
    });

    const userId = new mongoose.Types.ObjectId();
    const owner = new mongoose.Types.ObjectId();
    t.mock.method(User, 'findById', async () => ({ _id: userId, isEmailVerified: true, tokenVersion: 0 }));
    t.mock.method(Listing, 'find', query => {
        assert.deepEqual(query.owner, { $ne: userId });
        assert.equal(query.isActive, true);
        assert.ok(query.$and[0].$or[0].title.test('Demo Laptop'));
        return { select: () => ({ sort: () => ({ limit: () => ({ lean: async () => [{
            owner, title: 'Demo Laptop', slug: 'demo-laptop',
            pricePerDay: 500, securityDeposit: 1000, availability: { isAvailable: true },
        }] }) }) }) };
    });
    const liveFetch = global.fetch;
    let providerCalls = 0;
    t.mock.method(global, 'fetch', (url, options) => {
        if (new URL(url).hostname === 'generativelanguage.googleapis.com') {
            providerCalls++;
            return Promise.resolve(new Response(null, { status: 503 }));
        }
        return liveFetch(url, options);
    });
    const app = express().use(express.json()).use('/assistant', router);
    const server = createServer(app).listen(0, '127.0.0.1');
    t.after(() => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); });
    await once(server, 'listening');
    const token = jwt.sign({ id: String(userId), v: 0 }, process.env.JWT_SECRET);
    const ask = async question => {
        const response = await global.fetch('http://127.0.0.1:' + server.address().port + '/assistant', {
            method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
            body: JSON.stringify({ question }),
        });
        assert.equal(response.status, 200);
        return response.json();
    };

    delete process.env.GEMINI_API_KEY;
    assert.match((await ask('How do security deposits work?')).answer, /refundable security deposit/i);
    assert.equal(providerCalls, 0);

    process.env.GEMINI_API_KEY = 'fixture-key';
    const result = await ask('Find me a laptop for 5 days under ₹3,000.');
    assert.equal(providerCalls, 1);
    assert.equal(result.listings[0].link, '/listings/demo-laptop');
    assert.equal(result.listings[0].days, 5);
    assert.equal(result.listings[0].rentalCharge, 2575);
    assert.equal(result.listings[0].payable, 3575);
    assert.equal(result.listings[0].availability, 'Dates needed to check availability');
});

const testMongoUri = process.env.TEST_MONGO_URI;
test('competing reservations, retries and back-to-back rentals', { skip: !testMongoUri }, async t => {
    await mongoose.connect(testMongoUri, { dbName: 'rentoquick_test_' + randomUUID().replaceAll('-', '') });
    t.after(async () => {
        await mongoose.connection.dropDatabase();
        await mongoose.disconnect();
    });
    await Promise.all([User.init(), Listing.init(), Booking.init(), Coupon.init()]);
    const [owner, one, two] = Array.from({ length: 3 }, () => new mongoose.Types.ObjectId());
    const listing = await Listing.create({
        owner, title: 'Test camera rental', description: 'A camera for a booking regression check',
        category: 'Cameras & Photography', pricePerDay: 100, location: { city: 'Pune', state: 'Maharashtra' },
    });
    async function reserve(renter, startDate, endDate, requestId, couponCode) {
        const req = {
            user: { _id: renter, name: 'Renter' },
            body: createBookingSchema.parse({ listingId: String(listing._id), startDate, endDate, requestId, couponCode }),
        };
        const result = {};
        const res = { status(code) { result.status = code; return this; }, json(body) { result.body = body; } };
        await createBooking(req, res, error => { throw error; });
        return result;
    }
    const requestIds = [randomUUID(), randomUUID()];
    const results = await Promise.all([one, two].map((renter, i) =>
        reserve(renter, '2035-01-02', '2035-01-04', requestIds[i])));
    assert.deepEqual(results.map(result => result.status).sort(), [201, 409]);
    const winner = results.findIndex(result => result.status === 201);
    const originalRate = settings.renterServiceFeeRate;
    let replay;
    try {
        settings.renterServiceFeeRate = originalRate === 0.07 ? 0.08 : 0.07;
        replay = await reserve([one, two][winner], '2035-01-02', '2035-01-04', requestIds[winner]);
        assert.equal(replay.body.booking.pricing.renterServiceFeeRate, originalRate);
        assert.equal(replay.body.booking.pricing.totalAmount, results[winner].body.booking.pricing.totalAmount);
    } finally { settings.renterServiceFeeRate = originalRate; }
    assert.equal(replay.status, 200);
    assert.equal(String(replay.body.booking._id), String(results[winner].body.booking._id));
    assert.equal((await reserve(two, '2035-01-04', '2035-01-05', randomUUID())).status, 201);
    const user = await User.create({ name: 'Credit renter', email: 'credits@example.com', password: 'test-password', referralCredits: 50 });
    const coupon = await Coupon.create({
        code: 'TEST', createdBy: owner, discountType: 'flat', discountValue: 20,
        validFrom: new Date(0), validUntil: new Date('2036-01-01'), isActive: true,
    });
    const original = Booking.create;
    Booking.create = async () => { throw new Error('Simulated booking write failure'); };
    try {
        await assert.rejects(reserve(user._id, '2035-01-05', '2035-01-06', randomUUID(), coupon.code), /Simulated booking write failure/);
    } finally {
        Booking.create = original;
    }
    assert.equal((await Coupon.findById(coupon._id)).usedCount, 0);
    assert.equal((await User.findById(user._id)).referralCredits, 50);
    await Booking.updateOne({ _id: replay.body.booking._id }, { $set: {
        status: 'completed', paymentStatus: 'paid', 'paymentDetails.verifiedAt': new Date(),
    } });
    const finance = await summarize({ owner });
    assert.equal(finance.earned.ownerNetEarnings, replay.body.booking.pricing.ownerNetEarnings);
    assert.equal(finance.months.reduce((total, row) => total + row.count, 0), 1);
});

test('pickup codes cannot confirm another booking for the same renter', async t => {
    const { verifyHandoverQR } = require('../src/services/qrHandover');
    const previous = process.env.JWT_SECRET;
    process.env.JWT_SECRET = randomUUID();
    t.after(() => {
        if (previous === undefined) delete process.env.JWT_SECRET;
        else process.env.JWT_SECRET = previous;
    });
    const code = jwt.sign({ type: 'handover_qr', renterId: 'renter', bookingId: 'first' }, process.env.JWT_SECRET);
    const result = await verifyHandoverQR(code, 'renter', 'second');
    assert.equal(result.success, false);
    assert.match(result.error, /another booking/);
});
