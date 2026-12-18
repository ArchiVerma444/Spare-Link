const crypto = require('crypto');

// Hash format (generate with scripts/hash-password.cjs):
// scrypt$16384$8$1$<salt base64>$<derived key base64>
function verifyPassword(password) {
  const stored = process.env.DEV_PASSWORD_HASH || '';
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt' || typeof password !== 'string') return false;
  const [, N, r, p, saltB64, hashB64] = parts;
  try {
    const expected = Buffer.from(hashB64, 'base64');
    const salt = Buffer.from(saltB64, 'base64');
    const derived = crypto.scryptSync(password, salt, expected.length, {
      N: Number(N), r: Number(r), p: Number(p),
    });
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function sign(value) {
  return crypto
    .createHmac('sha256', process.env.DEV_SESSION_SECRET || '')
    .update(value)
    .digest('base64url');
}

function sessionCookie() {
  const expires = Date.now() + 12 * 60 * 60 * 1000; // 12 hours
  const token = `${expires}.${sign(String(expires))}`;
  return `link_dev=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=43200`;
}

function clearCookie() {
  return 'link_dev=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0';
}

function isAuthed(req) {
  if (!process.env.DEV_SESSION_SECRET) return false;
  const cookies = req.headers.cookie || '';
  const match = cookies.match(/(?:^|;\s*)link_dev=([^;]+)/);
  if (!match) return false;
  const [expires, signature] = decodeURIComponent(match[1]).split('.');
  if (!expires || !signature) return false;
  if (Number(expires) < Date.now()) return false;
  const expected = sign(expires);
  try {
    return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
  } catch {
    return false;
  }
}

module.exports = { verifyPassword, sessionCookie, clearCookie, isAuthed };
