const { send, method, clean } = require('./_lib/http');

const PROMPT = `You identify spare parts from photos for a local spare-part marketplace.
Look at the photo and respond ONLY with a JSON object, no markdown, no explanation:
{
  "part_name": "specific part name, e.g. front brake lever",
  "vehicle": "most likely vehicle or machine it belongs to if recognisable, else empty string",
  "condition": "New | Used | Refurbished based on visible wear, else empty string",
  "description": "one or two factual sentences about what is visible (wear, markings, brand text) and whether the part looks in good, used or damaged condition",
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
        model: process.env.GROQ_VISION_MODEL || 'qwen/qwen3.8-27b',
        temperature: 0.7,
        top_p: 0.8,
        reasoning_effort: 'none',
        reasoning_format: 'hidden',
        max_completion_tokens: 400,
        response_format: { type: 'json_object' },
        messages: [{
          role: 'user',
          content: [
            { type: 'text', text: PROMPT },
            { type: 'image_url', image_url: { url: image } },
          ],
        }],
      }),
    });
    const payload = await response.json().catch(() => ({}));
    if (response.status === 429) {
      const retryAfter = Math.min(60, Math.max(1, Number(response.headers.get('retry-after')) || 10));
      res.setHeader('Retry-After', String(retryAfter));
      return send(res, 429, {
        error: `Photo scan limit reached — try again in ${retryAfter}s.`,
        retry_after: retryAfter,
      });
    }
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
