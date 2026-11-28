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
const { initSocket } = require('../src/utils/notifications');
const { couponDiscount } = require('../src/utils/couponPricing');
const { createBookingSchema, registerSchema } = require('../src/utils/validation');
const { sendPasswordResetEmail } = require('../src/utils/emailService');
const { createOrder } = require('../src/controllers/razorpayController');
const Razorpay = require('razorpay');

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
    t.mock.method(User, 'findById', async id => ({ _id: id, tokenVersion: 0 }));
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
    const replay = await reserve([one, two][winner], '2035-01-02', '2035-01-04', requestIds[winner]);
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
});
