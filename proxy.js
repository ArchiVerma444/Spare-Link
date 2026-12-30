const { next } = require('@vercel/functions');

// Link — Routing Middleware (Vercel "proxy").
//
// Runs before every request. It reads the `offline` row from site_settings
// (service-role REST call, no cache) and, while enabled, returns a real 503 for
// every public page and public API. The private console (/dev, /api/dev/*) and
// the static assets it needs stay reachable so the owner can reboot the site.
//
// If the database cannot be reached the switch fails open (the site stays up);
// it never takes the site down by accident.

const OFFLINE_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="robots" content="noindex,nofollow">
<title>Link — temporarily unavailable</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  html,body{height:100%}
  body{display:grid;place-items:center;background:#050c0d;color:#e6ebec;
    font-family:Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;text-align:center;padding:24px}
  .logo{font-size:32px;font-weight:500;letter-spacing:-.05em}
  .logo span{color:#5eff88}
  h1{margin-top:26px;font-size:clamp(26px,5vw,40px);font-weight:300;letter-spacing:-.04em}
  p{margin-top:14px;color:#9baeb1;font-size:15px;font-weight:300}
  .bar{width:52px;height:3px;background:#5eff88;margin:0 auto 26px;border-radius:2px}
</style>
</head>
<body>
  <div>
    <div class="bar"></div>
    <div class="logo">link<span>.</span></div>
    <h1>Link is temporarily unavailable.</h1>
    <p>Please check back shortly.</p>
  </div>
</body>
</html>`;

const OFFLINE_JSON = JSON.stringify({ error: 'Service temporarily unavailable' });

function isPrivatePath(pathname) {
  if (pathname === '/dev' || pathname === '/dev/' || pathname === '/dev.html') return true;
  if (pathname === '/api/dev' || pathname.startsWith('/api/dev/')) return true;
  if (pathname.startsWith('/css/') || pathname.startsWith('/js/')) return true;
  if (pathname === '/favicon.ico') return true;
  return false;
}

async function isOffline() {
  const base = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!base || !key) return false;

  try {
    const res = await fetch(`${base}/rest/v1/site_settings?key=eq.offline&select=value`, {
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        Accept: 'application/json',
      },
      cache: 'no-store',
    });
    if (!res.ok) return false;
    const rows = await res.json();
    return Array.isArray(rows) && rows[0] && rows[0].value && rows[0].value.enabled === true;
  } catch {
    return false; // database unreachable → stay online rather than cause an outage
  }
}

module.exports = async function proxy(request) {
  const url = new URL(request.url);
  if (isPrivatePath(url.pathname)) return next();

  if (!(await isOffline())) return next();

  const wantsJson =
    url.pathname.startsWith('/api/') ||
    (request.headers.get('accept') || '').includes('application/json');

  return new Response(request.method === 'HEAD' ? null : (wantsJson ? OFFLINE_JSON : OFFLINE_HTML), {
    status: 503,
    headers: {
      'Content-Type': wantsJson ? 'application/json; charset=utf-8' : 'text/html; charset=utf-8',
      'Cache-Control': 'no-store, max-age=0',
      'Retry-After': '60',
      'X-Robots-Tag': 'noindex, nofollow',
    },
  });
};
