const { admin } = require('../_lib/db');
const { isAuthed } = require('../_lib/dev');
const { send, method } = require('../_lib/http');

const THEMES = ['main', 'paper', 'matte', 'glass', 'oled', 'ember'];
const ONLINE_WINDOW_MS = 2 * 60 * 1000;   // signed-in heartbeat window
const ACTIVE_WINDOW_MS = 5 * 60 * 1000;   // "active visitor" window
const PAGE_SIZE = 1000;                   // Supabase/PostgREST page size

// Read every page (no 100-row / 1000-row cap) from a query builder factory.
async function fetchAll(build, pageSize = PAGE_SIZE) {
  const rows = [];
  for (let from = 0; from <= 200000; from += pageSize) {
    const { data, error } = await build().range(from, from + pageSize - 1);
    if (error) throw error;
    const batch = data || [];
    rows.push(...batch);
    if (batch.length < pageSize) break;
  }
  return rows;
}

// Page through every account in Supabase Auth, not just the first page.
async function listAllUsers(db) {
  const users = [];
  for (let page = 1; page <= 100; page += 1) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: PAGE_SIZE });
    if (error) throw error;
    const batch = data?.users || [];
    users.push(...batch);
    if (batch.length < PAGE_SIZE) break;
  }
  return users;
}

