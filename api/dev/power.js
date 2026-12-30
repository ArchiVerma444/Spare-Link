const { admin } = require('../_lib/db');
const { isAuthed } = require('../_lib/dev');
const { send, method } = require('../_lib/http');

// POST /api/dev/power { offline: true|false } — the real site-wide kill switch.
// proxy.js checks this row before every public page/API request and returns 503
// while it is true. Only an authenticated console session can flip it back.
module.exports = async (req, res) => {
  if (!method(req, res, ['POST'])) return;
  if (!isAuthed(req)) return send(res, 401, { error: 'Console login required' });

  const offline = req.body && req.body.offline;
  if (typeof offline !== 'boolean') {
    return send(res, 400, { error: 'Send { "offline": true } or { "offline": false }' });
  }

  try {
    const now = new Date().toISOString();
    const { error } = await admin()
      .from('site_settings')
      .upsert({ key: 'offline', value: { enabled: offline, updated_at: now }, updated_at: now }, { onConflict: 'key' });
    if (error) throw error;
    send(res, 200, { offline, updated_at: now });
  } catch (err) {
    send(res, 500, { error: err.message });
  }
};
