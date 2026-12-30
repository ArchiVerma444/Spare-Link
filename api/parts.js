const { admin, getUser } = require('./_lib/db');
const { send, method, clean, ip } = require('./_lib/http');

const CONDITIONS = ['New', 'Used', 'Refurbished'];

module.exports = async (req, res) => {
  if (!method(req, res, ['GET', 'POST'])) return;
  const db = admin();

  if (req.method === 'GET') {
    const { q = '', area = '', condition = '', mine } = req.query;
    try {
      let query = db.from('parts').select('*').order('created_at', { ascending: false }).limit(100);

      if (mine === '1') {
        const user = await getUser(req);
        if (!user) return send(res, 401, { error: 'Sign in required' });
        query = query.eq('user_id', user.id);
      } else {
        query = query.eq('status', 'active');
      }

      if (area) query = query.eq('area', clean(area, 80));
      if (condition && CONDITIONS.includes(condition)) query = query.eq('condition', condition);

      const term = clean(q, 120).replace(/[%(),]/g, '');
      if (term) {
        query = query.or(
          `part_name.ilike.%${term}%,vehicle.ilike.%${term}%,notes.ilike.%${term}%`
        );
      }

      const { data, error } = await query;
      if (error) throw error;
      send(res, 200, { parts: data || [] });
    } catch (err) {
      send(res, 500, { error: err.message });
    }
    return;
  }

  // POST — create a listing (signed-in users only). Seller IP is stored so the
  // private console can show who listed the part and where the request came from.
  const user = await getUser(req);
  if (!user) return send(res, 401, { error: 'Sign in to publish a listing' });

  const body = req.body || {};
  const part_name = clean(body.part_name, 140);
  const vehicle = clean(body.vehicle, 140);
  const condition = CONDITIONS.includes(body.condition) ? body.condition : 'Used';
  const price = Number(body.price);
  const area = clean(body.area, 80);
  const contact = clean(body.contact, 140);
  const notes = clean(body.notes, 1500);
  const photo_url = clean(body.photo_url, 400) || null;

  if (!part_name || !vehicle || !area || !contact) {
    return send(res, 400, { error: 'Part name, vehicle, area and contact are required' });
  }
  if (!Number.isFinite(price) || price < 0 || price > 10000000) {
    return send(res, 400, { error: 'Enter a valid price' });
  }

  try {
    const { data, error } = await db
      .from('parts')
      .insert({
        user_id: user.id,
        part_name, vehicle, condition, price, area, contact, notes, photo_url,
        status: 'active',
        seller_ip: ip(req),
      })
      .select()
      .single();
    if (error) throw error;
    send(res, 201, { part: data });
  } catch (err) {
    send(res, 500, { error: err.message });
  }
};
