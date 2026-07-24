/**
 * Redis Cache Layer
 *
 * Provides a fast Redis-backed cache with automatic fallback to in-memory
 * LRU cache when Redis is unavailable.
 *
 * Environment variables:
 * REDIS_URL — Redis connection URL (default: redis://redis:6379)
 */

const Redis = require('ioredis');

let redisClient = null;
let redisAvailable = false;

// ── Initialise Redis connection (lazy, non-blocking) ──
function initRedis() {
    if (redisClient) return redisClient;

    // No Redis configured (e.g. Render free tier) — use the in-memory cache
    // rather than retrying a host that doesn't exist.
    if (!process.env.REDIS_URL) {
        console.log('[Redis] REDIS_URL not set — using in-memory cache');
        redisAvailable = false;
        return null;
    }

    try {
        const url = process.env.REDIS_URL;

        console.log(`[Redis] Initializing connection to: ${url}`);
        
        redisClient = new Redis(url, {
            maxRetriesPerRequest: 3,
            retryDelayOnFailover: 100,
            enableReadyCheck: true,
            lazyConnect: true, // Don't block server startup
            connectTimeout: 5000,
        });

        redisClient.on('ready', () => {
            redisAvailable = true;
            console.log('[Redis] Connected successfully');
        });

        redisClient.on('error', (err) => {
            if (redisAvailable) {
                console.warn('[Redis] Connection error:', err.message);
            }
            redisAvailable = false;
        });

        redisClient.on('close', () => {
            redisAvailable = false;
        });

        // Connect asynchronously
        redisClient.connect().catch((err) => {
            console.warn('[Redis] Failed to connect, falling back to in-memory cache:', err.message);
            redisAvailable = false;
        });

        return redisClient;
    } catch (err) {
        console.warn('[Redis] Initialisation failed, falling back to in-memory cache:', err.message);
        redisAvailable = false;
        return null;
    }
}

/**
 * Get a value from Redis by key.
 */
async function redisGet(key) {
    if (!redisAvailable || !redisClient) return null;

    try {
        const raw = await redisClient.get(`rq:cache:${key}`);
        if (!raw) return null;
        return JSON.parse(raw);
    } catch (err) {
        console.warn('[Redis] GET error:', err.message);
        return null;
    }
}

/**
 * Set a value in Redis with TTL.
 */
async function redisSet(key, value, ttlSeconds = 300) {
    if (!redisAvailable || !redisClient) return;

    try {
        await redisClient.set(`rq:cache:${key}`, JSON.stringify(value), 'EX', ttlSeconds);
    } catch (err) {
        console.warn('[Redis] SET error:', err.message);
    }
}

/**
 * Check if Redis is available.
 */
function isRedisAvailable() {
    return redisAvailable;
}

/**
 * Get the Redis client instance.
 */
function getRedisClient() {
    return redisClient;
}

/**
 * Gracefully close the Redis connection.
 */
async function closeRedis() {
    if (redisClient) {
        try {
            await redisClient.quit();
        } catch {
            // Ignore close errors
        }
        redisClient = null;
        redisAvailable = false;
    }
}

module.exports = {
    initRedis,
    redisGet,
    redisSet,
    isRedisAvailable,
    getRedisClient,
    closeRedis,
};