/**
 * Background Verification Queue (BullMQ + Redis)
 */

const { Queue: BullQueue, Worker } = require('bullmq');
const { getRedisClient } = require('./redisCache');
const Redis = require('ioredis'); // Import Redis to create a proper connection

let verificationQueue = null;
let worker = null;
let queueConnection = null;

/**
 * Initialise the verification queue and worker.
 */
function initVerificationQueue(io) {
    // No Redis configured (e.g. Render free tier) — skip the queue entirely
    // instead of retrying a connection that will never succeed.
    if (!process.env.REDIS_URL) {
        console.log('[VerifyQueue] REDIS_URL not set — background verification queue disabled');
        return null;
    }

    // ✅ FIXED: Instead of just relying on getRedisClient(), we ensure
    // a clean, Docker-friendly connection string is used for BullMQ.
    const redisUrl = process.env.REDIS_URL;

    try {
        // BullMQ requires a dedicated connection with maxRetriesPerRequest: null
        queueConnection = new Redis(redisUrl, {
            maxRetriesPerRequest: null,
            enableReadyCheck: false,
        });

        verificationQueue = new BullQueue('product-verification', {
            connection: queueConnection,
            defaultJobOptions: {
                removeOnComplete: { count: 100 },
                removeOnFail: { count: 50 },
                attempts: 2,
                backoff: { type: 'exponential', delay: 5000 },
            },
        });

        // ── Worker: processes verification jobs ──
        worker = new Worker('product-verification', async (job) => {
            const { listingId, title, description, category, userId } = job.data;

            const { verifyProduct } = require('./grokVerifyService');
            const Listing = require('../models/Listing');

            console.log(`[VerifyQueue] Processing job ${job.id} for listing "${title}"`);

            const verification = await verifyProduct({ title, description, category });

            if (!verification || verification.providerIssue) {
                throw new Error('Product verification could not finish.');
            }

            if (verification.eligibilityIssue) return verification;

            if (listingId) {
                const saved = await Listing.findOneAndUpdate({ _id: listingId, owner: userId, title, description, category, deletedAt: null }, {
                    isVerifiedByAI: verification.isValid,
                    aiConfidenceScore: verification.confidenceScore,
                    standardizedCategory: verification.standardizedCategory || '',
                    suggestedThumbnail: verification.suggestedThumbnail || '',
                    verificationDetails: verification,
                }).catch((err) => {
                    console.warn(`[VerifyQueue] Failed to update listing ${listingId}:`, err.message);
                });
                if (!saved) return verification;
            }

            if (io && userId) {
                const { sendNotification } = require('../utils/notifications');
                try {
                    if (verification.isValid) {
                        await sendNotification({
                            recipient: userId,
                            type: 'system',
                            title: 'Product Verified ✓',
                            content: `"${title}" verified with ${verification.confidenceScore}% confidence.`,
                        });
                    }
                } catch { }
            }

            return verification;
        }, {
            connection: queueConnection,
            concurrency: 2,
        });

        console.log('[VerifyQueue] Queue and worker initialised using:', redisUrl);
    } catch (err) {
        console.error('[VerifyQueue] Initialization failed:', err.message);
    }
}

// ... baaki functions (enqueueVerification, isQueueAvailable, closeVerificationQueue) same rahenge
// Bas unhe upar wale structure ke niche waise hi rehne do.

async function enqueueVerification(data) {
    if (!verificationQueue) return { enqueued: false, error: 'Queue not ready' };
    try {
        const job = await verificationQueue.add('verify-product', data);
        return { enqueued: true, jobId: job.id };
    } catch (err) {
        return { enqueued: false, error: err.message };
    }
}

function isQueueAvailable() { return !!verificationQueue; }

async function closeVerificationQueue() {
    if (worker) await worker.close();
    if (verificationQueue) await verificationQueue.close();
    if (queueConnection) await queueConnection.quit();
}

module.exports = {
    initVerificationQueue,
    enqueueVerification,
    isQueueAvailable,
    closeVerificationQueue,
};
