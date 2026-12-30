const { admin, getUser } = require('./_lib/db');
const { send, method, clean, ip } = require('./_lib/http');
const { normalizeIp, geoFromHeaders, lookupGeo } = require('./_lib/geo');

// POST /api/presence — signed-in heartbeat used by the console to show every
// Google account as online/offline. Body: { path, offline? }.
module.exports = async (req, res) => {
  if (!method(req, res, ['POST'])) return;
  const user = await getUser(req);
  if (!user) return send(res, 401, { error: 'Sign in required' });

  const body = req.body || {};
  const db = admin();

  try {
    if (body.offline === true) {
      // Explicit sign-out: show the account as offline immediately.
      const { error } = await db
        .from('user_presence')
        .update({ online: false, last_seen: new Date().toISOString() })
        .eq('user_id', user.id);
      if (error) throw error;
      return send(res, 200, { ok: true, offline: true });
    }

    let path = clean(body.path, 200) || '/';
    if (!path.startsWith('/')) path = '/' + path.slice(0, 199);

    const visitorIp = normalizeIp(ip(req)) || null;
    const knownGeo = geoFromHeaders(req);

    const { data, error } = await db.rpc('touch_presence', {
      p_user_id: user.id,
      p_path: path,
      p_ip: visitorIp,
      p_geo: knownGeo,
    });
    if (error) throw error;

    const row = Array.isArray(data) ? data[0] : data;
    if (row && row.needs_geo) {
      const resolved = knownGeo || (visitorIp ? await lookupGeo(visitorIp) : null);
      await db
        .from('user_presence')
        .update({
          country: resolved?.country || null,
          region: resolved?.region || null,
          city: resolved?.city || null,
          lat: resolved?.lat ?? null,
          lng: resolved?.lng ?? null,
          geo_checked_at: new Date().toISOString(),
        })
        .eq('user_id', user.id);
    }

    send(res, 200, { ok: true });
  } catch (err) {
    send(res, 500, { error: err.message });
  }
};
