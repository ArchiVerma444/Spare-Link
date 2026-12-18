const { admin } = require('./_lib/db');
const { send, method, clean, ip } = require('./_lib/http');

// Real visit analytics: one row per page view, shown in the private console.
module.exports = async (req, res) => {
  if (!method(req, res, ['POST'])) return;
  const body = req.body || {};
  const path = clean(body.path, 200);
  if (!path || path.length > 200) return send(res, 400, { error: 'Invalid path' });
  try {
    await admin().from('site_events').insert({
      path,
      ip: ip(req),
      user_agent: clean(req.headers['user-agent'], 400),
    });
    send(res, 201, { ok: true });
  } catch (err) {
    send(res, 500, { error: err.message });
  }
};
