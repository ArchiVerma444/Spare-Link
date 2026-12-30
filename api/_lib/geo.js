// IP normalisation + best-effort geolocation for visitor/account maps.
// Prefers Vercel's built-in geo headers; falls back to keyless HTTPS lookups.

function normalizeIp(value) {
  if (typeof value !== 'string') return '';
  let s = value.trim();
  if (s.startsWith('::ffff:')) s = s.slice(7);
  if (s.startsWith('[') && s.includes(']')) s = s.slice(1, s.indexOf(']'));
  return s.slice(0, 100);
}

function isPublicIp(value) {
  const s = normalizeIp(value);
  if (!s || s === 'unknown' || s === '::1' || s === '0:0:0:0:0:0:0:1') return false;

  const v4 = s.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const p = v4.slice(1).map(Number);
    if (p.some((n) => n > 255)) return false;
    const [a, b] = p;
    if (a === 0 || a === 10 || a === 127) return false;
    if (a === 169 && b === 254) return false;
    if (a === 192 && b === 168) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 100 && b >= 64 && b <= 127) return false;
    if (a === 198 && (b === 18 || b === 19)) return false;
    return true;
  }

  if (s.includes(':')) {
    const lower = s.toLowerCase();
    if (lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80')) return false;
    return true; // public IPv6 (basic check, enough for a map)
  }
  return false;
}

function cleanText(value, max = 80) {
  if (typeof value !== 'string') return '';
  return value.trim().replace(/\s+/g, ' ').slice(0, max);
}

function countryName(value) {
  const raw = cleanText(value, 80);
  if (!raw) return '';
  if (/^[A-Z]{2}$/.test(raw)) {
    try {
      const name = new Intl.DisplayNames(['en'], { type: 'region' }).of(raw);
      if (name) return name;
    } catch { /* older runtime: keep the code */ }
  }
  return raw;
}

function normalizeGeo(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const lat = Number(raw.lat ?? raw.latitude);
  const lng = Number(raw.lng ?? raw.longitude ?? raw.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180 || (lat === 0 && lng === 0)) return null;
  return {
    lat: Number(lat.toFixed(4)),
    lng: Number(lng.toFixed(4)),
    country: countryName(raw.country) || null,
    region: cleanText(raw.region, 100) || null,
    city: cleanText(raw.city, 100) || null,
  };
}

// Vercel adds these headers to every request (city may be URL-encoded).
function geoFromHeaders(req) {
  const h = req.headers || {};
  const lat = Number.parseFloat(h['x-vercel-ip-latitude']);
  const lng = Number.parseFloat(h['x-vercel-ip-longitude']);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  let city = h['x-vercel-ip-city'] || '';
  try { city = decodeURIComponent(String(city)); } catch { /* keep raw */ }
  return normalizeGeo({
    lat, lng, city,
    region: h['x-vercel-ip-country-region'] || '',
    country: h['x-vercel-ip-country'] || '',
  });
}

async function getJson(url) {
  const res = await fetch(url, {
    headers: { Accept: 'application/json', 'User-Agent': 'Link/1.0 (site console)' },
    signal: AbortSignal.timeout(2500),
  });
  if (!res.ok) throw new Error(`Geo lookup failed (${res.status})`);
  return res.json();
}

// Keyless HTTPS providers, tried in order. Only called when Vercel's geo
// headers are missing (for example during `vercel dev`) and the IP is public.
async function lookupGeo(ip) {
  const clean = normalizeIp(ip);
  if (!isPublicIp(clean)) return null;

  try {
    const d = await getJson(`https://ipwho.is/${encodeURIComponent(clean)}`);
    if (d && d.success !== false) {
      const g = normalizeGeo({ lat: d.latitude, lng: d.longitude, city: d.city, region: d.region, country: d.country });
      if (g) return g;
    }
  } catch { /* try next provider */ }

  try {
    const d = await getJson(`https://ipapi.co/${encodeURIComponent(clean)}/json/`);
    if (d && !d.error) {
      const g = normalizeGeo({ lat: d.latitude, lng: d.longitude, city: d.city, region: d.region, country: d.country_name });
      if (g) return g;
    }
  } catch { /* no location available */ }

  return null;
}

function geoJson(geo) {
  if (!geo) return null;
  return {
    country: geo.country || null,
    region: geo.region || null,
    city: geo.city || null,
    lat: geo.lat,
    lng: geo.lng,
  };
}

module.exports = { normalizeIp, isPublicIp, normalizeGeo, geoFromHeaders, lookupGeo, geoJson };
