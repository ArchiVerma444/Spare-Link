/* Circuit hero background: dot-matrix field, tracking boxes, sweeping rays,
   live coordinates. Vanilla canvas, home page only, no dependencies. */
(function () {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const canvas = document.getElementById('circuit');
  const hud = document.getElementById('circuitHud');
  if (!canvas) return;
  const hero = canvas.parentElement;
  const ctx = canvas.getContext('2d');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  let w = 0, h = 0, visible = true;
  const mouse = { x: -9999, y: -9999 };

  function resize() {
    const r = hero.getBoundingClientRect();
    w = r.width; h = r.height;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  resize();
  window.addEventListener('resize', resize);
  hero.addEventListener('pointermove', (e) => {
    const r = hero.getBoundingClientRect();
    mouse.x = e.clientX - r.left;
    mouse.y = e.clientY - r.top;
  });
  hero.addEventListener('pointerleave', () => { mouse.x = -9999; mouse.y = -9999; });
  new IntersectionObserver((en) => { visible = en[0].isIntersecting; }).observe(canvas);

  const GREEN = '94,255,136';
  const targets = [{ seed: 0.0, label: 'T01' }, { seed: 2.2, label: 'T02' }, { seed: 4.5, label: 'T03' }];

  function targetPos(t, time) {
    return {
      x: w * 0.5 + Math.sin(time * 0.00023 + t.seed * 1.7) * w * 0.33 + Math.cos(time * 0.00011 + t.seed) * w * 0.08,
      y: h * 0.5 + Math.cos(time * 0.00019 + t.seed * 2.3) * h * 0.30 + Math.sin(time * 0.00013 + t.seed) * h * 0.08,
    };
  }

  function brackets(x, y, size, alpha) {
    const half = size / 2, len = size * 0.28;
    ctx.strokeStyle = `rgba(${GREEN},${alpha})`;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x - half, y - half + len); ctx.lineTo(x - half, y - half); ctx.lineTo(x - half + len, y - half);
    ctx.moveTo(x + half - len, y - half); ctx.lineTo(x + half, y - half); ctx.lineTo(x + half, y - half + len);
    ctx.moveTo(x + half, y + half - len); ctx.lineTo(x + half, y + half); ctx.lineTo(x + half - len, y + half);
    ctx.moveTo(x - half + len, y + half); ctx.lineTo(x - half, y + half); ctx.lineTo(x - half, y + half - len);
    ctx.stroke();
  }

  let lastHud = 0;
  function frame(time) {
    requestAnimationFrame(frame);
    if (!visible || document.hidden || !w) return;
    ctx.clearRect(0, 0, w, h);
    const vx = ((time * 0.055) % (w + 240)) - 120;
    const hy = h - (((time * 0.038) % (h + 240)) - 120);

    const gap = 26;
    for (let y = gap / 2; y < h; y += gap) {
      for (let x = gap / 2; x < w; x += gap) {
        let a = 0.09;
        a += Math.max(0, 1 - Math.abs(x - vx) / 130) * 0.45;
        a += Math.max(0, 1 - Math.abs(y - hy) / 130) * 0.45;
        const dx = x - mouse.x, dy = y - mouse.y;
        const md = Math.sqrt(dx * dx + dy * dy);
        if (md < 130) a += (1 - md / 130) * 0.5;
        ctx.fillStyle = `rgba(${GREEN},${Math.min(1, a).toFixed(3)})`;
        ctx.fillRect(x - 1, y - 1, 2, 2);
      }
    }

    ctx.strokeStyle = `rgba(${GREEN},0.22)`;
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(vx, 0); ctx.lineTo(vx, h); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, hy); ctx.lineTo(w, hy); ctx.stroke();
    brackets(vx, hy, 26, 0.5);

    ctx.font = '10px "IBM Plex Mono",monospace';
    targets.forEach((t) => {
      const p = targetPos(t, time);
      brackets(p.x, p.y, 46, 0.85);
      ctx.fillStyle = 'rgba(155,174,177,0.85)';
      ctx.fillText(`${t.label} ${('000' + p.x.toFixed(0)).slice(-4)}:${('000' + p.y.toFixed(0)).slice(-4)}`, p.x + 30, p.y - 30);
      ctx.fillStyle = `rgba(${GREEN},0.9)`;
      ctx.fillRect(p.x - 1.5, p.y - 1.5, 3, 3);
    });

    if (time - lastHud > 90) {
      lastHud = time;
      hud.textContent = `X ${vx.toFixed(2)} · Y ${hy.toFixed(2)} · 3 TARGETS · LIVE`;
    }
  }
  requestAnimationFrame(frame);
})();
