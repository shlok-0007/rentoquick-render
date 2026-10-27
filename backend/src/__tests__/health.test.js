'use strict';
/**
 * Health endpoint smoke test.
 */

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_secret';
process.env.GROQ_API_KEY = 'test_groq_key';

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

// ── Mock User model ───────────────────────────────────────────────────────
jest.mock('../models/User', () => ({
  findById: jest.fn(),
}));

// ── Mock aiSuggestService (imported by routes/ai) ────────────────────────
jest.mock('../services/aiSuggestService', () => ({
  suggestListing: jest.fn(),
  init: jest.fn(),
  getCircuitStats: jest.fn().mockReturnValue({ state: 'CLOSED', failureCount: 0 }),
  matchCategory: jest.fn(),
  VALID_CATEGORIES: [],
}));

const request = require('supertest');
const app = require('./testApp');

describe('GET /api/health', () => {
  test('returns 200 with success: true', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.message).toMatch(/RentoQuick/i);
  });

  test('response includes timestamp', async () => {
    const res = await request(app).get('/api/health');
    expect(res.body.timestamp).toBeDefined();
    expect(() => new Date(res.body.timestamp)).not.toThrow();
  });

  test('unknown route returns 404', async () => {
    const res = await request(app).get('/api/totally-unknown-route');
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
  });
});
