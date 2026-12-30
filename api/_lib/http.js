function send(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(data));
}

function method(req, res, allowed) {
  if (!allowed.includes(req.method)) {
    res.setHeader('Allow', allowed.join(', '));
    send(res, 405, { error: 'Method not allowed' });
    return false;
  }
  return true;
}

function ip(req) {
  const fwd = req.headers['x-forwarded-for'];
  let value = typeof fwd === 'string' && fwd.length ? fwd.split(',')[0].trim() : (req.socket?.remoteAddress || null);
  if (!value) return null;
  if (value.startsWith('::ffff:')) value = value.slice(7); // IPv4-mapped IPv6
  if (value.startsWith('[') && value.includes(']')) value = value.slice(1, value.indexOf(']'));
  return value;
}

function clean(value, max = 500) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, max);
}

module.exports = { send, method, ip, clean };
