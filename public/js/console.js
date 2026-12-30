/* Link — private console. Talks only to /api/dev/* and renders real database rows. */
(function () {
  'use strict';

  var THEMES = [
    { id: 'main',  name: 'Main',  desc: 'Deep green · bright accent',   bg: '#0b191b', panel: '#0e1f22', accent: '#5eff88' },
    { id: 'paper', name: 'Paper', desc: 'Warm light · ink & forest',    bg: '#f1ede2', panel: '#f8f5ec', accent: '#147a3d' },
    { id: 'matte', name: 'Matte', desc: 'Soft charcoal · quiet sage',   bg: '#171a18', panel: '#1d211f', accent: '#b7d6a4' },
    { id: 'glass', name: 'Glass', desc: 'Frosted navy · ice accent',    bg: '#07121c', panel: '#12243a', accent: '#7fe3ff' },
    { id: 'oled',  name: 'OLED',  desc: 'True black · high contrast',   bg: '#000000', panel: '#0b0b0b', accent: '#5eff88' },
    { id: 'ember', name: 'Ember', desc: 'Aubergine night · amber',      bg: '#15101a', panel: '#1c1522', accent: '#ffb86b' }
  ];

  var NAGPUR = [21.1458, 79.0882];
  var ONLINE_MS = 2 * 60 * 1000;
  var DEFAULT_LOGIN_NOTE = '10 attempts per 10 minutes per IP. Session lasts 12 hours.';

  var state = {
    overview: null,
    theme: 'main',
    offline: false,
    shelfFilter: 'current',
    loading: false,
    themeSaving: false,
    powerBusy: false,
    pendingPower: null,
    map: null,
    markerLayer: null,
    mapFitKey: '',
    loginMap: null,
    blackout: false,
    titleBeforeBlackout: 'Console',
    toastTimer: null,
    channel: null
  };

  function $(id) { return document.getElementById(id); }

  /* ---------------------------------------------------------------- helpers */
  function esc(value) {
    return String(value ?? '').replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function fmtInt(n) {
    return Math.round(Number(n) || 0).toLocaleString('en-IN');
  }

  function formatPrice(n) {
    return '₹' + (Number(n) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
  }

  function toDate(value) {
    if (!value) return null;
    var d = new Date(value);
    return isNaN(d.getTime()) ? null : d;
  }

  function fmtDate(value) {
    var d = toDate(value);
    if (!d) return '—';
    return d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  function fmtDateShort(value) {
    var d = toDate(value);
    if (!d) return '—';
    return d.toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
  }

  function timeAgo(value) {
    var d = toDate(value);
    if (!d) return '—';
    var diff = Date.now() - d.getTime();
    if (diff < 0) diff = 0;
    var sec = Math.floor(diff / 1000);
    if (sec < 10) return 'just now';
    if (sec < 60) return sec + 's ago';
    var min = Math.floor(sec / 60);
    if (min < 60) return min + 'm ago';
    var hr = Math.floor(min / 60);
    if (hr < 24) return hr + 'h ago';
    var days = Math.floor(hr / 24);
    if (days < 30) return days + 'd ago';
    return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  function agoHtml(value) {
    if (!toDate(value)) return '<span class="muted">Never</span>';
    return '<span class="nowrap">' + esc(timeAgo(value)) + '</span><span class="abs-time">' + esc(fmtDateShort(value)) + '</span>';
  }

  function absHtml(value) {
    var d = toDate(value);
    if (!d) return '<span class="muted">—</span>';
    return '<span title="' + esc(fmtDate(value)) + '">' + esc(fmtDateShort(value)) + '</span>';
  }

  function numOrNull(value) {
    if (value === null || value === undefined || value === '') return null;
    var n = Number(value);
    return isFinite(n) ? n : null;
  }

  function geoOfRow(row) {
    if (!row) return null;
    var lat = numOrNull(row.lat);
    var lng = numOrNull(row.lng);
    if (lat === null || lng === null) return null;
    return { lat: lat, lng: lng, city: row.city || null, region: row.region || null, country: row.country || null };
  }

  function geoLabel(geo) {
    if (!geo) return '';
    var parts = [geo.city, geo.region, geo.country].filter(Boolean);
    return parts.filter(function (x, i) { return parts.indexOf(x) === i; }).join(', ');
  }

  function initials(name, email) {
    var source = String(name || '').trim();
    var letters = '';
    if (source) {
      var words = source.split(/\s+/).filter(Boolean);
      letters = words.slice(0, 2).map(function (w) { return w.charAt(0); }).join('');
    }
    if (!letters && email) letters = String(email).trim().slice(0, 2);
    return (letters || '?').toUpperCase();
  }

  function safeAvatar(url) {
    return typeof url === 'string' && /^https?:\/\//i.test(url) ? url : '';
  }

  function avatarHtml(person, size) {
    var url = safeAvatar(person && person.avatar_url);
    return '<span class="avatar ' + (size || '') + '">' +
      '<span class="avatar-fallback">' + esc(initials(person && person.name, person && person.email)) + '</span>' +
      (url ? '<img src="' + esc(url) + '" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">' : '') +
      '</span>';
  }

  function shortUa(ua) {
    if (!ua) return '—';
    var browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
    var os = /Android/.test(ua) ? 'Android' : /iPhone|iPad|iPod/.test(ua) ? 'iOS' : /Windows/.test(ua) ? 'Windows' : /Mac OS X|Macintosh/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : '';
    return os ? browser + ' · ' + os : browser;
  }

  function setLoginNote(text, isError) {
    var el = $('loginNote');
    if (!el) return;
    el.textContent = text;
    el.className = 'form-note' + (isError ? ' error' : '');
  }

  function toast(message, isError) {
    var el = $('toast');
    if (!el) return;
    el.textContent = message;
    el.className = 'toast show' + (isError ? ' error' : '');
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(function () { el.className = 'toast' + (isError ? ' error' : ''); }, 4600);
  }

  function broadcast(message) {
    try {
      if (!('BroadcastChannel' in window)) return;
      if (!state.channel) state.channel = new BroadcastChannel('link-site');
      state.channel.postMessage(message);
    } catch (_) { /* ignore */ }
  }

  /* ------------------------------------------------------------- theme menu */
  function themeById(id) {
    for (var i = 0; i < THEMES.length; i += 1) if (THEMES[i].id === id) return THEMES[i];
    return THEMES[0];
  }

  function buildThemeMenu() {
    var list = $('themeList');
    if (!list) return;
    list.innerHTML = THEMES.map(function (t) {
      return '<button type="button" class="theme-opt" role="menuitemradio" aria-checked="false" data-theme="' + t.id + '"' +
        ' style="--sw-bg:' + t.bg + ';--sw-panel:' + t.panel + ';--sw-accent:' + t.accent + '">' +
        '<span class="theme-swatch" aria-hidden="true"><i></i><b></b></span>' +
        '<span><span class="t-name">' + esc(t.name) + '</span><span class="t-desc">' + esc(t.desc) + '</span></span>' +
        '<svg class="theme-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>' +
        '</button>';
    }).join('');
  }

  function updateThemeUI() {
    var t = themeById(state.theme);
    var cur = $('themeCurrent');
    if (cur) cur.textContent = t.name;
    document.querySelectorAll('.theme-opt').forEach(function (btn) {
      var on = btn.getAttribute('data-theme') === state.theme;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-checked', on ? 'true' : 'false');
    });
  }

  function setThemeOptionsDisabled(disabled) {
    document.querySelectorAll('.theme-opt').forEach(function (btn) { btn.disabled = disabled; });
  }

  function openThemeMenu() {
    $('themePop').hidden = false;
    $('themeBtn').setAttribute('aria-expanded', 'true');
  }

  function closeThemeMenu() {
    var pop = $('themePop');
    if (!pop || pop.hidden) return;
    pop.hidden = true;
    $('themeBtn').setAttribute('aria-expanded', 'false');
  }

  async function saveTheme(theme) {
    if (state.themeSaving) return;
    if (theme === state.theme) { closeThemeMenu(); return; }
    state.themeSaving = true;
    setThemeOptionsDisabled(true);
    try {
      var res = await fetch('/api/dev/theme', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ theme: theme })
      });
      var data = await res.json().catch(function () { return {}; });
      if (res.status === 401) {
        handleSessionLost();
        return;
      }
      if (!res.ok) throw new Error(data.error || 'Could not save the theme');
      state.theme = data.theme || theme;
      if (state.overview && state.overview.settings) state.overview.settings.theme = state.theme;
      // Prime the local cache for new tabs on this browser, then tell open tabs.
      try { localStorage.setItem('link_site_theme', state.theme); } catch (_) {}
      broadcast({ type: 'theme', theme: state.theme });
      updateThemeUI();
      closeThemeMenu();
      toast('Site theme set to ' + themeById(state.theme).name + ' for everyone.');
    } catch (err) {
      toast(err.message, true);
    } finally {
      state.themeSaving = false;
      setThemeOptionsDisabled(false);
    }
  }

  /* ------------------------------------------------------------------ blackout */
  function setBlackout(on) {
    state.blackout = !!on;
    var veil = $('blackout');
    var root = $('consoleRoot');
    if (on) {
      state.titleBeforeBlackout = document.title && document.title.trim() ? document.title : 'Console';
      document.title = ' ';
      try { sessionStorage.setItem('link_dev_blackout', '1'); } catch (_) {}
      closeThemeMenu();
      closeModal();
      veil.hidden = false;
      root.hidden = true;
      document.body.classList.add('is-blacked');
    } else {
      veil.hidden = true;
      root.hidden = false;
      document.body.classList.remove('is-blacked');
      document.title = state.titleBeforeBlackout || 'Console';
      try { sessionStorage.removeItem('link_dev_blackout'); } catch (_) {}
      setTimeout(function () {
        if (state.map) { try { state.map.invalidateSize(); } catch (_) {} }
        if (state.loginMap) { try { state.loginMap.invalidateSize(); } catch (_) {} }
      }, 40);
    }
  }

  /* ------------------------------------------------------------------- modal */
  function openPowerModal(desiredOffline) {
    state.pendingPower = !!desiredOffline;
    var card = $('modalCard');
    card.classList.toggle('reboot', !desiredOffline);
    $('modalTitle').textContent = desiredOffline ? 'Take the site offline?' : 'Reboot the site?';
    $('modalText').textContent = desiredOffline
      ? 'Every public page and public API will return 503 immediately. Visitors get a plain “temporarily unavailable” screen. This console stays online — only this console can reboot the site.'
      : 'Public pages and APIs will start responding again immediately for every visitor.';
    var confirm = $('modalConfirm');
    confirm.textContent = desiredOffline ? 'Take site offline' : 'Reboot site';
    confirm.className = 'btn ' + (desiredOffline ? 'btn-danger' : 'btn-primary');
    confirm.disabled = false;
    $('confirmModal').hidden = false;
    setTimeout(function () { try { $('modalCancel').focus(); } catch (_) {} }, 20);
  }

  function closeModal() {
    var modal = $('confirmModal');
    if (modal) modal.hidden = true;
    state.pendingPower = null;
  }

  async function applyPower() {
    if (state.powerBusy || typeof state.pendingPower !== 'boolean') return;
    var desired = state.pendingPower;
    state.powerBusy = true;
    var btn = $('modalConfirm');
    var oldLabel = btn.textContent;
    btn.disabled = true;
    btn.textContent = desired ? 'Taking offline…' : 'Rebooting…';
    try {
      var res = await fetch('/api/dev/power', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ offline: desired })
      });
      var data = await res.json().catch(function () { return {}; });
      if (res.status === 401) {
        closeModal();
        handleSessionLost();
        return;
      }
      if (!res.ok) throw new Error(data.error || 'Could not change site power');
      state.offline = desired;
      if (state.overview && state.overview.settings) {
        state.overview.settings.offline = { enabled: desired, updated_at: data.updated_at || new Date().toISOString() };
      }
      closeModal();
      renderPower();
      renderStats();
      broadcast({ type: 'power', offline: desired });
      toast(desired
        ? 'Site is offline. Public pages and APIs now return 503. Use “Reboot site” to bring it back.'
        : 'Site rebooted. Public pages and APIs are live again.');
    } catch (err) {
      btn.disabled = false;
      btn.textContent = oldLabel;
      toast(err.message, true);
    } finally {
      state.powerBusy = false;
    }
  }

  /* -------------------------------------------------------------------- maps */
  function addConsoleTiles(map, container) {
    var providers = [
      {
        url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
        attribution: 'Esri, DeLorme, NAVTEQ', maxZoom: 16, dark: true
      },
      {
        url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
        attribution: '© OpenStreetMap contributors', maxZoom: 19, dark: false
      }
    ];
    var index = 0;
    var layer = null;
    function mount() {
      var p = providers[index];
      if (layer) map.removeLayer(layer);
      container.classList.toggle('console-light-tiles', !p.dark);
      var errors = 0;
      layer = L.tileLayer(p.url, { attribution: p.attribution, maxZoom: p.maxZoom });
      layer.on('tileerror', function () {
        errors += 1;
        if (errors >= 6 && index < providers.length - 1) {
          index += 1;
          mount();
        }
      });
      layer.addTo(map);
    }
    mount();
  }

  function initLoginMap() {
    if (state.loginMap || $('loginView').hidden || !window.L) return;
    var map = L.map('loginMap', {
      zoomControl: false,
      attributionControl: true,
      scrollWheelZoom: false,
      doubleClickZoom: false,
      minZoom: 2,
      maxZoom: 16
    }).setView(NAGPUR, 5);
    addConsoleTiles(map, $('loginMap'));
    state.loginMap = map;
    setTimeout(function () { try { map.invalidateSize(); } catch (_) {} }, 60);
  }

  function initAccessMap() {
    if (state.map || !window.L) return;
    var el = $('accessMap');
    var map = L.map(el, {
      zoomControl: false,
      attributionControl: true,
      minZoom: 2,
      maxZoom: 16,
      worldCopyJump: true,
      scrollWheelZoom: true
    }).setView(NAGPUR, 5);
    L.control.zoom({ position: 'topright' }).addTo(map);
    addConsoleTiles(map, el);
    state.map = map;
    state.markerLayer = L.layerGroup().addTo(map);
  }

  function jitterFor(key) {
    var h = 2166136261;
    for (var i = 0; i < key.length; i += 1) {
      h ^= key.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    var a = (((h >>> 0) % 1000) / 1000 - 0.5) * 0.05;
    var b = ((((h >>> 10) >>> 0) % 1000) / 1000 - 0.5) * 0.05;
    return [a, b];
  }

  function buildMapPoints() {
    var points = [];
    if (!state.overview) return points;

    (state.overview.visitors || []).forEach(function (v) {
      var geo = geoOfRow(v);
      if (!geo) return;
      var j = jitterFor('v:' + v.ip);
      points.push({
        key: 'v:' + v.ip, kind: 'visitor',
        lat: geo.lat + j[0], lng: geo.lng + j[1],
        ip: v.ip, visits: Number(v.visit_count) || 0, last_seen: v.last_seen,
        geo: { city: v.city || null, region: v.region || null, country: v.country || null }
      });
    });

    (state.overview.accounts || []).forEach(function (a) {
      var p = a.presence;
      if (!p || !p.geo) return;
      var lat = numOrNull(p.geo.lat), lng = numOrNull(p.geo.lng);
      if (lat === null || lng === null) return;
      var j = jitterFor('a:' + a.id);
      points.push({
        key: 'a:' + a.id, kind: 'account', online: !!a.online,
        lat: lat + j[0], lng: lng + j[1],
        name: a.name, email: a.email, avatar_url: a.avatar_url,
        ip: p.ip || null, last_seen: p.last_seen || null,
        geo: { city: p.geo.city || null, region: p.geo.region || null, country: p.geo.country || null }
      });
    });

    return points;
  }

  function popupHtml(p) {
    if (p.kind === 'account') {
      var img = safeAvatar(p.avatar_url)
        ? '<img src="' + esc(p.avatar_url) + '" alt="" referrerpolicy="no-referrer" onerror="this.remove()">'
        : '';
      return '<div class="map-pop">' +
        '<div class="pop-head">' + img + '<div class="pop-head-txt"><strong>' + esc(p.name) + '</strong>' +
        (p.email ? '<div class="pop-sub">' + esc(p.email) + '</div>' : '') + '</div></div>' +
        '<div class="pop-row"><span class="k">Status</span><span class="' + (p.online ? 'pop-good' : 'pop-off') + '">' + (p.online ? 'Online account' : 'Offline account') + '</span></div>' +
        '<div class="pop-row"><span class="k">Location</span><span>' + esc(geoLabel(p.geo) || 'Unknown location') + '</span></div>' +
        '<div class="pop-row"><span class="k">IP</span><code>' + esc(p.ip || 'not recorded') + '</code></div>' +
        '<div class="pop-row"><span class="k">Last seen</span><span>' + esc(timeAgo(p.last_seen)) + '</span></div>' +
        '</div>';
    }
    return '<div class="map-pop"><strong>Visitor</strong>' +
      '<div class="pop-sub">' + esc(geoLabel(p.geo) || 'Unknown location') + '</div>' +
      '<div class="pop-row"><span class="k">IP</span><code>' + esc(p.ip) + '</code></div>' +
      '<div class="pop-row"><span class="k">Visits</span><span>' + esc(fmtInt(p.visits)) + '</span></div>' +
      '<div class="pop-row"><span class="k">Last seen</span><span>' + esc(timeAgo(p.last_seen)) + '</span></div>' +
      '</div>';
  }

  function renderMap() {
    if (!state.overview) return;
    var points = buildMapPoints();
    var locatedVisitors = points.filter(function (p) { return p.kind === 'visitor'; }).length;
    var locatedAccounts = points.filter(function (p) { return p.kind === 'account'; }).length;
    var onlineLocated = points.filter(function (p) { return p.kind === 'account' && p.online; }).length;
    var totalVisitors = (state.overview.visitors || []).length;
    var totalAccounts = (state.overview.accounts || []).length;

    $('legendVisitors').textContent = fmtInt(locatedVisitors);
    $('legendAccounts').textContent = fmtInt(locatedAccounts);
    $('legendOnline').textContent = fmtInt(onlineLocated);
    $('navMapCount').textContent = fmtInt(points.length);
    $('mapEmpty').hidden = points.length > 0;

    if (!window.L) {
      $('mapMeta').textContent = 'Map library did not load. Counts above are still live.';
      return;
    }

    initAccessMap();
    if (!state.map) return;
    state.map.invalidateSize();

    // Keep whichever pin popup is open across the 15s refresh.
    var openKey = null;
    try {
      var openPopup = state.map._popup;
      if (openPopup && openPopup._source && openPopup._source._pointKey) {
        openKey = openPopup._source._pointKey;
      }
    } catch (_) {}
    state.markerLayer.clearLayers();

    var markersByKey = {};
    points.forEach(function (p) {
      var cls = p.kind === 'account'
        ? 'cm-pin account' + (p.online ? ' online' : '')
        : 'cm-pin visitor';
      var icon = L.divIcon({
        className: 'cm-marker',
        html: '<span class="' + cls + '"></span>',
        iconSize: [12, 12],
        iconAnchor: [6, 6],
        popupAnchor: [0, -9]
      });
      var marker = L.marker([p.lat, p.lng], {
        icon: icon,
        zIndexOffset: p.kind === 'account' && p.online ? 500 : (p.kind === 'account' ? 250 : 0)
      });
      marker._pointKey = p.key;
      marker.bindPopup(popupHtml(p), { className: 'map-popup', maxWidth: 290, closeButton: true, offset: [0, -4] });
      marker.addTo(state.markerLayer);
      markersByKey[p.key] = marker;
    });
    if (openKey && markersByKey[openKey]) {
      try { markersByKey[openKey].openPopup(); } catch (_) {}
    }

    var signature = points.map(function (p) { return p.key; }).sort().join('|');
    if (signature !== state.mapFitKey) {
      state.mapFitKey = signature;
      if (!points.length) {
        state.map.setView(NAGPUR, 5, { animate: false });
      } else if (points.length === 1) {
        state.map.setView([points[0].lat, points[0].lng], 7, { animate: false });
      } else {
        var bounds = L.latLngBounds(points.map(function (p) { return [p.lat, p.lng]; }));
        state.map.fitBounds(bounds.pad(0.35), { maxZoom: 6, animate: false });
      }
    }

    $('mapMeta').textContent = fmtInt(locatedVisitors) + ' of ' + fmtInt(totalVisitors) + ' unique visitors located · ' +
      fmtInt(locatedAccounts) + ' of ' + fmtInt(totalAccounts) + ' accounts located (' + fmtInt(onlineLocated) + ' online) · ' +
      'pins use IP/city-level location';
  }

  /* ------------------------------------------------------------------ render */
  function renderPower() {
    var offline = state.offline;
    $('powerCard').classList.toggle('offline', offline);
    $('powerTitle').textContent = offline ? 'Site is offline' : 'Site is live';
    $('powerText').textContent = offline
      ? 'Every public page and API returns 503. The public site will not respond until you reboot it here.'
      : 'Public pages and APIs are accepting requests.';
    $('powerState').textContent = offline ? 'OFFLINE' : 'LIVE';
    var btn = $('powerBtn');
    btn.textContent = offline ? 'Reboot site' : 'Take site offline';
    btn.className = 'btn ' + (offline ? 'btn-primary' : 'btn-danger');
    $('offlineBanner').hidden = !offline;
    $('sidePower').classList.toggle('offline', offline);
    $('siteStatus').textContent = offline ? 'Site offline' : 'Site live';
    $('siteStatusSub').textContent = offline ? 'Public 503 · reboot below' : 'Public site online';
  }

  function renderStats() {
    var s = state.overview.stats;
    $('statVisits').textContent = fmtInt(s.totalVisits);
    $('statVisitsSub').textContent = fmtInt(s.uniqueVisitors) + ' unique ' + (s.uniqueVisitors === 1 ? 'visitor' : 'visitors') + ' · ' + fmtInt(s.activeVisitors) + ' active in 5 min';
    $('statUnique').textContent = fmtInt(s.uniqueVisitors);
    $('statUniqueSub').textContent = 'Deduplicated by IP · no cap';
    $('statShelf').textContent = fmtInt(s.onShelf);
    $('statShelfSub').textContent = fmtInt(s.reserved) + ' reserved · ' + fmtInt(s.totalParts) + ' total';
    $('statAccounts').textContent = fmtInt(s.totalAccounts);
    $('statAccountsSub').textContent = fmtInt(s.onlineAccounts) + ' online now';
    $('statInbox').textContent = fmtInt(s.messages);
    $('statInboxSub').textContent = fmtInt(s.subscribers) + ' newsletter ' + (s.subscribers === 1 ? 'subscriber' : 'subscribers');

    $('navShelfCount').textContent = fmtInt(s.onShelf + s.reserved);
    $('navAccountCount').textContent = fmtInt(s.totalAccounts);
    $('navVisitorCount').textContent = fmtInt(s.uniqueVisitors);
    $('navInboxCount').textContent = fmtInt(s.messages);
    $('accountsOnlineLegend').textContent = fmtInt(s.onlineAccounts);
  }

  function personHtml(person, opts) {
    opts = opts || {};
    var loc = opts.location !== undefined ? opts.location : (geoLabel(person.geo) || 'Unknown');
    var extra = opts.extra || '';
    var ipHtml = person.ip
      ? '<span class="mono-code">' + esc(person.ip) + '</span>'
      : '<span class="muted">not recorded</span>';
    return '<div class="person">' +
      avatarHtml(person, 'sm') +
      '<div class="person-body">' +
        '<div class="person-line"><span class="person-name">' + esc(person.name || 'Unknown account') + '</span>' +
          (person.online ? '<span class="dot-online" title="Online"></span>' : '') + '</div>' +
        (person.email ? '<div class="person-email">' + esc(person.email) + '</div>' : '') +
        extra +
        '<div class="person-meta"><span class="k">IP</span>' + ipHtml + '</div>' +
        '<div class="person-meta"><span class="k">Loc</span><span>' + esc(loc || 'Unknown') + '</span></div>' +
      '</div>' +
    '</div>';
  }

  function statusPill(status) {
    var labels = { active: 'On shelf', reserved: 'Reserved', collected: 'Collected', removed: 'Removed' };
    var cls = ['active', 'reserved', 'collected', 'removed'].indexOf(status) !== -1 ? status : 'removed';
    return '<span class="pill ' + cls + '">' + esc(labels[status] || status || 'Unknown') + '</span>';
  }

  function renderShelves() {
    if (!state.overview) return;
    var parts = state.overview.parts || [];
    var filter = state.shelfFilter;
    var list = parts.filter(function (p) {
      if (filter === 'all') return true;
      if (filter === 'reserved') return p.status === 'reserved';
      return p.status === 'active' || p.status === 'reserved';
    });

    document.querySelectorAll('#shelfFilters .seg-btn').forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-shelf-filter') === filter);
    });

    if (!list.length) {
      $('shelvesBody').innerHTML = '<tr><td colspan="5" class="empty-cell">' +
        (parts.length ? 'No listings in this view.' : 'No listings yet. The shelves are empty.') + '</td></tr>';
    } else {
      $('shelvesBody').innerHTML = list.map(function (p) {
        var s = p.seller || {};
        var sellerLoc = [s.area, geoLabel(s.geo)].filter(Boolean).join(' · ') || 'Unknown';
        var sellerExtra = '<div class="person-extra">' +
          (s.area ? '<span class="tag">Area · ' + esc(s.area) + '</span>' : '') +
          (s.contact ? '<span>Contact: ' + esc(s.contact) + '</span>' : '') +
          '</div>';
        var seller = personHtml(s, { location: sellerLoc, extra: sellerExtra });
        var buyers = (p.buyers || []).map(function (b) {
          var extra = '<div class="person-extra"><span class="tag">Buyer</span><span>Reserved ' + esc(timeAgo(b.created_at)) + '</span></div>';
          return personHtml(b, { extra: extra });
        }).join('');
        if (!buyers) buyers = '<span class="no-buyer">No buyer yet</span>';
        return '<tr>' +
          '<td><div class="cell-title">' + esc(p.part_name) + '</div>' +
            '<div class="cell-sub">' + esc(p.vehicle) + '<span class="sep">·</span>' + esc(p.condition || '—') + '</div>' +
            '<div class="cell-sub">Listed ' + esc(timeAgo(p.created_at)) + '</div></td>' +
          '<td>' + statusPill(p.status) + '</td>' +
          '<td><span class="price">' + esc(formatPrice(p.price)) + '</span></td>' +
          '<td>' + seller + '</td>' +
          '<td>' + buyers + '</td>' +
          '</tr>';
      }).join('');
    }

    $('shelvesMeta').textContent = fmtInt(list.length) + ' shown · ' + fmtInt(state.overview.stats.onShelf) + ' on shelf · ' +
      fmtInt(state.overview.stats.reserved) + ' reserved · ' + fmtInt(parts.length) + ' total listings';
  }

  function renderAccounts() {
    if (!state.overview) return;
    var accounts = state.overview.accounts || [];
    if (!accounts.length) {
      $('accountsBody').innerHTML = '<tr><td colspan="7" class="empty-cell">No Google accounts yet. Sign in once on the public site and the account will appear here.</td></tr>';
    } else {
      $('accountsBody').innerHTML = accounts.map(function (a) {
        var p = a.presence || null;
        var loc = p ? geoLabel(p.geo) : '';
        var accountCell = '<div class="person">' +
          avatarHtml(a, 'lg') +
          '<div class="person-body">' +
            '<div class="person-line"><span class="person-name">' + esc(a.name) + '</span></div>' +
            '<div class="person-email">' + esc(a.email || 'No email on account') + '</div>' +
            '<div class="person-extra"><span class="tag">' + esc(String(a.provider || 'google').toUpperCase()) + '</span></div>' +
          '</div></div>';
        var statusCell = '<span class="pill ' + (a.online ? 'online' : 'offline') + '">' + (a.online ? 'Online' : 'Offline') + '</span>';
        var locCell = loc ? esc(loc) : '<span class="muted">Unknown</span>';
        var ipCell = p && p.ip ? '<span class="mono-code">' + esc(p.ip) + '</span>' : '<span class="muted">—</span>';
        var seenCell = p && p.last_seen ? agoHtml(p.last_seen) : '<span class="muted">Never</span>';
        var pathCell = p && p.last_path
          ? '<span class="path-chip" title="' + esc(p.last_path) + '">' + esc(p.last_path) + '</span>'
          : '<span class="muted">—</span>';
        var joinedCell = '<span title="' + esc(fmtDate(a.created_at)) + '">' + esc(fmtDateShort(a.created_at)) + '</span>' +
          (a.last_sign_in_at ? '<span class="abs-time">Signed in ' + esc(timeAgo(a.last_sign_in_at)) + '</span>' : '');
        return '<tr>' +
          '<td>' + accountCell + '</td>' +
          '<td>' + statusCell + '</td>' +
          '<td>' + locCell + '</td>' +
          '<td>' + ipCell + '</td>' +
          '<td>' + seenCell + '</td>' +
          '<td>' + pathCell + '</td>' +
          '<td>' + joinedCell + '</td>' +
          '</tr>';
      }).join('');
    }
    var online = accounts.filter(function (a) { return a.online; }).length;
    $('accountsMeta').textContent = fmtInt(accounts.length) + ' total ' + (accounts.length === 1 ? 'account' : 'accounts') + ' · ' +
      fmtInt(online) + ' online · sorted online first';
  }

  function renderVisitors() {
    if (!state.overview) return;
    var visitors = state.overview.visitors || [];
    if (!visitors.length) {
      $('visitorsBody').innerHTML = '<tr><td colspan="7" class="empty-cell">No visits recorded yet. Open the public site once and the visit will appear here.</td></tr>';
    } else {
      $('visitorsBody').innerHTML = visitors.map(function (v) {
        var loc = geoLabel(geoOfRow(v));
        var ua = v.user_agent || '';
        return '<tr>' +
          '<td><span class="mono-code">' + esc(v.ip) + '</span></td>' +
          '<td>' + (loc ? esc(loc) : '<span class="muted">Unknown</span>') + '</td>' +
          '<td><span class="price">' + esc(fmtInt(v.visit_count)) + '</span></td>' +
          '<td>' + agoHtml(v.last_seen) + '</td>' +
          '<td>' + absHtml(v.first_seen) + '</td>' +
          '<td>' + (v.last_path ? '<span class="path-chip" title="' + esc(v.last_path) + '">' + esc(v.last_path) + '</span>' : '<span class="muted">—</span>') + '</td>' +
          '<td><span title="' + esc(ua.slice(0, 180)) + '">' + esc(shortUa(ua)) + '</span></td>' +
          '</tr>';
      }).join('');
    }
    $('visitorsMeta').textContent = fmtInt(visitors.length) + ' unique IP' + (visitors.length === 1 ? '' : 's') + ' · ' +
      fmtInt(state.overview.stats.totalVisits) + ' total visits · every repeat visit updates the existing record';
  }

  function renderMessages() {
    if (!state.overview) return;
    var messages = state.overview.messages || [];
    if (!messages.length) {
      $('messagesBody').innerHTML = '<tr><td colspan="5" class="empty-cell">No contact messages yet.</td></tr>';
    } else {
      $('messagesBody').innerHTML = messages.map(function (m) {
        return '<tr>' +
          '<td class="nowrap"><span title="' + esc(fmtDate(m.created_at)) + '">' + esc(timeAgo(m.created_at)) + '</span><span class="abs-time">' + esc(fmtDateShort(m.created_at)) + '</span></td>' +
          '<td>' + esc(m.name || '—') + '</td>' +
          '<td><span class="mono-code">' + esc(m.email || '—') + '</span></td>' +
          '<td>' + (m.topic ? esc(m.topic) : '<span class="muted">—</span>') + '</td>' +
          '<td><div class="msg-text">' + esc(m.message || '') + '</div></td>' +
          '</tr>';
      }).join('');
    }
    $('messagesMeta').textContent = fmtInt(messages.length) + ' ' + (messages.length === 1 ? 'message' : 'messages') + ' · ' +
      fmtInt(state.overview.stats.subscribers) + ' newsletter ' + (state.overview.stats.subscribers === 1 ? 'subscriber' : 'subscribers');
  }

  function renderAll() {
    if (!state.overview) return;
    renderPower();
    renderStats();
    renderShelves();
    renderAccounts();
    renderVisitors();
    renderMessages();
    updateThemeUI();
    renderMap();
  }

  /* ------------------------------------------------------------- view swaps */
  function showLogin() {
    $('dashView').hidden = true;
    $('loginView').hidden = false;
    closeThemeMenu();
    initLoginMap();
    if (state.loginMap) setTimeout(function () { try { state.loginMap.invalidateSize(); } catch (_) {} }, 40);
  }

  function showDashboard() {
    $('loginView').hidden = true;
    $('dashView').hidden = false;
    initAccessMap();
    if (state.map) setTimeout(function () { try { state.map.invalidateSize(); } catch (_) {} }, 60);
    updateActiveNav('overview');
    window.scrollTo(0, 0);
  }

  function handleSessionLost() {
    var hadSession = !!state.overview;
    state.overview = null;
    state.mapFitKey = '';
    closeModal();
    showLogin();
    setLoginNote(hadSession ? 'Session expired. Enter the console password again.' : DEFAULT_LOGIN_NOTE, false);
  }

  /* ------------------------------------------------------------------ loading */
  async function loadOverview(silent) {
    if (state.loading) return false;
    state.loading = true;
    var refreshBtn = $('refreshBtn');
    if (refreshBtn) refreshBtn.classList.add('spinning');
    try {
      var res = await fetch('/api/dev/overview', { cache: 'no-store', headers: { Accept: 'application/json' } });
      var data = await res.json().catch(function () { return {}; });
      if (res.status === 401) { handleSessionLost(); return false; }
      if (!res.ok) throw new Error(data.error || 'Request failed (' + res.status + ')');

      state.overview = data;
      if (!state.themeSaving && data.settings && data.settings.theme) state.theme = data.settings.theme;
      state.offline = !!(data.settings && data.settings.offline && data.settings.offline.enabled);

      showDashboard();
      renderAll();
      $('updatedAt').textContent = 'Updated ' + new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      return true;
    } catch (err) {
      if (silent) {
        toast('Refresh failed: ' + err.message, true);
      } else {
        showLogin();
        setLoginNote('Could not load console: ' + err.message, true);
      }
      return false;
    } finally {
      state.loading = false;
      if (refreshBtn) refreshBtn.classList.remove('spinning');
    }
  }

  /* ---------------------------------------------------------------- nav / UI */
  function updateActiveNav(id) {
    document.querySelectorAll('.nav-link').forEach(function (a) {
      a.classList.toggle('active', a.getAttribute('data-nav') === id);
    });
  }

  var scrollTicking = false;
  function onScroll() {
    if (scrollTicking) return;
    scrollTicking = true;
    requestAnimationFrame(function () {
      scrollTicking = false;
      if (!state.overview) return;
      var current = 'overview';
      document.querySelectorAll('.section-block').forEach(function (sec) {
        if (sec.getBoundingClientRect().top <= 150) current = sec.id;
      });
      updateActiveNav(current);
    });
  }

  function wireEvents() {
    $('loginForm').addEventListener('submit', async function (e) {
      e.preventDefault();
      var pw = $('password');
      if (!pw.value) return;
      var btn = $('loginBtn');
      var old = btn.textContent;
      btn.disabled = true;
      btn.textContent = 'Checking…';
      setLoginNote('Checking password…', false);
      try {
        var res = await fetch('/api/dev/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ password: pw.value })
        });
        var data = await res.json().catch(function () { return {}; });
        if (!res.ok) {
          setLoginNote(data.error || 'Login failed', true);
          pw.select();
          return;
        }
        pw.value = '';
        setLoginNote('Unlocked. Loading live data…', false);
        var ok = await loadOverview(false);
        if (ok) setLoginNote(DEFAULT_LOGIN_NOTE, false);
      } catch (_) {
        setLoginNote('Network error. Try again.', true);
      } finally {
        btn.disabled = false;
        btn.textContent = old;
      }
    });

    $('refreshBtn').addEventListener('click', function () {
      if (!state.loading) loadOverview(true);
    });

    $('logoutBtn').addEventListener('click', async function () {
      try { await fetch('/api/dev/logout', { method: 'POST' }); } catch (_) {}
      try { sessionStorage.removeItem('link_dev_blackout'); } catch (_) {}
      state.overview = null;
      location.reload();
    });

    $('powerBtn').addEventListener('click', function () {
      openPowerModal(!state.offline);
    });
    $('modalCancel').addEventListener('click', function () {
      if (!state.powerBusy) closeModal();
    });
    $('modalConfirm').addEventListener('click', applyPower);
    $('confirmModal').addEventListener('click', function (e) {
      if (e.target === $('confirmModal') && !state.powerBusy) closeModal();
    });

    $('blackoutBtn').addEventListener('click', function () { setBlackout(true); });
    $('blackoutReveal').addEventListener('click', function (e) { e.stopPropagation(); setBlackout(false); });

    // Theme menu
    $('themeBtn').addEventListener('click', function (e) {
      e.stopPropagation();
      if ($('themePop').hidden) openThemeMenu(); else closeThemeMenu();
    });
    $('themeList').addEventListener('click', function (e) {
      var opt = e.target.closest('.theme-opt');
      if (!opt || opt.disabled) return;
      saveTheme(opt.getAttribute('data-theme'));
    });
    document.addEventListener('click', function (e) {
      if (!$('themeMenu').contains(e.target)) closeThemeMenu();
    });

    // Shelf filters
    $('shelfFilters').addEventListener('click', function (e) {
      var btn = e.target.closest('.seg-btn');
      if (!btn) return;
      state.shelfFilter = btn.getAttribute('data-shelf-filter') || 'current';
      renderShelves();
    });

    // Sidebar nav
    document.querySelectorAll('.nav-link').forEach(function (link) {
      link.addEventListener('click', function () {
        updateActiveNav(link.getAttribute('data-nav'));
        closeThemeMenu();
      });
    });

    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      if (state.blackout) { setBlackout(false); return; }
      if (!$('confirmModal').hidden) { if (!state.powerBusy) closeModal(); return; }
      closeThemeMenu();
    });

    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && state.overview && $('confirmModal').hidden) loadOverview(true);
    });

    window.addEventListener('scroll', onScroll, { passive: true });

    // Live refresh every 15s while the tab is visible.
    setInterval(function () {
      if (!document.hidden && state.overview && !state.loading && !state.powerBusy && $('confirmModal').hidden) {
        loadOverview(true);
      }
    }, 15000);
  }

  /* -------------------------------------------------------------------- boot */
  function boot() {
    buildThemeMenu();
    wireEvents();
    if (sessionStorage.getItem('link_dev_blackout') === '1') setBlackout(true);
    setLoginNote(DEFAULT_LOGIN_NOTE, false);
    // If the console cookie is valid, loadOverview opens the dashboard directly.
    // A 401 (or a failed request) brings up the login view via handleSessionLost.
    loadOverview(false);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
