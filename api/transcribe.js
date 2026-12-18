const { send, method } = require('./_lib/http');

// POST { audio: "data:audio/webm;base64,..." } — real speech-to-text via Groq Whisper.
module.exports = async (req, res) => {
  if (!method(req, res, ['POST'])) return;
  if (!process.env.GROQ_API_KEY) {
    return send(res, 503, { error: 'Voice input is not configured yet' });
  }
  const audio = (req.body || {}).audio;
  if (typeof audio !== 'string' || !audio.startsWith('data:audio/')) {
    return send(res, 400, { error: 'Send the recording as an audio data URL' });
  }
  if (audio.length > 12_000_000) {
    return send(res, 413, { error: 'Recording is too long (keep it under a minute)' });
  }

  try {
    const mime = audio.slice(5, audio.indexOf(';'));
    const base64 = audio.slice(audio.indexOf(',') + 1);
    const buffer = Buffer.from(base64, 'base64');
    const extension = mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm';

    const form = new FormData();
    form.append('file', new Blob([buffer], { type: mime }), `recording.${extension}`);
    form.append('model', process.env.GROQ_TRANSCRIBE_MODEL || 'whisper-large-v3-turbo');
    form.append('response_format', 'json');

    const response = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}` },
      body: form,
    });
    const payload = await response.json();
    if (!response.ok) {
      return send(res, 502, { error: payload.error?.message || 'Transcription failed' });
    }
    send(res, 200, { text: (payload.text || '').trim() });
  } catch (err) {
    send(res, 500, { error: err.message });
  }
};
