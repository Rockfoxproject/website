(() => {
  const root = document.documentElement;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  root.classList.add('io');

  // Scroll reveal, staggered among siblings
  const reveals = [...document.querySelectorAll('[data-reveal]')];
  reveals.forEach((el) => {
    const sibs = [...el.parentElement.children].filter((c) => c.hasAttribute('data-reveal'));
    el.style.setProperty('--i', Math.min(sibs.indexOf(el), 8));
  });
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
    }, { rootMargin: '0px 0px -6% 0px', threshold: 0.08 });
    reveals.forEach((el) => io.observe(el));
  } else reveals.forEach((el) => el.classList.add('in'));

  // Sun and moon button. The choice is deliberately not stored anywhere.
  const themeBtn = document.querySelector('.theme-btn');
  if (themeBtn) {
    const system = matchMedia('(prefers-color-scheme: dark)');
    const metas = document.querySelectorAll('meta[name="theme-color"]');
    const current = () => root.dataset.theme || (system.matches ? 'dark' : 'light');
    const sync = () => {
      const theme = current();
      themeBtn.setAttribute('aria-label', `Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`);
      metas.forEach((m) => { m.content = theme === 'dark' ? '#000000' : '#ffffff'; });
    };
    themeBtn.addEventListener('click', () => {
      const next = current() === 'dark' ? 'light' : 'dark';
      const apply = () => { root.dataset.theme = next; sync(); };
      if (document.startViewTransition && !reduce.matches) document.startViewTransition(apply);
      else apply();
    });
    system.addEventListener('change', () => { delete root.dataset.theme; sync(); });
    sync();
  }

  // Logo that tilts toward the cursor
  for (const stage of document.querySelectorAll('[data-tilt]')) {
    const el = stage.querySelector('.logo-tilt');
    const max = 18;
    let tx = 0, ty = 0, rx = 0, ry = 0, ts = 1, ls = 1, raf = 0;
    const frame = () => {
      rx += (tx - rx) * 0.1; ry += (ty - ry) * 0.1; ls += (ts - ls) * 0.1;
      el.style.setProperty('--rx', `${rx.toFixed(2)}deg`);
      el.style.setProperty('--ry', `${ry.toFixed(2)}deg`);
      el.style.setProperty('--ls', ls.toFixed(4));
      const moving = Math.abs(tx - rx) + Math.abs(ty - ry) + Math.abs(ts - ls) * 50 > 0.02;
      raf = moving ? requestAnimationFrame(frame) : 0;
    };
    const kick = () => { if (!raf) raf = requestAnimationFrame(frame); };
    stage.addEventListener('pointermove', (e) => {
      if (reduce.matches) return;
      const r = stage.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width;
      const py = (e.clientY - r.top) / r.height;
      ty = (px - 0.5) * 2 * max;
      tx = (0.5 - py) * 2 * max;
      ts = 1.04;
      el.style.setProperty('--gx', `${(px * 100).toFixed(1)}%`);
      el.style.setProperty('--gy', `${(py * 100).toFixed(1)}%`);
      el.style.setProperty('--go', '1');
      kick();
    });
    stage.addEventListener('pointerleave', () => {
      tx = ty = 0; ts = 1;
      el.style.setProperty('--go', '0');
      kick();
    });
  }

  // Liquid glass bar: squishes under the cursor with a spring
  const bar = document.querySelector('.bar');
  if (bar) {
    const header = bar.parentElement;
    let ox = 0, s = 0, v = 0, speed = 0, hover = false, raf = 0, prev = 0, lastX = 0, lastT = 0;
    const step = (t) => {
      const dt = Math.min(0.032, (t - prev) / 1000 || 0.016);
      prev = t;
      speed *= Math.pow(0.03, dt);
      const target = hover ? 0.04 + Math.min(speed / 5000, 0.06) : 0;
      v += (380 * (target - s) - 15 * v) * dt;
      s += v * dt;
      bar.style.setProperty('--sx', (1 + s * 0.45).toFixed(4));
      bar.style.setProperty('--sy', (1 - s).toFixed(4));
      // The theme button moves with the edge of the bar next to it
      const width = bar.offsetWidth, origin = ox || width / 2;
      header.style.setProperty('--push-l', `${(origin * s * 0.45).toFixed(2)}px`);
      header.style.setProperty('--push-r', `${((width - origin) * s * 0.45).toFixed(2)}px`);
      if (Math.abs(target - s) > 1e-4 || Math.abs(v) > 1e-3) raf = requestAnimationFrame(step);
      else raf = 0;
    };
    const kick = (impulse = 0) => {
      if (reduce.matches) return;
      v += impulse;
      if (!raf) { prev = performance.now(); raf = requestAnimationFrame(step); }
    };
    const track = (e) => {
      const r = bar.getBoundingClientRect();
      const x = ((e.clientX - r.left) / r.width) * bar.offsetWidth;
      ox = x;
      bar.style.setProperty('--ox', `${x.toFixed(1)}px`);
      bar.style.setProperty('--mx', `${x.toFixed(1)}px`);
      if (lastT) speed = Math.max(speed, Math.abs(e.clientX - lastX) / Math.max(1, e.timeStamp - lastT) * 1000);
      lastX = e.clientX; lastT = e.timeStamp;
    };
    bar.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'mouse') return; hover = true; lastT = 0; track(e); kick(0.6); });
    bar.addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse') return; track(e); kick(); });
    bar.addEventListener('pointerleave', () => { hover = false; kick(-0.4); });
    bar.addEventListener('pointerdown', (e) => { track(e); kick(1.4); });

    // Refraction at the edges, only where SVG filters work in backdrop-filter (Chromium)
    const map = document.getElementById('lg-map');
    const disp = map && map.nextElementSibling;
    const chromium = !!navigator.userAgentData && CSS.supports('backdrop-filter', 'url(#lg-refract)');
    if (map && disp && chromium && !matchMedia('(prefers-reduced-transparency: reduce)').matches) {
      const draw = () => {
        const w = bar.offsetWidth, h = bar.offsetHeight;
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        const ctx = c.getContext('2d');
        const img = ctx.createImageData(w, h);
        const d = img.data;
        const r = h / 2, bezel = Math.min(h * 0.45, 24);
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const px = x + 0.5 - w / 2, py = y + 0.5 - h / 2;
            const qx = Math.abs(px) - (w / 2 - r), qy = Math.abs(py) - (h / 2 - r);
            const ox = Math.max(qx, 0), oy = Math.max(qy, 0), out = Math.hypot(ox, oy);
            const depth = r - out - Math.min(Math.max(qx, qy), 0);
            let nx = 0, ny = 0, m = 0;
            if (depth > 0 && depth < bezel) {
              if (out > 0) { nx = (ox / out) * Math.sign(px); ny = (oy / out) * Math.sign(py); }
              else if (qx > qy) nx = Math.sign(px);
              else ny = Math.sign(py);
              const t = 1 - depth / bezel;
              m = t * t * (3 - 2 * t);
            }
            const i = (y * w + x) * 4;
            d[i] = 128 + nx * m * 127;
            d[i + 1] = 128 + ny * m * 127;
            d[i + 2] = 128;
            d[i + 3] = 255;
          }
        }
        ctx.putImageData(img, 0, 0);
        map.setAttribute('href', c.toDataURL());
        map.setAttribute('width', w);
        map.setAttribute('height', h);
        disp.setAttribute('scale', Math.round(h * 0.7));
      };
      draw();
      root.classList.add('refract');
      let timer = 0;
      new ResizeObserver(() => { clearTimeout(timer); timer = setTimeout(draw, 120); }).observe(bar);
    }
  }

  // Copy buttons
  const status = document.createElement('p');
  status.className = 'sr-only';
  status.setAttribute('role', 'status');
  document.body.append(status);
  for (const btn of document.querySelectorAll('[data-copy]')) {
    btn.addEventListener('click', async () => {
      const code = document.getElementById(btn.dataset.copy);
      let label = 'Copied';
      try { await navigator.clipboard.writeText(code.textContent); }
      catch {
        const range = document.createRange();
        range.selectNodeContents(code);
        getSelection().removeAllRanges();
        getSelection().addRange(range);
        label = 'Press Ctrl+C';
      }
      btn.textContent = label;
      status.textContent = label === 'Copied' ? 'Command copied' : 'Command selected, press Ctrl+C to copy';
      setTimeout(() => { btn.textContent = 'Copy'; status.textContent = ''; }, 1800);
    });
  }
})();
