const { admin } = require('../_lib/db');
const { isAuthed } = require('../_lib/dev');
const { send, method } = require('../_lib/http');

const THEMES = ['main', 'paper', 'matte', 'glass', 'oled', 'ember'];

// POST /api/dev/theme { theme } — saves the default site theme for everyone.
// The public site reads it from GET /api/site and applies it live.
module.exports = async (req, res) => {
  if (!method(req, res, ['POST'])) return;
  if (!isAuthed(req)) return send(res, 401, { error: 'Console login required' });

  const theme = req.body && req.body.theme;
  if (!THEMES.includes(theme)) {
    return send(res, 400, { error: 'Unknown theme' });
  }

  try {
    const now = new Date().toISOString();
    const { error } = await admin()
      .from('site_settings')
      .upsert({ key: 'theme', value: { name: theme, updated_at: now }, updated_at: now }, { onConflict: 'key' });
    if (error) throw error;
    send(res, 200, { theme, updated_at: now });
  } catch (err) {
    send(res, 500, { error: err.message });
  }
};
