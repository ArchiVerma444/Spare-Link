const { admin, getUser } = require('../_lib/db');
const { send, method } = require('../_lib/http');

// DELETE /api/parts/:id — removes your own listing.
module.exports = async (req, res) => {
  if (!method(req, res, ['DELETE'])) return;
  const user = await getUser(req);
  if (!user) return send(res, 401, { error: 'Sign in required' });

  const { id } = req.query;
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return send(res, 400, { error: 'Invalid listing id' });

  try {
    const { data, error } = await admin()
      .from('parts')
      .delete()
      .eq('id', id)
      .eq('user_id', user.id)
      .select('id');
    if (error) throw error;
    if (!data || !data.length) return send(res, 404, { error: 'Listing not found or not yours' });
    send(res, 200, { deleted: id });
  } catch (err) {
    send(res, 500, { error: err.message });
  }
};
