const { admin, getUser } = require('./_lib/db');
const { send, method, clean, ip } = require('./_lib/http');
const { normalizeIp, geoFromHeaders, lookupGeo } = require('./_lib/geo');

// One serverless function for site settings + visit tracking + signed-in
// presence, so the project stays under Vercel Hobby's 12-functions limit.
// vercel.json rewrites:
//   /api/site     -> /api/event?action=site     (GET: public theme)
//   /api/presence -> /api/event?action=presence (POST: signed-in heartbeat)
//   /api/event    -> this function directly      (POST: visit tracking)

/* ------------------------------ GET /api/site ----------------------------- */

const THEMES = ['main', 'paper', 'matte', 'glass', 'oled', 'ember'];

// The current public site theme. No secrets, no switch state.
// If the settings table is missing or unreachable, the site keeps its default.
async function site(req, res) {
  if (!method(req, res, ['GET'])) return;
  let theme = 'main';
  try {
    const { data, error } = await admin()
      .from('site_settings')
      .select('value')
      .eq('key', 'theme')
      .maybeSingle();
    if (!error && data && data.value && THEMES.includes(data.value.name)) {
      theme = data.value.name;
    }
  } catch { /* keep default */ }
  send(res, 200, { theme });
}

/* ----------------------------- POST /api/event ---------------------------- */

// Real visit tracking.
// One row per IP in public.visitors: a returning visitor updates the existing
// record (visit_count + 1, new last_seen/last_path) instead of adding a row.
async function trackVisit(req, res) {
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
}

/* ---------------------------- POST /api/presence -------------------------- */

// Signed-in heartbeat used by the console to show every Google account as
// online/offline. Body: { path, offline? }.
async function presence(req, res) {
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
}

/* ------------------------------- dispatcher ------------------------------- */

const ACTIONS = { site, presence };

function actionOf(req) {
  let action = '';
  if (req.query && typeof req.query.action === 'string') action = req.query.action;
  if (!action) {
    try {
      const url = new URL(req.url, 'http://localhost');
      action = url.searchParams.get('action') || '';
      if (!action) {
        if (url.pathname === '/api/site') action = 'site';
        else if (url.pathname === '/api/presence') action = 'presence';
        else if (url.pathname === '/api/event') action = 'event';
      }
    } catch { /* fall through */ }
  }
  return action || 'event';
}

module.exports = async (req, res) => {
  const action = actionOf(req);
  if (action === 'site') return site(req, res);
  if (action === 'presence') return presence(req, res);
  if (action === 'event') return trackVisit(req, res);
  return send(res, 404, { error: 'Not found' });
};
