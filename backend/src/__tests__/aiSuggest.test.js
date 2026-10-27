'use strict';
/**
 * Tests for aiSuggestService.js
 * All external dependencies are mocked — no real network calls.
 */

// ── Set env vars before any module loads ──────────────────────────────────
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_secret';
process.env.GROQ_API_KEY = 'test_groq_key';
process.env.GROQ_MODEL = 'llama-3.1-8b-instant';

// ── Use fake timers to avoid real sleep() delays on 429 retries ───────────
jest.useFakeTimers();

// ── Mock ioredis (used by redisCache.js) ──────────────────────────────────
jest.mock('ioredis', () => {
  return jest.fn().mockImplementation(() => ({
    on: jest.fn(),
    connect: jest.fn().mockResolvedValue(undefined),
    get: jest.fn().mockResolvedValue(null),
    set: jest.fn().mockResolvedValue('OK'),
    quit: jest.fn().mockResolvedValue(undefined),
  }));
});

// ── Mock mongoose / ProductCache ──────────────────────────────────────────
jest.mock('mongoose', () => ({
  connect: jest.fn(),
  connection: { on: jest.fn(), once: jest.fn() },
  Schema: jest.fn().mockImplementation(() => ({
    index: jest.fn().mockReturnThis(),
    pre: jest.fn().mockReturnThis(),
  })),
  model: jest.fn().mockReturnValue({}),
}));

// ProductCache mock: findOne must support .lean() chaining
const mockFindOne = jest.fn();
const mockFindOneAndUpdate = jest.fn();
const mockUpdateOne = jest.fn();

jest.mock('../models/ProductCache', () => ({
  findOne: (...args) => mockFindOne(...args),
  findOneAndUpdate: (...args) => mockFindOneAndUpdate(...args),
  updateOne: (...args) => mockUpdateOne(...args),
}));

// ── Mock openai (Groq client) ─────────────────────────────────────────────
const mockCreate = jest.fn();
jest.mock('openai', () => {
  return jest.fn().mockImplementation(() => ({
    chat: {
      completions: {
        create: mockCreate,
      },
    },
  }));
});

// ── Import the service AFTER mocks are set ────────────────────────────────
const {
  suggestListing,
  matchCategory,
  VALID_CATEGORIES,
} = require('../services/aiSuggestService');

// ── Default ProductCache mock behaviour ───────────────────────────────────
function resetProductCacheMock() {
  mockFindOne.mockReturnValue({ lean: jest.fn().mockResolvedValue(null) });
  mockFindOneAndUpdate.mockResolvedValue({});
  mockUpdateOne.mockResolvedValue({});
}

