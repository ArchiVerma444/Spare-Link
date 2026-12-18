const { verifyPassword, sessionCookie } = require('../_lib/dev');
const { send, method, ip } = require('../_lib/http');

// Best-effort per-instance throttling for password attempts.
const attempts = new Map();
function throttled(key) {
  const now = Date.now();
  const entry = attempts.get(key) || { count: 0, reset: now + 10 * 60 * 1000 };
  if (now > entry.reset) { entry.count = 0; entry.reset = now + 10 * 60 * 1000; }
  entry.count += 1;
  attempts.set(key, entry);
  return entry.count > 10; // 10 attempts per 10 minutes per IP
}

module.exports = async (req, res) => {
  if (!method(req, res, ['POST'])) return;
  if (!process.env.DEV_PASSWORD_HASH || !process.env.DEV_SESSION_SECRET) {
    return send(res, 503, { error: 'Console is not configured' });
  }
  const key = ip(req) || 'unknown';
  if (throttled(key)) return send(res, 429, { error: 'Too many attempts. Try again later.' });

  const { password } = req.body || {};
  if (!verifyPassword(password)) {
    return send(res, 401, { error: 'Wrong password' });
  }
  res.setHeader('Set-Cookie', sessionCookie());
  send(res, 200, { ok: true });
};
