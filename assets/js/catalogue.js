'use strict';
/* Catalogue data, search, page grids and the full-screen page reader. */
(function () {
  const BK = window.BK, { $, $$, esc } = BK;
  const C = (BK.cat = { brands: [], by: {}, categories: [], featured: [], text: {}, info: {}, scopes: new Map() });
  let ready;
  const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’']/g, '');

  C.load = () => ready || (ready = Promise.all([
    fetch('assets/catalogues/catalogues.json').then(r => r.json()),
    fetch('assets/catalogues/sections.json').then(r => r.json()),
  ]).then(([raw, sec]) => {
    C.brands = sec.brands; C.categories = sec.categories; C.featured = sec.featured;
    sec.brands.forEach(b => { C.by[b.id] = b; });
    raw.forEach(b => b.pages.forEach(p => { C.text[b.id + ':' + p.number] = { t: p.text, n: norm(p.text) }; }));
    sec.brands.forEach(b => b.sections.forEach(s => s.groups.forEach(g => g.pages.forEach(p => {
      const k = b.id + ':' + p; (C.info[k] = C.info[k] || []).push({ sec: s, grp: g });
    })))); // a page may belong to several groups; label uses the first non-"new" one
    return C;
  }));
  C.img = (b, p) => `assets/catalogues/${b}-${String(p).padStart(3, '0')}.webp`;
  C.ar = b => (C.by[b] && C.by[b].ar) || '1';
  C.arNum = b => { const [w, h] = C.ar(b).split('/').map(Number); return h ? w / h : 1; };
  C.name = b => (C.by[b] ? C.by[b].name : b);
  C.label = (b, p) => {
    const list = C.info[b + ':' + p] || [], hit = list.find(x => x.sec.cat !== 'new') || list[0];
    if (!hit) { const br = C.by[b]; return br && br.extra.includes(p) ? (p === 1 ? 'Cover' : p === br.pageCount ? 'Closing page' : 'Introduction') : 'Catalogue'; }
    return hit.sec.name + (hit.grp.name && hit.grp.name !== 'Just launched' ? ' / ' + hit.grp.name : '');
  };
  C.totalPages = () => C.brands.reduce((s, b) => s + b.pageCount, 0);
  C.catPages = id => { const out = []; C.brands.forEach(b => b.sections.filter(s => s.cat === id).forEach(s => s.pages.forEach(p => out.push({ b: b.id, p })))); return out; };
  C.catCount = id => C.catPages(id).length;
  C.catBrands = id => C.brands.filter(b => b.sections.some(s => s.cat === id)).map(b => b.name);

  /* ---- search: every word must match page text, section or group names (accent-insensitive) ---- */
  C.search = q => {
    const toks = norm(q).split(/\s+/).filter(t => t.length > 1 || /\d/.test(t)); if (!toks.length) return [];
    const out = [];
    C.brands.forEach(b => {
      for (let p = 1; p <= b.pageCount; p++) {
        const d = C.text[b.id + ':' + p]; if (!d) continue;
        const lab = norm(C.label(b.id, p) + ' ' + b.name);
        let score = 0, ok = true;
        for (const t of toks) {
          const inText = d.n.split(t).length - 1, inLab = lab.includes(t) ? 1 : 0;
          if (!inText && !inLab) { ok = false; break; }
          score += inText + inLab * 6;
        }
        if (!ok) continue;
        if (toks.length > 1 && d.n.includes(toks.join(' '))) score += 8;
        out.push({ b: b.id, p, score, toks });
      }
    });
    return out.sort((a, z) => z.score - a.score).slice(0, 72);
  };
  C.snippet = r => {
    const d = C.text[r.b + ':' + r.p]; if (!d || !d.t.trim()) return 'Browse this page in the reader.';
    const src = d.t.replace(/\s+/g, ' '), n = norm(src), same = n.length === src.length;
    let at = -1; for (const t of r.toks) { const k = n.indexOf(t); if (k >= 0 && (at < 0 || k < at)) at = k; }
    const a = Math.max(0, (at < 0 ? 0 : at) - 40), z = Math.min(src.length, a + 170), sl = src.slice(a, z), nl = n.slice(a, z);
    const ranges = [];
    if (same) r.toks.forEach(t => { let k = 0; while ((k = nl.indexOf(t, k)) >= 0) { ranges.push([k, k + t.length]); k += t.length; } });
    ranges.sort((x, y) => x[0] - y[0]);
    let html = '', pos = 0;
    ranges.forEach(([s, e]) => { if (s < pos) return; html += esc(sl.slice(pos, s)) + '<mark>' + esc(sl.slice(s, e)) + '</mark>'; pos = e; });
    return (a > 0 ? '…' : '') + html + esc(sl.slice(pos)) + (z < src.length ? '…' : '');
  };
  C.resultsHTML = (res) => res.length ? res.map((r, i) => `
    <button class="rcard" data-result="${i}" style="--ar:${C.ar(r.b)}">
      <img src="${C.img(r.b, r.p)}" alt="" loading="lazy">
      <span><b>${esc(C.name(r.b))}, page ${r.p}</b><small>${esc(C.label(r.b, r.p))}</small><p>${C.snippet(r)}</p></span>
    </button>`).join('') : '';

  /* wire up a search input + results container; used on the home page and in the overlay */
  C.bindSearch = (input, box, note, chips) => {
    let t, last = [];
    const run = () => {
      const q = input.value.trim();
      if (q.length < 2) { box.innerHTML = ''; note.textContent = ''; last = []; return; }
      last = C.search(q);
      box.innerHTML = last.length ? C.resultsHTML(last) : `<p class="empty">No pages mention “${esc(q)}”. Try a shorter word, like “lip” or “serum”.</p>`;
      note.textContent = last.length ? `${last.length}${last.length === 72 ? '+' : ''} matching page${last.length > 1 ? 's' : ''}` : '';
      BK.mountFx(box);
    };
    input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(run, 160); });
    box.addEventListener('click', e => { const c = e.target.closest('[data-result]'); if (c) C.openReader(last.map(r => ({ b: r.b, p: r.p })), +c.dataset.result, 'Search results'); });
    if (chips) chips.addEventListener('click', e => { const c = e.target.closest('[data-q]'); if (c) { input.value = c.dataset.q; run(); input.focus(); } });
    return run;
  };

  /* ---- page grids ---- */
  let gid = 0;
  C.grid = (brandId, pages, scopeList, title = '') => {
    const key = 'g' + (++gid); C.scopes.set(key, scopeList || pages.map(p => ({ b: brandId, p })));
    return `<div class="pgs" style="--ar:${C.ar(brandId)}" data-scope="${key}" data-title="${esc(title)}">` + pages.map(p => `
      <div class="pg-wrap" data-r="flip">
        <button class="pg" data-open data-b="${brandId}" data-p="${p}" aria-label="${esc(C.name(brandId))} page ${p}"><img src="${C.img(brandId, p)}" alt="${esc(C.label(brandId, p))}" loading="lazy"><span class="pn">${p}</span></button>
        <button class="sv ${BK.isSaved(brandId, p) ? 'on' : ''}" data-save data-b="${brandId}" data-p="${p}" aria-label="Save page ${p}">${BK.svg.bookmark}</button>
      </div>`).join('') + '</div>';
  };
  C.gridMulti = (list, title = '') => { // pages from several brands in one grid
    const key = 'g' + (++gid); C.scopes.set(key, list);
    return `<div class="pgs" data-scope="${key}" data-title="${esc(title)}">` + list.map(x => `
      <div class="pg-wrap" data-r="flip" style="--ar:${C.ar(x.b)}">
        <button class="pg" data-open data-b="${x.b}" data-p="${x.p}" aria-label="${esc(C.name(x.b))} page ${x.p}"><img src="${C.img(x.b, x.p)}" alt="${esc(C.label(x.b, x.p))}" loading="lazy"><span class="pn">${esc(C.name(x.b).split(' ')[0])} ${x.p}</span></button>
        <button class="sv ${BK.isSaved(x.b, x.p) ? 'on' : ''}" data-save data-b="${x.b}" data-p="${x.p}" aria-label="Save page ${x.p}">${BK.svg.bookmark}</button>
      </div>`).join('') + '</div>';
  };
  document.addEventListener('click', e => {
    const sv = e.target.closest('[data-save]');
    if (sv) { e.preventDefault(); const on = BK.toggleSaved(sv.dataset.b, +sv.dataset.p); $$(`[data-save][data-b="${sv.dataset.b}"][data-p="${sv.dataset.p}"]`).forEach(x => x.classList.toggle('on', on)); BK.toast(on ? 'Page saved. Find it under the bookmark icon.' : 'Removed from saved pages.'); return; }
    const op = e.target.closest('[data-open]');
    if (op) {
      const g = op.closest('[data-scope]'), scope = g ? C.scopes.get(g.dataset.scope) : [{ b: op.dataset.b, p: +op.dataset.p }];
      const i = Math.max(0, scope.findIndex(x => x.b === op.dataset.b && x.p === +op.dataset.p));
      C.openReader(scope, i, (g && g.dataset.title) || op.dataset.title || '');
    }
  });

  /* ---- reader ---- */
  const R = { scope: [], i: 0, open: false, from: null };
  C.openReader = (scope, i = 0, title = '') => {
    if (!scope.length) return;
    R.scope = scope; R.i = i; R.title = title; R.from = document.activeElement;
    const el = $('#reader'), multi = new Set(scope.map(x => x.b)).size > 1;
    el.innerHTML = `
      <div class="rd-bar">
        <div class="rd-title"><b></b><span></span></div>
        <div class="rd-acts">
          <span class="rd-count"></span>
          <button class="rd-btn" data-rd="save" aria-label="Save this page">${BK.svg.bookmark}</button>
          <a class="rd-btn" data-rd="wa" target="_blank" rel="noopener" aria-label="Ask about this page on WhatsApp">${BK.svg.chat}</a>
          <button class="rd-btn" data-rd="zoom" aria-label="Zoom">${BK.svg.zoom}</button>
          <button class="rd-btn" data-rd="close" aria-label="Close reader">${BK.svg.close}</button>
        </div>
      </div>
      <div class="rd-stage">
        <button class="rd-nav prev" data-rd="prev" aria-label="Previous page">${BK.svg.left}</button>
        <div class="rd-book"></div>
        <button class="rd-nav next" data-rd="next" aria-label="Next page">${BK.svg.right}</button>
      </div>
      <div class="rd-thumbs" role="tablist">${scope.map((x, k) => `<button data-rd-go="${k}" style="--ar:${C.ar(x.b)}" aria-label="Page ${x.p}"><img src="${C.img(x.b, x.p)}" alt="" loading="lazy"></button>`).join('')}</div>`;
    el.classList.add('open'); el.setAttribute('aria-hidden', 'false'); R.open = true; document.body.style.overflow = 'hidden';
    show(i, 0); $('[data-rd="close"]', el).focus({ preventScroll: true });
  };
  function show(i, dir) {
    const el = $('#reader'), item = R.scope[i]; if (!item) return;
    R.i = i; const book = $('.rd-book', el), old = $('.pgimg', book);
    const img = new Image(); img.className = 'pgimg'; img.alt = `${C.name(item.b)}, page ${item.p}. ${C.label(item.b, item.p)}`; img.src = C.img(item.b, item.p); img.draggable = false; img.style.setProperty('--arn', C.arNum(item.b)); img.style.aspectRatio = C.ar(item.b);
    if (old) { if (dir && !BK.RM) { old.classList.add(dir > 0 ? 'leave-next' : 'leave-prev'); img.classList.add(dir > 0 ? 'enter-next' : 'enter-prev'); setTimeout(() => old.remove(), 600); } else old.remove(); }
    book.appendChild(img);
    $('.rd-title b', el).textContent = C.name(item.b);
    $('.rd-title span', el).textContent = C.label(item.b, item.p) + (R.title ? '  /  ' + R.title : '');
    $('.rd-count', el).textContent = `${i + 1} / ${R.scope.length}`;
    $('[data-rd="save"]', el).classList.toggle('on', BK.isSaved(item.b, item.p));
    $('[data-rd="wa"]', el).href = BK.wa(`Hi BeautyKart, I'm interested in ${C.name(item.b)} (${C.label(item.b, item.p)}), catalogue page ${item.p}. Could you share details and availability?`);
    $('[data-rd="prev"]', el).disabled = i === 0; $('[data-rd="next"]', el).disabled = i === R.scope.length - 1;
    $$('.rd-thumbs button', el).forEach((b, k) => b.classList.toggle('on', k === i));
    const on = $('.rd-thumbs .on', el); if (on) on.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
    [i - 1, i + 1].forEach(k => { if (R.scope[k]) new Image().src = C.img(R.scope[k].b, R.scope[k].p); });
  }
  const step = d => { const n = R.i + d; if (n >= 0 && n < R.scope.length) show(n, d); };
  C.closeReader = (silent) => {
    if (!R.open) return; const el = $('#reader'); el.classList.remove('open'); el.setAttribute('aria-hidden', 'true'); R.open = false; document.body.style.overflow = '';
    if (!silent && R.from && R.from.focus) R.from.focus({ preventScroll: true });
  };
  BK.closeReader = C.closeReader;
  $('#reader').addEventListener('click', e => {
    const b = e.target.closest('[data-rd]'), g = e.target.closest('[data-rd-go]');
    if (g) { const k = +g.dataset.rdGo; show(k, k > R.i ? 1 : -1); return; }
    if (b) {
      const a = b.dataset.rd;
      if (a === 'close') C.closeReader(); else if (a === 'prev') step(-1); else if (a === 'next') step(1);
      else if (a === 'save') { const it = R.scope[R.i]; const on = BK.toggleSaved(it.b, it.p); b.classList.toggle('on', on); BK.toast(on ? 'Page saved.' : 'Removed from saved pages.'); }
      else if (a === 'zoom') { const im = $('.pgimg.zoomed') || $('.pgimg'); if (im) im.classList.toggle('zoomed'); }
      return;
    }
    const im = e.target.closest('.pgimg');
    if (im) { const r = im.getBoundingClientRect(); im.style.setProperty('--zx', ((e.clientX - r.left) / r.width * 100) + '%'); im.style.setProperty('--zy', ((e.clientY - r.top) / r.height * 100) + '%'); im.classList.toggle('zoomed'); return; }
    if (e.target.classList.contains('rd-stage') || e.target.classList.contains('rd-book')) C.closeReader();
  });
  $('#reader').addEventListener('pointermove', e => { const im = $('.pgimg.zoomed'); if (im) { const r = im.getBoundingClientRect(); const book = $('.rd-book').getBoundingClientRect(); im.style.setProperty('--zx', Math.min(100, Math.max(0, (e.clientX - book.left) / book.width * 100)) + '%'); im.style.setProperty('--zy', Math.min(100, Math.max(0, (e.clientY - book.top) / book.height * 100)) + '%'); } });
  let sx = null;
  $('#reader').addEventListener('touchstart', e => { sx = e.touches.length === 1 ? e.touches[0].clientX : null; }, { passive: true });
  $('#reader').addEventListener('touchend', e => { if (sx == null) return; const dx = e.changedTouches[0].clientX - sx; if (Math.abs(dx) > 55 && !$('.pgimg.zoomed')) step(dx < 0 ? 1 : -1); sx = null; });
  addEventListener('keydown', e => {
    if (!R.open) return;
    if (e.key === 'ArrowRight') step(1); else if (e.key === 'ArrowLeft') step(-1);
    else if (e.key === 'Home') show(0, -1); else if (e.key === 'End') show(R.scope.length - 1, 1);
    else if (e.key === 'Escape') C.closeReader();
  });

  /* ---- search overlay ---- */
  const pop = $('#search-pop');
  BK.openSearch = async () => {
    await C.load();
    pop.innerHTML = `<button class="icon close" data-x aria-label="Close search">${BK.svg.close}</button>
      <div class="wrap"><div class="searchbox"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 5 5"/></svg><input type="search" placeholder="Search 225 pages" aria-label="Search the catalogues" autocomplete="off"></div>
      <div class="chips">${['Matte lipstick', 'Kajal', 'Foundation', 'Nail polish', 'Vitamin C', 'Brush set', 'Sindoor', 'Body lotion'].map(c => `<button class="chip" data-q="${c}">${c}</button>`).join('')}</div>
      <p class="count-note"></p><div class="results"></div></div>`;
    pop.classList.add('open'); pop.setAttribute('aria-hidden', 'false'); document.body.style.overflow = 'hidden';
    const input = $('input', pop); input.focus();
    C.bindSearch(input, $('.results', pop), $('.count-note', pop), $('.chips', pop));
  };
  BK.closeSearch = () => { if (!pop.classList.contains('open')) return; pop.classList.remove('open'); pop.setAttribute('aria-hidden', 'true'); if (!BK.$('#reader').classList.contains('open')) document.body.style.overflow = ''; };
  pop.addEventListener('click', e => { if (e.target.closest('[data-x]')) BK.closeSearch(); if (e.target.closest('[data-result]')) setTimeout(BK.closeSearch, 50); });
  $('#btn-search').addEventListener('click', BK.openSearch);
  addEventListener('keydown', e => { if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && !pop.classList.contains('open')) { e.preventDefault(); BK.openSearch(); } });
})();
