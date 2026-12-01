'use strict';
/* BeautyKart effects: floating letters, scroll reveals, 3D tilt, petals, ring, coverflow, cursor. No dependencies. */
(function () {
  const BK = (window.BK = window.BK || {});
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const FINE = matchMedia('(hover:hover) and (pointer:fine)').matches;
  BK.RM = RM;

  /* ---- split text into words > letters so every letter can float on its own ---- */
  BK.split = function (el, base) {
    if (el.dataset.done) return;
    el.dataset.done = '1';
    const full = el.textContent.replace(/\s+/g, ' ').trim();
    el.setAttribute('aria-label', full);
    let i = 0;
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const nodes = []; while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(n => {
      const frag = document.createDocumentFragment();
      n.textContent.split(/(\s+)/).forEach(part => {
        if (!part) return;
        if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(' ')); return; }
        const w = document.createElement('span'); w.className = 'w'; w.setAttribute('aria-hidden', 'true');
        [...part].forEach(ch => {
          const l = document.createElement('span'); l.className = 'l'; l.style.setProperty('--i', i++);
          const inner = document.createElement('i'); inner.textContent = ch; l.appendChild(inner); w.appendChild(l);
        });
        frag.appendChild(w);
      });
      n.parentNode.replaceChild(frag, n);
    });
    el.classList.add('split');
    if (base) el.style.setProperty('--base', base + 'ms');
  };

  /* ---- reveal on scroll ---- */
  let io;
  function observer() {
    if (io) return io;
    io = new IntersectionObserver(entries => {
      entries.forEach(e => {
        if (!e.isIntersecting) return;
        const t = e.target; io.unobserve(t);
        t.classList.add('in');
        if (t.dataset.count) countUp(t);
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
    return io;
  }
  function countUp(el) {
    const end = +el.dataset.count, dur = 1600, t0 = performance.now(), suffix = el.dataset.suffix || '';
    if (RM) { el.textContent = end + suffix; return; }
    (function tick(t) {
      const p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 4);
      el.textContent = Math.round(end * e) + suffix;
      if (p < 1) requestAnimationFrame(tick);
    })(t0);
  }
  BK.mountFx = function (root) {
    const o = observer();
    root.querySelectorAll('[data-split]').forEach(el => { BK.split(el, +el.dataset.split || 0); o.observe(el); });
    root.querySelectorAll('[data-r]:not(.in)').forEach(el => o.observe(el));
    root.querySelectorAll('[data-count]').forEach(el => o.observe(el));
    root.querySelectorAll('[data-tilt]').forEach(initTilt);
    root.querySelectorAll('[data-magnetic]').forEach(initMagnetic);
    root.querySelectorAll('canvas.petals').forEach(initPetals);
  };

  /* ---- 3D tilt with glare ---- */
  function initTilt(el) {
    if (el.dataset.tiltOn || !FINE || RM) return;
    el.dataset.tiltOn = '1';
    const max = +el.dataset.tilt || 10;
    if (!el.querySelector('.glare')) { const g = document.createElement('span'); g.className = 'glare'; el.appendChild(g); }
    const host = el.parentElement;
    el.addEventListener('pointermove', e => {
      const r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      el.classList.add('moving');
      el.style.transform = `perspective(1000px) rotateY(${(x - .5) * max * 2}deg) rotateX(${(.5 - y) * max * 2}deg) translateZ(14px)`;
      el.style.setProperty('--gx', x * 100 + '%'); el.style.setProperty('--gy', y * 100 + '%');
    });
    el.addEventListener('pointerleave', () => { el.classList.remove('moving'); el.style.transform = ''; });
  }
  function initMagnetic(el) {
    if (el.dataset.magOn || !FINE || RM) return; el.dataset.magOn = '1';
    el.addEventListener('pointermove', e => { const r = el.getBoundingClientRect(); el.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * .22}px,${(e.clientY - r.top - r.height / 2) * .3}px)`; });
    el.addEventListener('pointerleave', () => { el.style.transform = ''; });
  }

  /* ---- floating petals on a canvas ---- */
  function initPetals(cv) {
    if (cv.dataset.on) return; cv.dataset.on = '1';
    if (RM) return;
    const ctx = cv.getContext('2d'), colors = (cv.dataset.colors || '#d3081e,#ff3347,#8f0615').split(',');
    let W = 0, H = 0, dpr = 1, run = false, raf = 0;
    const N = +cv.dataset.n || 26, P = [];
    const size = () => { dpr = Math.min(2, devicePixelRatio || 1); W = cv.clientWidth; H = cv.clientHeight; cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); };
    const make = (init) => { const z = Math.random(); return { x: Math.random() * W, y: init ? Math.random() * H : H + 40, z, s: 6 + z * 22, vy: -(.15 + z * .6), sw: Math.random() * 6, sp: .004 + Math.random() * .01, r: Math.random() * 6, vr: (Math.random() - .5) * .02, c: colors[Math.floor(Math.random() * colors.length)] }; };
    const petal = (p) => {
      ctx.save(); ctx.translate(p.x + Math.sin(p.sw) * 30 * p.z, p.y); ctx.rotate(p.r); ctx.scale(1, .62 + .38 * Math.sin(p.sw * 1.3));
      ctx.globalAlpha = .18 + p.z * .55; ctx.fillStyle = p.c;
      const s = p.s; ctx.beginPath(); ctx.moveTo(0, -s); ctx.bezierCurveTo(s * .9, -s * .5, s * .7, s * .6, 0, s); ctx.bezierCurveTo(-s * .7, s * .6, -s * .9, -s * .5, 0, -s); ctx.fill(); ctx.restore();
    };
    const frame = () => {
      if (!run) return; ctx.clearRect(0, 0, W, H);
      P.forEach((p, k) => { p.y += p.vy; p.sw += p.sp; p.r += p.vr; if (p.y < -50) P[k] = make(false); petal(p); });
      raf = requestAnimationFrame(frame);
    };
    size(); for (let i = 0; i < N; i++) P.push(make(true));
    new ResizeObserver(size).observe(cv);
    new IntersectionObserver(es => { const v = es[0].isIntersecting && !document.hidden; if (v && !run) { run = true; frame(); } else if (!v) { run = false; cancelAnimationFrame(raf); } }).observe(cv);
    document.addEventListener('visibilitychange', () => { if (document.hidden) { run = false; cancelAnimationFrame(raf); } });
  }

  /* ---- 3D ring of catalogue covers (auto-spin, drag to turn) ---- */
  BK.ring = function (stage) {
    const ring = stage.querySelector('.ring'); if (!ring) return;
    const n = ring.children.length;
    const fit = () => {
      const w = Math.min(stage.clientWidth * (innerWidth < 700 ? .46 : .4), 250);
      ring.style.setProperty('--cw', w + 'px'); ring.style.setProperty('--n', n);
      ring.style.setProperty('--rad', (w / 2 / Math.tan(Math.PI / n) + 18) + 'px');
    };
    fit(); addEventListener('resize', fit);
    let a = 0, v = RM ? 0 : .12, drag = false, lx = 0, tx = -8, ty = 0, vis = true;
    const auto = RM ? 0 : .12;
    stage.addEventListener('pointerdown', e => { drag = true; lx = e.clientX; stage.setPointerCapture(e.pointerId); });
    stage.addEventListener('pointerup', () => { drag = false; });
    stage.addEventListener('pointercancel', () => { drag = false; });
    stage.addEventListener('pointermove', e => {
      if (drag) { v = (e.clientX - lx) * .35; a += v; lx = e.clientX; }
      const r = stage.getBoundingClientRect(); ty = ((e.clientY - r.top) / r.height - .5) * -14 - 8;
    });
    new IntersectionObserver(es => { vis = es[0].isIntersecting; }).observe(stage);
    (function loop() {
      if (vis) { if (!drag) v += (auto - v) * .03; a += drag ? 0 : v; tx += (ty - tx) * .06; ring.style.transform = `translateZ(-${parseFloat(getComputedStyle(ring).getPropertyValue('--rad')) || 300}px) rotateX(${tx}deg) rotateY(${a}deg)`; }
      requestAnimationFrame(loop);
    })();
  };

  /* ---- coverflow ---- */
  BK.flow = function (root, onPick) {
    const items = [...root.querySelectorAll('.it')]; let cur = 0, sx = 0, dragged = false, down = false;
    const set = (i, quiet) => {
      cur = (i + items.length) % items.length;
      const gap = Math.min(root.clientWidth * .26, 260);
      items.forEach((it, k) => {
        let d = k - cur; if (d > items.length / 2) d -= items.length; if (d < -items.length / 2) d += items.length;
        const ad = Math.abs(d), s = Math.sign(d);
        it.style.transform = `translate3d(calc(-50% + ${d * gap}px),${ad * 14}px,${-ad * 170}px) rotateY(${-s * Math.min(ad, 2) * 38}deg)`;
        it.style.zIndex = 10 - ad; it.style.opacity = ad > 3 ? 0 : 1 - ad * .18; it.style.filter = ad ? `brightness(${1 - ad * .18})` : 'none';
        it.classList.toggle('off', ad > 3);
      });
      if (!quiet) root.dispatchEvent(new CustomEvent('flow', { detail: cur }));
    };
    root.addEventListener('pointerdown', e => { down = true; dragged = false; sx = e.clientX; });
    root.addEventListener('pointermove', e => { if (down && Math.abs(e.clientX - sx) > 60) { set(cur + (e.clientX < sx ? 1 : -1)); sx = e.clientX; dragged = true; } });
    addEventListener('pointerup', () => { down = false; });
    root.addEventListener('click', e => { if (dragged) { dragged = false; return; } const it = e.target.closest('.it'); if (!it) return; const k = items.indexOf(it); if (k === cur) onPick && onPick(cur); else set(k); });
    addEventListener('resize', () => set(cur, true));
    set(0); root.flowTo = set; root.flowCur = () => cur;
  };

  /* ---- custom cursor ---- */
  if (FINE && !RM) {
    const c = document.getElementById('cursor'); let x = 0, y = 0, tx = 0, ty = 0, on = false;
    document.body.classList.add('has-cursor');
    addEventListener('pointermove', e => { tx = e.clientX; ty = e.clientY; if (!on) { on = true; x = tx; y = ty; } c.classList.remove('hide'); c.classList.toggle('hot', !!e.target.closest('a,button,[data-tilt],.pg,.it,input,select,textarea,.stage3d')); });
    document.addEventListener('pointerleave', () => c.classList.add('hide'));
    (function loop() { x += (tx - x) * .22; y += (ty - y) * .22; c.style.transform = `translate3d(${x}px,${y}px,0)`; requestAnimationFrame(loop); })();
  }
})();
