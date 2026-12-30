const { admin, getUser } = require('./_lib/db');
const { send, method, clean, ip } = require('./_lib/http');

module.exports = async (req, res) => {
  if (!method(req, res, ['GET', 'POST', 'DELETE'])) return;
  const user = await getUser(req);
  if (!user) return send(res, 401, { error: 'Sign in to reserve a part' });
  const db = admin();

  if (req.method === 'GET') {
    const { data, error } = await db
      .from('reservations')
      .select('*, parts(part_name, vehicle, area, price, contact)')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(100);
    if (error) return send(res, 500, { error: error.message });
    return send(res, 200, { reservations: data || [] });
  }

  if (req.method === 'POST') {
    const part_id = clean((req.body || {}).part_id, 40);
    if (!/^[0-9a-f-]{36}$/i.test(part_id)) return send(res, 400, { error: 'Invalid listing id' });

    const { data: part, error: findError } = await db
      .from('parts').select('id,status').eq('id', part_id).single();
    if (findError || !part) return send(res, 404, { error: 'Listing not found' });
    if (part.status !== 'active') return send(res, 409, { error: 'Already reserved by someone' });

    // Buyer IP is stored so the private console can show who reserved the part.
    const { data, error } = await db
      .from('reservations')
      .insert({ part_id, user_id: user.id, status: 'active', buyer_ip: ip(req) })
      .select().single();
    if (error) {
      if (error.code === '23505') return send(res, 409, { error: 'You already reserved this part' });
      return send(res, 500, { error: error.message });
    }
    await db.from('parts').update({ status: 'reserved' }).eq('id', part_id);
    return send(res, 201, { reservation: data });
  }

  // DELETE ?part_id=... — cancel your reservation, part becomes available again
  const part_id = clean(req.query.part_id, 40);
  if (!/^[0-9a-f-]{36}$/i.test(part_id)) return send(res, 400, { error: 'Invalid listing id' });
  const { error } = await db
    .from('reservations').delete().eq('part_id', part_id).eq('user_id', user.id);
  if (error) return send(res, 500, { error: error.message });
  await db.from('parts').update({ status: 'active' }).eq('id', part_id).eq('status', 'reserved');
  send(res, 200, { cancelled: part_id });
};
