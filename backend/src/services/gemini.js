const model = () => process.env.GEMINI_MODEL || 'gemini-2.5-flash';

async function generateJson(instruction, parts) {
    if (!process.env.GEMINI_API_KEY) throw new Error('Gemini is unavailable');
    const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models/'
        + encodeURIComponent(model()) + ':generateContent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
        signal: AbortSignal.timeout(22000),
        body: JSON.stringify({
            systemInstruction: { parts: [{ text: instruction }] },
            contents: [{ role: 'user', parts }],
            generationConfig: { responseMimeType: 'application/json', temperature: 0.1 },
        }),
    });
    if (!response.ok) throw new Error('Gemini returned an unsuccessful response');
    const data = await response.json();
    const text = data.candidates?.[0]?.content?.parts?.filter(part => !part.thought).map(part => part.text || '').join('');
    return JSON.parse(text || '');
}

module.exports = { generateJson, model };
