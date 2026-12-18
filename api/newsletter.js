const { admin } = require('./_lib/db');
const { send, method, clean } = require('./_lib/http');

module.exports = async (req, res) => {
  if (!method(req, res, ['POST'])) return;
  const email = clean((req.body || {}).email, 160).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return send(res, 400, { error: 'Enter a valid email address' });
  }
  try {
    const { error } = await admin()
      .from('newsletter_subscribers')
      .upsert({ email }, { onConflict: 'email' });
    if (error) throw error;
    send(res, 201, { subscribed: true });
  } catch (err) {
    send(res, 500, { error: err.message });
  }
};
