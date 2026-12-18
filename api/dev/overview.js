const { admin } = require('../_lib/db');
const { isAuthed } = require('../_lib/dev');
const { send, method } = require('../_lib/http');

// Console data — only real rows from your database, behind the console password.
module.exports = async (req, res) => {
  if (!method(req, res, ['GET'])) return;
  if (!isAuthed(req)) return send(res, 401, { error: 'Console login required' });

  try {
    const db = admin();
    const [events, parts, messages, reservations, subscribers] = await Promise.all([
      db.from('site_events').select('*').order('created_at', { ascending: false }).limit(100),
      db.from('parts').select('*').order('created_at', { ascending: false }).limit(100),
      db.from('contact_messages').select('*').order('created_at', { ascending: false }).limit(50),
      db.from('reservations').select('*, parts(part_name, vehicle)').order('created_at', { ascending: false }).limit(50),
      db.from('newsletter_subscribers').select('id', { count: 'exact', head: true }),
    ]);
    for (const r of [events, parts, messages, reservations, subscribers]) {
      if (r.error) throw r.error;
    }
    send(res, 200, {
      events: events.data || [],
      parts: parts.data || [],
      messages: messages.data || [],
      reservations: reservations.data || [],
      subscribers: subscribers.count || 0,
    });
  } catch (err) {
    send(res, 500, { error: err.message });
  }
};
