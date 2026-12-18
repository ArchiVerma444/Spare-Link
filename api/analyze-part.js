const { send, method, clean } = require('./_lib/http');

const PROMPT = `You identify spare parts from photos for a local spare-part marketplace.
Look at the photo and respond ONLY with a JSON object, no markdown, no explanation:
{
  "part_name": "specific part name, e.g. front brake lever",
  "vehicle": "most likely vehicle or machine it belongs to if recognisable, else empty string",
  "condition": "New | Used | Refurbished based on visible wear, else empty string",
  "description": "one or two factual sentences about what is visible (wear, markings, brand text)",
  "search_terms": ["up to 5 short alternative search phrases for this part"]
}
Rules: never invent details you cannot see. If the photo does not show a part, set part_name to an empty string and explain in description.`;

// POST { image: "data:image/jpeg;base64,..." } — real vision analysis via Groq.
// Groq exposes an OpenAI-compatible chat-completions API; llama-4-scout accepts images.
module.exports = async (req, res) => {
  if (!method(req, res, ['POST'])) return;
  if (!process.env.GROQ_API_KEY) {
    return send(res, 503, { error: 'Photo analysis is not configured yet' });
  }
  const image = (req.body || {}).image;
  if (typeof image !== 'string' || !image.startsWith('data:image/')) {
    return send(res, 400, { error: 'Send the photo as an image data URL' });
  }
  if (image.length > 6_000_000) {
    return send(res, 413, { error: 'Photo is too large (max ~4 MB)' });
  }

  try {
    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: process.env.GROQ_VISION_MODEL || 'meta-llama/llama-4-scout-17b-16e-instruct',
        temperature: 0.2,
        max_tokens: 500,
        messages: [{
          role: 'user',
          content: [
            { type: 'text', text: PROMPT },
            { type: 'image_url', image_url: { url: image } },
          ],
        }],
      }),
    });
    const payload = await response.json();
    if (!response.ok) {
      return send(res, 502, { error: payload.error?.message || 'Analysis failed' });
    }

    const content = payload.choices?.[0]?.message?.content || '';
    // Extract the first JSON object even if the model wraps it in text/markdown.
    const match = content.match(/\{[\s\S]*\}/);
    if (!match) return send(res, 502, { error: 'Could not read the analysis result' });

    let parsed;
    try {
      parsed = JSON.parse(match[0]);
    } catch {
      return send(res, 502, { error: 'Could not read the analysis result' });
    }

    send(res, 200, {
      part_name: clean(parsed.part_name, 140),
      vehicle: clean(parsed.vehicle, 140),
      condition: ['New', 'Used', 'Refurbished'].includes(parsed.condition) ? parsed.condition : '',
      description: clean(parsed.description, 1000),
      search_terms: Array.isArray(parsed.search_terms)
        ? parsed.search_terms.slice(0, 5).map((t) => clean(t, 80)).filter(Boolean)
        : [],
    });
  } catch (err) {
    send(res, 500, { error: err.message });
  }
};
