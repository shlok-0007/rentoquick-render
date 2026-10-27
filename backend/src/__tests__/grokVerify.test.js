'use strict';
/**
 * Tests for grokVerifyService.js
 * Mocked OpenAI — no real network calls.
 */

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_secret';
process.env.GROQ_MODEL = 'llama-3.1-8b-instant';

// ── Mock openai ───────────────────────────────────────────────────────────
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

const { verifyProduct } = require('../services/grokVerifyService');

const VALID_PRODUCT = { title: 'Sony Alpha A7 III Camera', description: 'Full-frame mirrorless camera' };
const SHORT_PRODUCT = { title: 'x', description: '' };

describe('verifyProduct()', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.GROQ_API_KEY = 'test_groq_key';
  });

  test('returns null when GROQ_API_KEY is missing', async () => {
    delete process.env.GROQ_API_KEY;
    const result = await verifyProduct(VALID_PRODUCT);
    expect(result).toBeNull();
    expect(mockCreate).not.toHaveBeenCalled();
  });

  test('returns null when title is too short (< 2 chars)', async () => {
    const result = await verifyProduct(SHORT_PRODUCT);
    expect(result).toBeNull();
    expect(mockCreate).not.toHaveBeenCalled();
  });

  test('returns null when title is missing', async () => {
    const result = await verifyProduct({ title: '', description: 'desc' });
    expect(result).toBeNull();
  });

  test('successful verification returns shaped object with all fields', async () => {
    const mockResponse = {
      isValid: true,
      confidenceScore: 92,
      standardizedCategory: 'Cameras & Photography',
      suggestedThumbnail: 'https://example.com/camera.jpg',
      suggestedDescription: 'A full-frame mirrorless camera by Sony.',
      suggestedFeatures: ['24.2 MP sensor', 'In-body stabilisation', '4K video'],
    };

    mockCreate.mockResolvedValueOnce({
      choices: [{ message: { content: JSON.stringify(mockResponse) } }],
    });

    const result = await verifyProduct(VALID_PRODUCT);

    expect(result).not.toBeNull();
    expect(result.isValid).toBe(true);
    expect(result.confidenceScore).toBe(92);
    expect(result.standardizedCategory).toBe('Cameras & Photography');
    expect(result.suggestedThumbnail).toBe('https://example.com/camera.jpg');
    expect(result.suggestedDescription).toBeTruthy();
    expect(Array.isArray(result.suggestedFeatures)).toBe(true);
    expect(result.suggestedFeatures.length).toBe(3);
    expect(typeof result.verifiedAt).toBe('string');
    // verifiedAt should be a valid ISO string
    expect(() => new Date(result.verifiedAt)).not.toThrow();
  });

  test('returns null on Groq API error (network/SDK exception)', async () => {
    mockCreate.mockRejectedValueOnce(new Error('Network timeout'));
    const result = await verifyProduct(VALID_PRODUCT);
    expect(result).toBeNull();
  });

  test('returns null on JSON parse error from Groq', async () => {
    mockCreate.mockResolvedValueOnce({
      choices: [{ message: { content: 'not valid json {{{{' } }],
    });
    const result = await verifyProduct(VALID_PRODUCT);
    expect(result).toBeNull();
  });

  test('normalises suggestedFeatures to array of strings', async () => {
    const mockResponse = {
      isValid: false,
      confidenceScore: 10,
      standardizedCategory: 'Other',
      suggestedThumbnail: '',
      suggestedDescription: '',
      suggestedFeatures: [123, true, 'real feature'],
    };

    mockCreate.mockResolvedValueOnce({
      choices: [{ message: { content: JSON.stringify(mockResponse) } }],
    });

    const result = await verifyProduct({ title: 'Some Product', description: 'desc' });
    expect(result).not.toBeNull();
    expect(result.suggestedFeatures).toEqual(['123', 'true', 'real feature']);
  });

  test('handles missing suggestedFeatures (defaults to [])', async () => {
    const mockResponse = {
      isValid: false,
      confidenceScore: 0,
      standardizedCategory: '',
      suggestedThumbnail: '',
      suggestedDescription: '',
      // no suggestedFeatures key
    };

    mockCreate.mockResolvedValueOnce({
      choices: [{ message: { content: JSON.stringify(mockResponse) } }],
    });

    const result = await verifyProduct({ title: 'No Features Product', description: '' });
    expect(result).not.toBeNull();
    expect(Array.isArray(result.suggestedFeatures)).toBe(true);
    expect(result.suggestedFeatures).toEqual([]);
  });
});
