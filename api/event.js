const { admin } = require('./_lib/db');
const { send, method, clean, ip } = require('./_lib/http');
const { normalizeIp, geoFromHeaders, lookupGeo } = require('./_lib/geo');

// POST /api/event — real visit tracking.
// One row per IP in public.visitors: a returning visitor updates the existing
// record (visit_count + 1, new last_seen/last_path) instead of adding a row.
module.exports = async (req, res) => {
  if (!method(req, res, ['POST'])) return;
  const body = req.body || {};
  let path = clean(body.path, 200);
  if (!path) return send(res, 400, { error: 'Invalid path' });
  if (!path.startsWith('/')) path = '/' + path.slice(0, 199);

  const visitorIp = normalizeIp(ip(req)) || 'unknown';
  const userAgent = clean(req.headers['user-agent'], 400) || null;

  try {
    const db = admin();
    const knownGeo = visitorIp !== 'unknown' ? geoFromHeaders(req) : null;

    const { data, error } = await db.rpc('track_visit', {
      p_ip: visitorIp,
      p_path: path,
      p_user_agent: userAgent,
      p_geo: knownGeo,
    });
    if (error) throw error;

    const row = Array.isArray(data) ? data[0] : data;
    if (row && row.needs_geo) {
      const resolved = knownGeo || (await lookupGeo(visitorIp));
      await db
        .from('visitors')
        .update({
          country: resolved?.country || null,
          region: resolved?.region || null,
          city: resolved?.city || null,
          lat: resolved?.lat ?? null,
          lng: resolved?.lng ?? null,
          geo_checked_at: new Date().toISOString(),
        })
        .eq('ip', visitorIp);
    }

    send(res, 201, { ok: true });
  } catch (err) {
    send(res, 500, { error: err.message });
  }
};
