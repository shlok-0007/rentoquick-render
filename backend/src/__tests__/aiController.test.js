'use strict';
/**
 * Integration tests for POST /api/ai/suggest
 * Uses Supertest. The aiSuggestService is fully mocked.
 */

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_secret';
process.env.GROQ_API_KEY = 'test_groq_key';
process.env.GROQ_MODEL = 'llama-3.1-8b-instant';

const jwt = require('jsonwebtoken');

// ── Mock ioredis ──────────────────────────────────────────────────────────
jest.mock('ioredis', () => {
  return jest.fn().mockImplementation(() => ({
    on: jest.fn(),
    connect: jest.fn().mockResolvedValue(undefined),
    get: jest.fn().mockResolvedValue(null),
    set: jest.fn().mockResolvedValue('OK'),
    quit: jest.fn().mockResolvedValue(undefined),
  }));
});

// ── Mock mongoose ─────────────────────────────────────────────────────────
jest.mock('mongoose', () => {
  const actual = jest.requireActual('mongoose');
  return {
    ...actual,
    connect: jest.fn(),
  };
});

// ── Mock ProductCache ─────────────────────────────────────────────────────
jest.mock('../models/ProductCache', () => ({
  findOne: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(null) }),
  findOneAndUpdate: jest.fn().mockResolvedValue({}),
  updateOne: jest.fn().mockResolvedValue({}),
}));

// ── Mock User model (used by protect middleware) ───────────────────────────
const mockUser = {
  _id: '507f1f77bcf86cd799439011',
  name: 'Test User',
  email: 'test@example.com',
  role: 'user',
  tokenVersion: 0,
};

jest.mock('../models/User', () => ({
  findById: jest.fn(),
}));

// ── Mock aiSuggestService ─────────────────────────────────────────────────
jest.mock('../services/aiSuggestService', () => ({
  suggestListing: jest.fn(),
  init: jest.fn(),
  getCircuitStats: jest.fn().mockReturnValue({ state: 'CLOSED', failureCount: 0 }),
  matchCategory: jest.fn(),
  VALID_CATEGORIES: [],
}));

const request = require('supertest');
const app = require('./testApp');
const { suggestListing } = require('../services/aiSuggestService');
const User = require('../models/User');

// ── Helper: generate a valid JWT ──────────────────────────────────────────
let userIdCounter = 1;
function makeToken() {
  // Use a unique userId per token to avoid dedup state collision between tests
  const userId = `507f1f77bcf86cd7994390${String(userIdCounter++).padStart(2, '0')}`;
  const user = { ...mockUser, _id: userId };
  User.findById.mockReturnValue({ lean: jest.fn().mockResolvedValue(user) });
  return {
    token: jwt.sign({ id: userId, v: 0 }, 'test_secret', { algorithm: 'HS256', expiresIn: '1h' }),
    user,
  };
}

