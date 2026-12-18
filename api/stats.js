const { admin } = require('./_lib/db');
const { send, method } = require('./_lib/http');

// Live public counters. Every number comes straight from Postgres.
module.exports = async (req, res) => {
  if (!method(req, res, ['GET'])) return;
  try {
    const db = admin();
    const [parts, reservations, areas] = await Promise.all([
      db.from('parts').select('id', { count: 'exact', head: true }).eq('status', 'active'),
      db.from('reservations').select('id', { count: 'exact', head: true }),
      db.from('parts').select('area').eq('status', 'active'),
    ]);
    if (parts.error) throw parts.error;
    if (reservations.error) throw reservations.error;
    if (areas.error) throw areas.error;
    const uniqueAreas = new Set((areas.data || []).map((r) => r.area).filter(Boolean));
    send(res, 200, {
      parts: parts.count || 0,
      reservations: reservations.count || 0,
      areas: uniqueAreas.size,
    });
  } catch (err) {
    send(res, 500, { error: err.message });
  }
};
