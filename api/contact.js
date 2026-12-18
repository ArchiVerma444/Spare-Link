const { admin } = require('./_lib/db');
const { send, method, clean, ip } = require('./_lib/http');

module.exports = async (req, res) => {
  if (!method(req, res, ['POST'])) return;
  const body = req.body || {};
  const name = clean(body.name, 120);
  const email = clean(body.email, 160);
  const topic = clean(body.topic, 120);
  const message = clean(body.message, 4000);

  if (!name || !message) return send(res, 400, { error: 'Name and message are required' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return send(res, 400, { error: 'Enter a valid email address' });
  }

  try {
    const { error } = await admin().from('contact_messages').insert({
      name, email, topic, message, ip: ip(req),
    });
    if (error) throw error;
    send(res, 201, { received: true });
  } catch (err) {
    send(res, 500, { error: err.message });
  }
};
