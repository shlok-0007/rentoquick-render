/**
 * Groq AI Verification Service
 *
 * Calls the Groq API to verify whether a product exists in the
 * consumer market and returns structured verification data.
 *
 * Environment variable:
 * GROQ_API_KEY — Your Groq API key
 */

const { requestListingJson } = require('./groqListingClient');
const { assessProductMatch, blockedItem, rentalRejection, rentalCategoryNames } = require('./listingEligibility');

const SYSTEM_PROMPT = `You are a product verification assistant for a rental marketplace.
Given a product title and description, verify if this product exists in the consumer market.

Return ONLY a valid JSON object with these exact keys:
{
  "isValid": boolean,
  "confidenceScore": number (0-100),
  "rentalEligible": boolean,
  "standardizedCategory": string (e.g. "Electronics & Gadgets", "Cameras & Photography"),
  "suggestedThumbnail": string (a publicly accessible image URL if available, otherwise empty string),
  "suggestedDescription": string (a concise 1-2 sentence product description if valid),
  "suggestedFeatures": string[] (array of 3-6 key features if valid)
}

Rules:
- isValid should be true only if you are confident this is a real, identifiable consumer product.
- confidenceScore reflects how certain you are about the product's existence.
- rentalEligible must be true only for a reusable physical item that can be returned after temporary use. Set it to false for food and drinks, consumables, personal hygiene products, medicines, services, digital goods, restricted items and uncertain cases, even if isValid is true.
- Use the exact standardizedCategory from this list for eligible goods: ${rentalCategoryNames.join(', ')}. Leave it empty if the item is ineligible.
- If the product seems fabricated, vague, or non-existent, set isValid to false.
- Return ONLY the JSON object, nothing else.`;

async function verifyProduct(product) {
    if (blockedItem(product)) return { eligibilityIssue: rentalRejection() };
    if (!process.env.GROQ_API_KEY?.trim()) {
        console.warn('[GroqVerify] GROQ_API_KEY not set — skipping verification');
        return { providerIssue: 'NOT_CONFIGURED' };
    }

    const { title, description } = product;

    if (!title || title.trim().length < 2) {
        return null;
    }

    const userMessage = `Product Title: "${title}"\nProduct Description: "${description || 'N/A'}"`;

    try {
        const completion = await requestListingJson({
            messages: [
                { role: 'system', content: SYSTEM_PROMPT },
                { role: 'user', content: userMessage },
            ],
            temperature: 0.1,
            maxTokens: 1200,
            timeout: 6000,
        });

        const content = completion.choices?.[0]?.message?.content;
        const result = JSON.parse(content);
        if (!result || typeof result.isValid !== 'boolean' || typeof result.rentalEligible !== 'boolean') {
            return { providerIssue: 'INVALID_RESPONSE' };
        }
        const eligibilityIssue = assessProductMatch(product, result);
        if (eligibilityIssue) return { eligibilityIssue };

        // Validate and normalise the result
        return {
            isValid: result.isValid === true,
            rentalEligible: true,
            confidenceScore: Math.max(0, Math.min(100, Number(result.confidenceScore) || 0)),
            standardizedCategory: String(result.standardizedCategory || ''),
            suggestedThumbnail: String(result.suggestedThumbnail || ''),
            suggestedDescription: String(result.suggestedDescription || ''),
            suggestedFeatures: Array.isArray(result.suggestedFeatures)
                ? result.suggestedFeatures.map(String)
                : [],
            verifiedAt: new Date().toISOString(),
        };
    } catch (err) {
        console.warn('[GroqVerify] Provider request failed', { status: err.status, code: err.code, type: err.name });
        if (err.status === 429) return { providerIssue: 'RATE_LIMITED' };
        return { providerIssue: 'UNAVAILABLE' };
    }
}

module.exports = { verifyProduct };