describe('POST /api/ai/suggest', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    // Default: User.findById returns a valid user with lean() support
    User.findById.mockReturnValue({ lean: jest.fn().mockResolvedValue(mockUser) });
  });

  // ── Input validation ──────────────────────────────────────────────────

  test('missing productTitle → 400', async () => {
    const { token } = makeToken();
    const res = await request(app)
      .post('/api/ai/suggest')
      .set('Authorization', `Bearer ${token}`)
      .send({});

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('INVALID_INPUT');
  });

  test('empty productTitle → 400', async () => {
    const { token } = makeToken();
    const res = await request(app)
      .post('/api/ai/suggest')
      .set('Authorization', `Bearer ${token}`)
      .send({ productTitle: '' });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  test('short title (< 3 chars) → 400', async () => {
    const { token } = makeToken();
    const res = await request(app)
      .post('/api/ai/suggest')
      .set('Authorization', `Bearer ${token}`)
      .send({ productTitle: 'ab' });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('INVALID_INPUT');
  });

  // ── Auth ──────────────────────────────────────────────────────────────

  test('no auth token → 401', async () => {
    const res = await request(app)
      .post('/api/ai/suggest')
      .send({ productTitle: 'Sony Camera' });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  test('invalid/malformed token → 401', async () => {
    const res = await request(app)
      .post('/api/ai/suggest')
      .set('Authorization', 'Bearer not.a.real.token')
      .send({ productTitle: 'Sony Camera' });

    expect(res.status).toBe(401);
  });

  // ── Service response mapping ──────────────────────────────────────────

  test('valid request with SUCCESS result → 200 with data', async () => {
    const { token } = makeToken();
    suggestListing.mockResolvedValueOnce({
      result: {
        category: 'Cameras & Photography',
        description: 'Great camera for rent.',
        suggestedPrice: 1200,
        tags: ['sony', 'camera'],
        categoryMatched: true,
        originalCategory: 'Cameras & Photography',
      },
      code: 'SUCCESS',
    });

    const res = await request(app)
      .post('/api/ai/suggest')
      .set('Authorization', `Bearer ${token}`)
      .send({ productTitle: 'Sony Alpha Camera Test1' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toBeDefined();
    expect(res.body.data.category).toBe('Cameras & Photography');
    expect(res.body.cached).toBe(false);
  });

  test('CACHED result → 200 with cached: true', async () => {
    const { token } = makeToken();
    suggestListing.mockResolvedValueOnce({
      result: { category: 'Other', description: 'desc', suggestedPrice: 100, tags: [] },
      code: 'CACHED',
    });

    const res = await request(app)
      .post('/api/ai/suggest')
      .set('Authorization', `Bearer ${token}`)
      .send({ productTitle: 'Cached Product Name Test2' });

    expect(res.status).toBe(200);
    expect(res.body.cached).toBe(true);
  });

  test('RATE_LIMITED → 429 with retryAfter', async () => {
    const { token } = makeToken();
    suggestListing.mockResolvedValueOnce({
      result: null,
      code: 'RATE_LIMITED',
      retryAfter: 30,
      message: 'AI server is busy. Please wait 30 seconds.',
    });

    const res = await request(app)
      .post('/api/ai/suggest')
      .set('Authorization', `Bearer ${token}`)
      .send({ productTitle: 'Rate Limited Product Test3' });

    expect(res.status).toBe(429);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('RATE_LIMITED');
    expect(res.body.retryAfter).toBeDefined();
  });

  test('CIRCUIT_OPEN → 503', async () => {
    const { token } = makeToken();
    suggestListing.mockResolvedValueOnce({
      result: null,
      code: 'CIRCUIT_OPEN',
      retryAfter: 30,
      message: 'AI service temporarily unavailable.',
    });

    const res = await request(app)
      .post('/api/ai/suggest')
      .set('Authorization', `Bearer ${token}`)
      .send({ productTitle: 'Circuit Open Product Test4' });

    expect(res.status).toBe(503);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('CIRCUIT_OPEN');
  });

  test('UNAVAILABLE → 503', async () => {
    const { token } = makeToken();
    suggestListing.mockResolvedValueOnce({
      result: null,
      code: 'UNAVAILABLE',
      message: 'AI service is not configured.',
    });

    const res = await request(app)
      .post('/api/ai/suggest')
      .set('Authorization', `Bearer ${token}`)
      .send({ productTitle: 'Unavailable Product XYZ Test5' });

    expect(res.status).toBe(503);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('UNAVAILABLE');
  });

  test('ERROR → 500', async () => {
    const { token } = makeToken();
    suggestListing.mockResolvedValueOnce({
      result: null,
      code: 'ERROR',
      message: 'An internal error occurred.',
    });

    const res = await request(app)
      .post('/api/ai/suggest')
      .set('Authorization', `Bearer ${token}`)
      .send({ productTitle: 'Error Product Name Test6' });

    expect(res.status).toBe(500);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('ERROR');
  });

  // ── Dedup ─────────────────────────────────────────────────────────────

  test('same user + same title within 5s → 429 DEDUP_BLOCKED', async () => {
    const { token } = makeToken();
    suggestListing.mockResolvedValue({
      result: { category: 'Other', description: 'desc', suggestedPrice: 100, tags: [] },
      code: 'SUCCESS',
    });

    const title = `Dedup Test Product Unique ${Date.now()}`;

    // First request — should succeed
    const first = await request(app)
      .post('/api/ai/suggest')
      .set('Authorization', `Bearer ${token}`)
      .send({ productTitle: title });

    expect(first.status).toBe(200);

    // Second identical request immediately — should be deduped
    const second = await request(app)
      .post('/api/ai/suggest')
      .set('Authorization', `Bearer ${token}`)
      .send({ productTitle: title });

    expect(second.status).toBe(429);
    expect(second.body.code).toBe('DEDUP_BLOCKED');
  });

  test('service throws unexpected error → 500', async () => {
    const { token } = makeToken();
    suggestListing.mockRejectedValueOnce(new Error('Unexpected crash'));

    const res = await request(app)
      .post('/api/ai/suggest')
      .set('Authorization', `Bearer ${token}`)
      .send({ productTitle: `Crashing Product ${Date.now()}` });

    expect(res.status).toBe(500);
    expect(res.body.success).toBe(false);
  });
});
