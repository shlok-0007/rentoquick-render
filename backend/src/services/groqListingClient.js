const OpenAI = require('openai');

const DEFAULT_MODEL = 'openai/gpt-oss-20b';
const RETIRED_MODELS = new Set(['llama-3.1-8b-instant', 'llama-3.3-70b-versatile']);
let client;
let clientKey;

function getListingModel() {
    const configured = process.env.GROQ_MODEL?.trim();
    return !configured || RETIRED_MODELS.has(configured) ? DEFAULT_MODEL : configured;
}

async function requestListingJson({ messages, temperature, maxTokens, timeout }) {
    const apiKey = process.env.GROQ_API_KEY?.trim();
    if (!apiKey) throw Object.assign(new Error('Groq API key is missing.'), { code: 'GROQ_NOT_CONFIGURED' });
    if (!client || clientKey !== apiKey) {
        client = new OpenAI({ apiKey, baseURL: 'https://api.groq.com/openai/v1', maxRetries: 0 });
        clientKey = apiKey;
    }

    const request = model => client.chat.completions.create({
        model,
        messages,
        temperature,
        max_completion_tokens: maxTokens,
        response_format: { type: 'json_object' },
        ...(model.startsWith('openai/gpt-oss-') && { reasoning_effort: 'low' }),
    }, { timeout });

    const model = getListingModel();
    try {
        return await request(model);
    } catch (error) {
        if (model !== DEFAULT_MODEL && [400, 404].includes(error.status)
            && ['model_not_found', 'model_decommissioned'].includes(error.code)) {
            return request(DEFAULT_MODEL);
        }
        throw error;
    }
}

module.exports = { getListingModel, requestListingJson };
