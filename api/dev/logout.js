const { clearCookie } = require('../_lib/dev');
const { send, method } = require('../_lib/http');

module.exports = async (req, res) => {
  if (!method(req, res, ['POST'])) return;
  res.setHeader('Set-Cookie', clearCookie());
  send(res, 200, { ok: true });
};
