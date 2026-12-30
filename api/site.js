const { admin } = require('./_lib/db');
const { send, method } = require('./_lib/http');

const THEMES = ['main', 'paper', 'matte', 'glass', 'oled', 'ember'];

// GET /api/site — the current public site theme. No secrets, no switch state.
// If the settings table is missing or unreachable, the site keeps its default.
module.exports = async (req, res) => {
  if (!method(req, res, ['GET'])) return;
  let theme = 'main';
  try {
    const { data, error } = await admin()
      .from('site_settings')
      .select('value')
      .eq('key', 'theme')
      .maybeSingle();
    if (!error && data && data.value && THEMES.includes(data.value.name)) {
      theme = data.value.name;
    }
  } catch { /* keep default */ }
  send(res, 200, { theme });
};