function num(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function geoOf(row) {
  if (!row) return null;
  const lat = num(row.lat);
  const lng = num(row.lng);
  if (lat === null || lng === null) return null;
  return {
    lat, lng,
    city: row.city || null,
    region: row.region || null,
    country: row.country || null,
  };
}

function displayName(user) {
  const meta = user.user_metadata || {};
  const email = user.email || '';
  const full = meta.full_name || meta.name || '';
  if (typeof full === 'string' && full.trim()) return full.trim().slice(0, 120);
  if (email) return email.split('@')[0].slice(0, 120);
  return 'Google user';
}

function avatarOf(user) {
  const meta = user.user_metadata || {};
  const raw = meta.avatar_url || meta.picture || '';
  return typeof raw === 'string' && /^https?:\/\//i.test(raw) ? raw.slice(0, 600) : '';
}

function shapeAccount(user, presence, now) {
  const meta = user.user_metadata || {};
  const providers = Array.isArray(user.app_metadata?.providers) ? user.app_metadata.providers : [];
  const provider = user.app_metadata?.provider || providers[0] || 'google';
  const lastSeen = presence?.last_seen ? new Date(presence.last_seen).getTime() : 0;
  const online = !!(presence && presence.online === true && lastSeen && now - lastSeen < ONLINE_WINDOW_MS);
  return {
    id: user.id,
    email: user.email || '',
    name: displayName(user),
    avatar_url: avatarOf(user),
    provider,
    email_confirmed: !!(user.email_confirmed_at || user.confirmed_at),
    created_at: user.created_at || null,
    last_sign_in_at: user.last_sign_in_at || null,
    online,
    presence: presence ? {
      last_seen: presence.last_seen || null,
      first_seen: presence.first_seen || null,
      last_path: presence.last_path || null,
      online: presence.online === true,
      ip: presence.ip || null,
      geo: geoOf(presence),
    } : null,
  };
}

// GET /api/dev/overview — every real row the console shows. Password-protected.
module.exports = async (req, res) => {
  if (!method(req, res, ['GET'])) return;
  if (!isAuthed(req)) return send(res, 401, { error: 'Console login required' });

  try {
    const db = admin();
    const [visitors, presence, parts, reservations, messages, subscribers, accountsRaw, settingsRows] = await Promise.all([
      fetchAll(() => db.from('visitors').select('*').order('last_seen', { ascending: false }).order('ip', { ascending: true })),
      fetchAll(() => db.from('user_presence').select('*')),
      fetchAll(() => db.from('parts').select('*').order('created_at', { ascending: false }).order('id', { ascending: true })),
      fetchAll(() => db.from('reservations').select('*').order('created_at', { ascending: false }).order('id', { ascending: true })),
      fetchAll(() => db.from('contact_messages').select('*').order('created_at', { ascending: false }).order('id', { ascending: true })),
      db.from('newsletter_subscribers').select('id', { count: 'exact', head: true }),
      listAllUsers(db),
      fetchAll(() => db.from('site_settings').select('*')),
    ]);
    if (subscribers.error) throw subscribers.error;

    const now = Date.now();
    const settings = {};
    for (const row of settingsRows) settings[row.key] = row.value || {};

    const theme = THEMES.includes(settings.theme?.name) ? settings.theme.name : 'main';
    const offline = {
      enabled: settings.offline?.enabled === true,
      updated_at: settings.offline?.updated_at || null,
    };

    const presenceByUser = new Map(presence.map((p) => [p.user_id, p]));
    const accounts = accountsRaw.map((u) => shapeAccount(u, presenceByUser.get(u.id), now));
    accounts.sort((a, b) => {
      if (a.online !== b.online) return a.online ? -1 : 1;
      const ta = new Date(a.presence?.last_seen || a.last_sign_in_at || a.created_at || 0).getTime();
      const tb = new Date(b.presence?.last_seen || b.last_sign_in_at || b.created_at || 0).getTime();
      return tb - ta;
    });
    const accountById = new Map(accounts.map((a) => [a.id, a]));
    const visitorByIp = new Map(visitors.map((v) => [v.ip, v]));

    // Active reservation(s) per part.
    const activeByPart = new Map();
    for (const r of reservations) {
      if (r.status !== 'active') continue;
      if (!activeByPart.has(r.part_id)) activeByPart.set(r.part_id, []);
      activeByPart.get(r.part_id).push(r);
    }

    function shapeBuyer(r) {
      const a = accountById.get(r.user_id);
      const v = r.buyer_ip ? visitorByIp.get(r.buyer_ip) : null;
      return {
        reservation_id: r.id,
        user_id: r.user_id,
        created_at: r.created_at,
        status: r.status,
        name: a?.name || 'Unknown account',
        email: a?.email || '',
        avatar_url: a?.avatar_url || '',
        online: !!a?.online,
        ip: r.buyer_ip || null,
        geo: geoOf(v),
      };
    }

    const shapedParts = parts.map((p) => {
      const seller = accountById.get(p.user_id);
      const sellerVisitor = p.seller_ip ? visitorByIp.get(p.seller_ip) : null;
      return {
        id: p.id,
        user_id: p.user_id,
        part_name: p.part_name,
        vehicle: p.vehicle,
        condition: p.condition,
        price: num(p.price) ?? 0,
        area: p.area,
        contact: p.contact,
        notes: p.notes || '',
        photo_url: p.photo_url || null,
        status: p.status,
        created_at: p.created_at,
        seller: {
          id: p.user_id,
          name: seller?.name || 'Unknown account',
          email: seller?.email || '',
          avatar_url: seller?.avatar_url || '',
          online: !!seller?.online,
          contact: p.contact || '',
          area: p.area || '',
          ip: p.seller_ip || null,
          geo: geoOf(sellerVisitor),
        },
        buyers: (activeByPart.get(p.id) || []).map(shapeBuyer),
      };
    });

    const totalVisits = visitors.reduce((sum, v) => sum + (Number(v.visit_count) || 0), 0);
    const onlineVisitors = visitors.filter((v) => {
      const t = v.last_seen ? new Date(v.last_seen).getTime() : 0;
      return t && now - t < ACTIVE_WINDOW_MS;
    }).length;

    const stats = {
      totalVisits,
      uniqueVisitors: visitors.length,
      activeVisitors: onlineVisitors,
      totalAccounts: accounts.length,
      onlineAccounts: accounts.filter((a) => a.online).length,
      totalParts: parts.length,
      onShelf: parts.filter((p) => p.status === 'active').length,
      reserved: parts.filter((p) => p.status === 'reserved').length,
      collected: parts.filter((p) => p.status === 'collected').length,
      messages: messages.length,
      subscribers: subscribers.count || 0,
    };

    send(res, 200, {
      now: new Date(now).toISOString(),
      settings: { theme, offline },
      stats,
      visitors,
      accounts,
      parts: shapedParts,
      messages,
    });
  } catch (err) {
    send(res, 500, { error: err.message });
  }
};