// ─────────────────────────────────────────────────────────────────────────────
// matchCategory() tests
// ─────────────────────────────────────────────────────────────────────────────
describe('matchCategory()', () => {
  test('exact match returns the same string', () => {
    expect(matchCategory('Electronics & Gadgets')).toBe('Electronics & Gadgets');
  });

  test('case-insensitive exact match works', () => {
    expect(matchCategory('electronics & gadgets')).toBe('Electronics & Gadgets');
    expect(matchCategory('LAPTOPS & COMPUTERS')).toBe('Laptops & Computers');
  });

  test('substring match (AI category is substring of valid)', () => {
    // "Cameras" is a substring of "Cameras & Photography"
    expect(matchCategory('Cameras')).toBe('Cameras & Photography');
  });

  test('token-based match on partial overlap', () => {
    // "Gaming Accessories" shares "gaming" with "Gaming Consoles & Accessories"
    const result = matchCategory('Gaming Accessories');
    expect(result).toBe('Gaming Consoles & Accessories');
  });

  test('returns null for completely unrelated string', () => {
    expect(matchCategory('zzz_definitely_not_a_category_xyz')).toBeNull();
  });

  test('returns null for empty string', () => {
    expect(matchCategory('')).toBeNull();
  });

  test('returns null for non-string input', () => {
    expect(matchCategory(null)).toBeNull();
    expect(matchCategory(undefined)).toBeNull();
    expect(matchCategory(42)).toBeNull();
  });

  test('VALID_CATEGORIES array is non-empty', () => {
    expect(Array.isArray(VALID_CATEGORIES)).toBe(true);
    expect(VALID_CATEGORIES.length).toBeGreaterThan(0);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// suggestListing() tests
// ─────────────────────────────────────────────────────────────────────────────
describe('suggestListing()', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetProductCacheMock();
  });

  test('returns UNAVAILABLE when GROQ_API_KEY is missing', async () => {
    const original = process.env.GROQ_API_KEY;
    delete process.env.GROQ_API_KEY;

    const res = await suggestListing('Sony DSLR Camera');
    expect(res.code).toBe('UNAVAILABLE');
    expect(res.result).toBeNull();

    process.env.GROQ_API_KEY = original;
  });

  test('returns ERROR when productTitle is too short (< 3 chars)', async () => {
    const res = await suggestListing('ab');
    expect(res.code).toBe('ERROR');
    expect(res.result).toBeNull();
    expect(res.message).toMatch(/3 character/i);
  });

  test('returns ERROR for empty/null title', async () => {
    const res = await suggestListing('');
    expect(res.code).toBe('ERROR');
  });

  test('successful Groq call returns SUCCESS with shaped data', async () => {
    mockCreate.mockResolvedValueOnce({
      choices: [{
        message: {
          content: JSON.stringify({
            category: 'Cameras & Photography',
            description: 'A great DSLR camera for rental.',
            suggestedPrice: 1200,
            tags: ['dslr', 'sony', 'camera', 'photography'],
          }),
        },
      }],
    });

    const res = await suggestListing('Sony DSLR Camera');
    expect(res.code).toBe('SUCCESS');
    expect(res.result).toBeDefined();
    expect(res.result.category).toBe('Cameras & Photography');
    expect(res.result.description).toBeTruthy();
    expect(typeof res.result.suggestedPrice).toBe('number');
    expect(res.result.suggestedPrice).toBeGreaterThan(0);
    expect(Array.isArray(res.result.tags)).toBe(true);
    expect(res.result.categoryMatched).toBe(true);
  });

  test('L1 memory cache hit returns CACHED without calling Groq', async () => {
    // First call — populates cache
    mockCreate.mockResolvedValueOnce({
      choices: [{
        message: {
          content: JSON.stringify({
            category: 'Electronics & Gadgets',
            description: 'Test desc.',
            suggestedPrice: 500,
            tags: ['test'],
          }),
        },
      }],
    });

    await suggestListing('Cache Test Item XYZ');
    const firstCallCount = mockCreate.mock.calls.length;

    // Second call — should hit L1 cache
    const res2 = await suggestListing('Cache Test Item XYZ');
    expect(res2.code).toBe('CACHED');
    // No additional Groq calls
    expect(mockCreate.mock.calls.length).toBe(firstCallCount);
  });

  test('returns RATE_LIMITED or related code when Groq responds with 429', async () => {
    // The openai SDK maps HTTP 429 errors to thrown errors with .status = 429
    const rateLimitErr = Object.assign(new Error('Rate limit exceeded'), {
      status: 429,
      headers: {},
    });
    mockCreate.mockRejectedValue(rateLimitErr);

    // Run the suggestListing call with fake timers advancing
    const resultPromise = suggestListing('Unique Rate Limited Product 12345');
    // Advance all timers so sleep() calls resolve immediately
    jest.runAllTimersAsync();
    const res = await resultPromise;

    // After retries, code should be RATE_LIMITED (or CIRCUIT_OPEN if breaker opened)
    expect(['RATE_LIMITED', 'CIRCUIT_OPEN']).toContain(res.code);
    expect(res.result).toBeNull();
  });

  test('tags are normalised to lowercase and limited to 10', async () => {
    mockCreate.mockResolvedValueOnce({
      choices: [{
        message: {
          content: JSON.stringify({
            category: 'Other',
            description: 'Desc.',
            suggestedPrice: 100,
            tags: ['TAG1', 'Tag2', 'TAG3', 'tag4', 'tag5', 'tag6', 'tag7', 'tag8', 'tag9', 'tag10', 'tag11', 'tag12'],
          }),
        },
      }],
    });

    const res = await suggestListing('Unique Lowercase Tags Product ABC');
    expect(res.code).toBe('SUCCESS');
    expect(res.result.tags.length).toBeLessThanOrEqual(10);
    res.result.tags.forEach(t => expect(t).toBe(t.toLowerCase()));
  });

  test('suggestedPrice defaults to 1 if AI returns 0 or invalid', async () => {
    mockCreate.mockResolvedValueOnce({
      choices: [{
        message: {
          content: JSON.stringify({
            category: 'Other',
            description: 'Desc.',
            suggestedPrice: 0,
            tags: [],
          }),
        },
      }],
    });

    const res = await suggestListing('Price Zero Product QRS');
    expect(res.code).toBe('SUCCESS');
    expect(res.result.suggestedPrice).toBe(1); // Math.max(1, ...)
  });
});
