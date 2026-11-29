const model = () => process.env.GEMINI_MODEL?.trim().replace(/^models\//, '') || 'gemini-3.5-flash-lite';
const isConfigured = () => Boolean(process.env.GEMINI_API_KEY?.trim());

async function generateJson(instruction, parts, { timeoutMs = 22000 } = {}) {
    if (!isConfigured()) throw new Error('Gemini is unavailable');
    const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models/'
        + encodeURIComponent(model()) + ':generateContent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY.trim() },
        signal: AbortSignal.timeout(timeoutMs),
        body: JSON.stringify({
            systemInstruction: { parts: [{ text: instruction }] },
            contents: [{ role: 'user', parts }],
            generationConfig: { responseMimeType: 'application/json', temperature: 0.1 },
        }),
    });
    if (!response.ok) {
        throw Object.assign(new Error('Gemini returned an unsuccessful response'), { providerStatus: response.status });
    }
    const data = await response.json();
    const text = data.candidates?.[0]?.content?.parts?.filter(part => !part.thought).map(part => part.text || '').join('');
    return JSON.parse(text || '');
}

module.exports = { generateJson, model, isConfigured };
