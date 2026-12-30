/* Shared layout: header, footer, single-shot loader, animations, tracking, API helper. */
(function () {
  const cfg = window.LINK_CONFIG;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const page = document.body.dataset.page || '';
  const NAV_KEY = 'link_internal_nav';

  const NAV = [
    ['find-a-part', 'Find a part', 'find-a-part.html'],
    ['list-a-part', 'List a part', 'list-a-part.html'],
    ['how-it-works', 'How it works', 'how-it-works.html'],
    ['about', 'About', 'about.html'],
    ['contact', 'Contact', 'contact.html'],
  ];

  /* ---------- header / footer ---------- */
  const navLinks = NAV.map(([id, label, href]) =>
    `<a href="${href}"${id === page ? ' class="active"' : ''}>${label}</a>`).join('');

  document.getElementById('site-header').innerHTML = `
    <div class="topstrip"><div class="container">
      <span class="mono">Link — spare-part rescue</span>
      <span class="mono"><a href="contact.html">${esc(cfg.CONTACT.email)}</a></span>
    </div></div>
    <header class="site-header"><div class="container">
      <a class="logo" href="index.html">link<span class="dot">.</span></a>
      <input type="checkbox" id="nav-toggle">
      <nav class="main-nav">${navLinks}</nav>
      <div class="header-actions">
        <a class="btn btn-ghost btn-small" id="nav-auth" href="signin.html">Sign in</a>
        <a class="btn btn-primary btn-small" href="find-a-part.html">Find a part</a>
        <label class="nav-burger" for="nav-toggle">Menu</label>
      </div>
    </div></header>`;

  const c = cfg.CONTACT;
  document.getElementById('site-footer').innerHTML = `
    <footer class="footer"><div class="container">
      <div class="footer-main">
        <div class="footer-brand">
          <a class="logo" href="index.html">link<span class="dot">.</span></a>
          <p>Spare-part rescue. Find the part that keeps your machine running, from shelves and workshops near you.</p>
          <form class="newsletter" id="newsletterForm">
            <input type="email" id="newsletterEmail" placeholder="Email for new-part alerts" aria-label="Email address" required>
            <button type="submit">Join</button>
          </form>
          <p class="newsletter-note" id="newsletterNote"></p>
        </div>
        <div class="footer-col"><span class="mono">Site</span><ul>
          <li><a href="find-a-part.html">Find a part</a></li>
          <li><a href="list-a-part.html">List a part</a></li>
          <li><a href="how-it-works.html">How it works</a></li>
          <li><a href="signin.html">Your account</a></li>
        </ul></div>
        <div class="footer-col"><span class="mono">Company</span><ul>
          <li><a href="about.html">About</a></li>
          <li><a href="contact.html">Contact</a></li>
          <li><a href="privacy.html">Privacy policy</a></li>
          <li><a href="terms.html">Terms of service</a></li>
        </ul></div>
        <div class="footer-col"><span class="mono">Contact</span><ul>
          <li>${c.addressLines.map(esc).join('<br>')}</li>
          <li><a href="mailto:${esc(c.email)}">${esc(c.email)}</a></li>
          <li><a href="${esc(cfg.SOCIAL.github)}" target="_blank" rel="noopener">GitHub — archivermatag-tech</a></li>
          <li><a href="${esc(cfg.SOCIAL.githubAlt)}" target="_blank" rel="noopener">GitHub — Archi114</a></li>
        </ul></div>
        <div class="footer-map-wrap"><span class="mono">Find us</span>
          <div id="footer-map" class="footer-map"></div>
          <p class="footer-map-note">Based in Nagpur, Maharashtra, India.</p>
        </div>
      </div>
      <div class="footer-bottom">
        <span class="mono">© ${new Date().getFullYear()} Link · MIT License</span>
        <nav><a href="privacy.html">Privacy</a><a href="terms.html">Terms</a></nav>
      </div>
    </div></footer>`;

  /* ---------- helpers ---------- */
  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (ch) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }

  async function api(path, { method = 'GET', body, auth = false } = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (auth) {
      const token = await window.LinkAuth.getToken();
      if (token) headers.Authorization = `Bearer ${token}`;
    }
    const res = await fetch(path, { method, headers, body: body ? JSON.stringify(body) : undefined });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  function toast(message, isError) {
    let el = document.getElementById('link-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'link-toast';
      document.body.appendChild(el);
    }
    el.textContent = message;
    el.className = 'show' + (isError ? ' error' : '');
    clearTimeout(el._t);
    el._t = setTimeout(() => { el.className = ''; }, 4200);
  }

  function areaOptions(selected) {
    return cfg.AREAS.map((a) =>
      `<option${a === selected ? ' selected' : ''}>${esc(a)}</option>`).join('');
  }

  function countUp(el, target, { prefix = '', suffix = '', duration = 1100 } = {}) {
    if (reduce) { el.textContent = prefix + target.toLocaleString('en-US') + suffix; return; }
    const start = performance.now();
    (function step(now) {
      const k = Math.min(1, (now - start) / duration);
      const val = Math.round(target * (1 - Math.pow(1 - k, 3)));
      el.textContent = prefix + val.toLocaleString('en-US') + suffix;
      if (k < 1) requestAnimationFrame(step);
    })(start);
  }

  // Keyless fallback providers (used when no MapTiler key is configured, or if
  // the vector style fails to load). dark:false tiles are recoloured by CSS.
  const TILE_PROVIDERS = [
    {
      url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
      attribution: 'Esri, DeLorme, NAVTEQ · © OpenStreetMap contributors',
      dark: true,
    },
    {
      url: 'https://tile.openstreetmap.de/{z}/{x}/{y}.png',
      attribution: '© OpenStreetMap contributors',
      dark: false,
    },
    {
      url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      attribution: '© OpenStreetMap contributors',
      dark: false,
    },
  ];

  function addTiles(map) {
    let index = 0, layer = null, errors = 0;
    function mount() {
      const provider = TILE_PROVIDERS[index];
      if (layer) map.removeLayer(layer);
      map.getContainer().classList.toggle('tiles-light-source', !provider.dark);
      errors = 0;
      layer = L.tileLayer(provider.url, { attribution: provider.attribution, maxZoom: 19 });
      layer.on('tileerror', () => {
        errors += 1;
        if (errors >= 6 && index < TILE_PROVIDERS.length - 1) {
          index += 1;
          mount();
        }
      });
      layer.addTo(map);
    }
    mount();
  }

  function leafletImpl(element, { zoom, interactive }) {
    const map = L.map(element, {
      zoomControl: interactive, scrollWheelZoom: interactive,
      doubleClickZoom: interactive, dragging: interactive,
    }).setView(c.mapCenter, zoom);
    addTiles(map);
    const markers = [];
    return {
      setView(latlng, z) { map.setView(latlng, z); },
      addMarker(latlng, html, { open = false } = {}) {
        const marker = L.marker(latlng, {
          icon: L.divIcon({ className: 'map-dot', iconSize: [12, 12] }),
        }).addTo(map);
        if (html) marker.bindPopup(html);
        if (open) marker.openPopup();
        markers.push(marker);
        return marker;
      },
      clearMarkers() { markers.forEach((m) => map.removeLayer(m)); markers.length = 0; },
    };
  }

  // Unified map wrapper. With a free MapTiler key: smooth dark vector maps
  // (zoom controls, scroll zoom, fullscreen, scale). Without it: keyless raster.
  function createMap(element, { zoom = 13, interactive = false } = {}) {
    if (!element) return null;
    const key = (cfg.MAPTILER_KEY || '').trim();
    const useGL = key && !key.includes('YOUR_') && window.maplibregl;

    const wrapper = {
      impl: null,
      setView(latlng, z) { this.impl && this.impl.setView(latlng, z); },
      addMarker(latlng, html, opts) { return this.impl ? this.impl.addMarker(latlng, html, opts) : null; },
      clearMarkers() { this.impl && this.impl.clearMarkers(); },
    };

    if (useGL) {
      const map = new maplibregl.Map({
        container: element,
        style: `https://api.maptiler.com/maps/dataviz-dark/style.json?key=${encodeURIComponent(key)}`,
        center: [c.mapCenter[1], c.mapCenter[0]],
        zoom,
        attributionControl: { compact: true },
        dragRotate: false, pitchWithRotate: false,
        scrollZoom: interactive, doubleClickZoom: interactive,
        dragPan: interactive, keyboard: interactive, touchZoomRotate: interactive,
      });
      if (interactive) {
        map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-left');
        map.addControl(new maplibregl.FullscreenControl(), 'top-left');
        map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }));
      }
      const markers = [];
      wrapper.impl = {
        setView(latlng, z) { map.jumpTo({ center: [latlng[1], latlng[0]], zoom: z }); },
        addMarker(latlng, html, { open = false } = {}) {
          const el = document.createElement('div');
          el.className = 'map-dot';
          const marker = new maplibregl.Marker({ element: el }).setLngLat([latlng[1], latlng[0]]);
          if (html) {
            marker.setPopup(new maplibregl.Popup({ closeButton: false, offset: 16 }).setHTML(html));
            if (open) marker.togglePopup();
          }
          marker.addTo(map);
          markers.push(marker);
          return marker;
        },
        clearMarkers() { markers.forEach((m) => m.remove()); markers.length = 0; },
      };
      // Invalid key / blocked style → degrade gracefully to the keyless raster map.
      let loaded = false;
      map.on('load', () => { loaded = true; });
      map.on('error', () => {
        if (loaded || !window.L) return;
        loaded = true;
        try { map.remove(); } catch (_) {}
        element.innerHTML = '';
        wrapper.impl = leafletImpl(element, { zoom, interactive });
      });
    } else if (window.L) {
      wrapper.impl = leafletImpl(element, { zoom, interactive });
    }
    return wrapper;
  }

  /* ---------- loader: exactly one animation per navigation ---------- */
  const loader = document.getElementById('pageLoader');
  const fill = document.getElementById('loaderFill');
  const pct = document.getElementById('loaderPct');
  let finished = false;

  function setProgress(p) {
    if (!fill) return;
    fill.style.width = p + '%';
    pct.textContent = ('00' + Math.round(p)).slice(-3) + '%';
  }

  function hideLoader() {
    finished = true;
    loader.classList.add('done');
    document.body.classList.add('loaded');
    initReveals();
  }

  const cameFromInternalNav = sessionStorage.getItem(NAV_KEY) === '1';
  sessionStorage.removeItem(NAV_KEY);

  if (cameFromInternalNav || reduce) {
    // New page after a transition: do NOT replay the intro (fixes double animation).
    setProgress(100);
    hideLoader();
  } else {
    let p = 0;
    const trickle = setInterval(() => {
      if (!finished && p < 86) { p += 6 + Math.random() * 12; setProgress(Math.min(p, 86)); }
    }, 110);
    const finishIntro = () => {
      if (finished) return;
      clearInterval(trickle);
      setProgress(100);
      setTimeout(hideLoader, 240);
    };
    if (document.readyState === 'complete') setTimeout(finishIntro, 320);
    else window.addEventListener('load', () => setTimeout(finishIntro, 320));
    setTimeout(finishIntro, 3000); // failsafe
  }

  document.addEventListener('click', (e) => {
    if (reduce) return;
    const a = e.target.closest('a[href]');
    if (!a) return;
    const href = a.getAttribute('href');
    if (!href || a.target === '_blank') return;
    if (/^(https?:|mailto:|tel:|#|data:)/.test(href)) return;
    if (!/\.html(\?|$)/.test(href)) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    sessionStorage.setItem(NAV_KEY, '1');
    loader.classList.remove('done');
    let p = 8;
    setProgress(p);
    const t = setInterval(() => { p = Math.min(94, p + 10 + Math.random() * 16); setProgress(p); }, 80);
    setTimeout(() => {
      clearInterval(t);
      setProgress(100);
      setTimeout(() => { window.location.href = href; }, 160);
    }, 480);
  });
  window.addEventListener('pageshow', (e) => { if (e.persisted) hideLoader(); });

  /* ---------- scroll reveals ---------- */
  function initReveals() {
    if (reduce) return;
    const els = document.querySelectorAll(
      '.hero .container > *, .section-head, .card, .stat, .result, .split > div, .big-cta .container, .faq details, .legal, .auth-wrap');
    const groups = new Map();
    els.forEach((el) => {
      el.classList.add('reveal');
      const parent = el.parentElement;
      const n = groups.get(parent) || 0;
      el.style.transitionDelay = Math.min(n * 80, 400) + 'ms';
      groups.set(parent, n + 1);
    });
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); }
      });
    }, { threshold: .1, rootMargin: '0px 0px -6% 0px' });
    els.forEach((el) => io.observe(el));
  }

  /* ---------- footer wiring ---------- */
  const footerMap = createMap(document.getElementById('footer-map'));
  if (footerMap) footerMap.addMarker(c.mapCenter, null);

  document.getElementById('newsletterForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const note = document.getElementById('newsletterNote');
    const email = document.getElementById('newsletterEmail').value.trim();
    try {
      await api('/api/newsletter', { method: 'POST', body: { email } });
      note.textContent = 'You’re on the list. Thanks.';
      e.target.reset();
    } catch (err) {
      note.textContent = err.message;
    }
  });

  /* ---------- auth-aware nav + presence heartbeat ---------- */
  function sendPresence() {
    if (!window.LinkAuth?.configured) return Promise.resolve();
    return window.LinkAuth.getToken()
      .then((token) => {
        if (!token) return null;
        return fetch('/api/presence', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ path: location.pathname }),
          keepalive: true,
        });
      })
      .catch(() => {});
  }

  if (window.LinkAuth?.configured) {
    window.LinkAuth.getSession().then((session) => {
      if (!session) return;
      const link = document.getElementById('nav-auth');
      link.textContent = 'Account';
      link.href = 'signin.html';
      sendPresence();
      setInterval(() => { if (!document.hidden) sendPresence(); }, 45000);
      document.addEventListener('visibilitychange', () => { if (!document.hidden) sendPresence(); });
      window.addEventListener('online', sendPresence);
    });
  }

  /* ---------- real visit analytics ---------- */
  fetch('/api/event', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: location.pathname }),
    keepalive: true,
  }).catch(() => {});

  window.Link = { api, esc, toast, areaOptions, countUp, createMap, cfg };
})();
