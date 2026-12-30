/* Site theme sync + availability guard.
   - Applies the chosen theme before first paint (cached, then synced from /api/site).
   - Keeps every open tab in step through BroadcastChannel + storage events.
   - If the site is switched off server-side, /api/site answers 503 and any open
     page is replaced by a neutral "temporarily unavailable" screen. When the
     site comes back, the tab reloads itself. */
(function () {
  var THEMES = ['main', 'paper', 'matte', 'glass', 'oled', 'ember'];
  var STORAGE_KEY = 'link_site_theme';
  var root = document.documentElement;
  var current = null;
  var down = false;
  var syncing = false;
  var downPoll = null;

  function valid(name) { return THEMES.indexOf(name) !== -1; }

  function apply(name) {
    if (!valid(name)) name = 'main';
    if (name === current) return;
    current = name;
    root.setAttribute('data-theme', name);
    root.style.colorScheme = name === 'paper' ? 'light' : 'dark';
    try { localStorage.setItem(STORAGE_KEY, name); } catch (_) {}
  }

  // Instant apply from this browser's last known theme (prevents theme flash).
  try {
    var cached = localStorage.getItem(STORAGE_KEY);
    if (valid(cached)) apply(cached);
  } catch (_) {}
  if (!current) {
    current = 'main';
    root.setAttribute('data-theme', 'main');
    root.style.colorScheme = 'dark';
  }

  var DOWN_HTML =
    '<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">' +
    '<meta name="robots" content="noindex,nofollow"><title>Link — temporarily unavailable</title><style>' +
    '*{box-sizing:border-box;margin:0;padding:0}html,body{height:100%}' +
    'body{display:grid;place-items:center;background:#050c0d;color:#e6ebec;text-align:center;padding:24px;' +
    'font-family:Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}' +
    '.bar{width:52px;height:3px;background:#5eff88;margin:0 auto 26px;border-radius:2px}' +
    '.logo{font-size:32px;font-weight:500;letter-spacing:-.05em}.logo span{color:#5eff88}' +
    'h1{margin-top:26px;font-size:clamp(26px,5vw,40px);font-weight:300;letter-spacing:-.04em}' +
    'p{margin-top:14px;color:#9baeb1;font-size:15px;font-weight:300}' +
    '</style></head><body><div><div class="bar"></div><div class="logo">link<span>.</span></div>' +
    '<h1>Link is temporarily unavailable.</h1><p>Please check back shortly.</p></div></body>';

  async function checkAlive() {
    try {
      var res = await fetch('/api/site', { cache: 'no-store', headers: { Accept: 'application/json' } });
      if (res.ok) window.location.reload();
    } catch (_) {}
  }

  function paintDownDom() {
    root.setAttribute('data-theme', 'main');
    root.style.colorScheme = 'dark';
    try { root.innerHTML = DOWN_HTML; } catch (_) {}
  }

  function showDown() {
    if (down) return;
    down = true;
    // If this fires while the HTML parser is still running, wait until the
    // document is parsed before replacing it.
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', paintDownDom, { once: true });
    } else {
      paintDownDom();
    }
    if (!downPoll) downPoll = setInterval(checkAlive, 4000);
  }

  async function sync() {
    if (down) { checkAlive(); return; }
    if (syncing) return;
    syncing = true;
    try {
      var res = await fetch('/api/site', { cache: 'no-store', headers: { Accept: 'application/json' } });
      if (res.status === 503) { showDown(); return; }
      if (!res.ok) return;
      var data = await res.json();
      if (data && valid(data.theme)) apply(data.theme);
    } catch (_) {
      // Offline network or transient error: leave the current page as it is.
    } finally {
      syncing = false;
    }
  }

  // Same-browser tabs apply a theme change immediately (BroadcastChannel).
  if ('BroadcastChannel' in window) {
    try {
      var channel = new BroadcastChannel('link-site');
      channel.onmessage = function (ev) {
        var msg = ev.data || {};
        if (msg.type === 'theme' && valid(msg.theme)) apply(msg.theme);
        if (msg.type === 'power') {
          if (msg.offline === true) showDown();
          else if (down) window.location.reload();
        }
      };
    } catch (_) {}
  }

  // Other tabs of the same origin (fallback if BroadcastChannel is unavailable).
  window.addEventListener('storage', function (ev) {
    if (ev.key === STORAGE_KEY && valid(ev.newValue)) apply(ev.newValue);
  });

  // Start fetching the server theme immediately; poll while visible.
  sync();
  setInterval(function () { if (!document.hidden) sync(); }, 8000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) sync(); });
  window.addEventListener('online', sync);

  window.LinkTheme = {
    themes: THEMES.slice(),
    apply: apply,
    sync: sync,
  };
})();
