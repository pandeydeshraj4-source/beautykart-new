'use strict';
/* BeautyKart core: helpers, API client, shared state, router, nav behaviour. */
(function () {
  const BK = (window.BK = window.BK || {});

  /* ---- settings you may want to edit ---- */
  BK.cfg = {
    phone: '8448913345', wa: '918448913345', email: 'beautykart.work@gmail.com',
    address: 'Main Market, Sant Nagar, Delhi 110084', hours: 'Monday to Saturday, 10 AM to 6 PM',
  };

  /* ---- helpers ---- */
  BK.$ = (s, r = document) => r.querySelector(s);
  BK.$$ = (s, r = document) => [...r.querySelectorAll(s)];
  BK.esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  BK.money = n => '₹' + Number(n || 0).toLocaleString('en-IN');
  BK.wait = ms => new Promise(r => setTimeout(r, ms));
  BK.date = t => new Date(t).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
  BK.store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (_) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} },
  };
  let toastT;
  BK.toast = (msg, err) => {
    const t = BK.$('#toast'); t.textContent = msg; t.classList.toggle('err', !!err); t.classList.add('show');
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 3600);
  };
  BK.api = async (path, method = 'GET', body) => {
    let r;
    try { r = await fetch(path, { method, credentials: 'same-origin', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined }); }
    catch (_) { throw new Error('Cannot reach the server. Start BeautyKart with "npm start" (or the .bat file) and refresh.'); }
    let d = {}; try { d = await r.json(); } catch (_) {}
    if (!r.ok) { const e = new Error(d.error || 'Something went wrong. Please try again.'); e.status = r.status; throw e; }
    return d;
  };
  BK.wa = text => `https://wa.me/${BK.cfg.wa}?text=${encodeURIComponent(text)}`;
  BK.svg = {
    arrow: '<svg viewBox="0 0 24 24"><path d="M4 12h16M14 6l6 6-6 6"/></svg>',
    left: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>', right: '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>',
    close: '<svg viewBox="0 0 24 24"><path d="M5 5l14 14M19 5L5 19"/></svg>',
    bookmark: '<svg class="fill" viewBox="0 0 24 24"><path d="M6 3h12v18l-6-4.5L6 21z"/></svg>',
    heart: '<svg viewBox="0 0 24 24"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>',
    chat: '<svg viewBox="0 0 24 24"><path d="M4 5h16v11H9l-5 4z"/></svg>',
    zoom: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 5 5M11 8v6M8 11h6"/></svg>',
  };

  /* ---- shared state (cart, saved pages and wishlist live in the browser; synced to your account when logged in) ---- */
  BK.me = null;
  BK.products = [];
  BK.cart = BK.store.get('bk_cart', []);
  BK.saved = BK.store.get('bk_saved', []);
  BK.wish = BK.store.get('bk_wish', []);
  const subs = [];
  BK.onChange = fn => subs.push(fn);
  const emit = () => subs.forEach(f => f());
  let syncT;
  BK.persist = () => {
    BK.store.set('bk_cart', BK.cart); BK.store.set('bk_saved', BK.saved); BK.store.set('bk_wish', BK.wish);
    BK.badges(); emit();
    if (BK.me) { clearTimeout(syncT); syncT = setTimeout(() => { BK.api('/api/shortlist', 'PUT', { items: BK.saved }).catch(() => {}); BK.api('/api/wishlist', 'PUT', { ids: BK.wish }).catch(() => {}); }, 800); }
  };
  BK.badges = () => {
    const set = (id, n) => { const b = BK.$(id); b.textContent = n; b.classList.toggle('on', n > 0); };
    set('#bag-n', BK.cart.reduce((s, i) => s + i.qty, 0)); set('#saved-n', BK.saved.length);
  };
  BK.isSaved = (b, p) => BK.saved.some(x => x.b === b && x.p === p);
  BK.toggleSaved = (b, p) => {
    const i = BK.saved.findIndex(x => x.b === b && x.p === p);
    if (i >= 0) BK.saved.splice(i, 1); else BK.saved.push({ b, p });
    BK.persist(); return i < 0;
  };
  BK.syncFromServer = async () => {
    if (!BK.me) return;
    try {
      const [s, w] = await Promise.all([BK.api('/api/shortlist'), BK.api('/api/wishlist')]);
      s.items.forEach(i => { if (!BK.isSaved(i.b, i.p)) BK.saved.push(i); });
      w.ids.forEach(id => { if (!BK.wish.includes(id)) BK.wish.push(id); });
      BK.persist();
    } catch (_) {}
  };
  BK.loadMe = async () => { try { BK.me = (await BK.api('/api/me')).user; } catch (_) { BK.me = null; } BK.$('#btn-account').classList.toggle('logged', !!BK.me); };
  BK.loadProducts = async () => { try { const d = await BK.api('/api/state'); BK.products = d.products; BK.payReady = d.payReady; } catch (_) { BK.products = []; } };

  /* ---- router ---- */
  BK.routes = {};
  const view = () => BK.$('#view');
  let current = '', booted = false, busy = false, token = 0;
  const parse = () => { const h = location.hash.replace(/^#\/?/, '').split('?')[0]; const parts = h.split('/').filter(Boolean).map(decodeURIComponent); return { name: parts[0] || 'home', args: parts.slice(1) }; };
  BK.go = path => { location.hash = '#/' + path; };
  BK.scrollToId = id => { const el = document.getElementById(id); if (el) { const y = el.getBoundingClientRect().top + scrollY - (BK.$('#nav').offsetHeight - 6); scrollTo({ top: y, behavior: BK.RM ? 'auto' : 'smooth' }); } };

  async function route() {
    const { name, args } = parse(), key = name + '/' + args.join('/');
    closeOverlays();
    // moving between sections of the same home/brand page only scrolls
    const sameBase = name === current && (name === 'home' || (name === 'brand' && args[0] === window.__lastArg0));
    if (booted && sameBase) { if (args[name === 'home' ? 0 : 1]) BK.scrollToId('sec-' + args[name === 'home' ? 0 : 1]); else scrollTo({ top: 0, behavior: 'smooth' }); return; }
    const my = ++token, cur = BK.$('#curtain');
    if (booted) { cur.className = 'cover'; await BK.wait(BK.RM ? 0 : 620); }
    if (my !== token) return;
    const fn = BK.routes[name] || BK.routes.notfound;
    view().innerHTML = '';
    document.body.dataset.route = name;
    window.__lastArg0 = args[0];
    try { await fn(args, view()); } catch (e) { console.error(e); view().innerHTML = `<section class="app"><div class="wrap"><h1>Something went wrong</h1><p class="sub">${BK.esc(e.message)}</p><a class="btn" href="#/home">Back to home</a></div></section>`; }
    current = name; scrollTo(0, 0);
    BK.mountFx(view());
    document.title = (BK.pageTitle ? BK.pageTitle + ' | ' : '') + 'BeautyKart'; BK.pageTitle = '';
    BK.navTone();
    if (booted) { cur.className = 'reveal'; await BK.wait(BK.RM ? 0 : 720); cur.className = ''; }
    booted = true;
    const target = args[name === 'home' ? 0 : name === 'brand' ? 1 : 99];
    if (target && BK.$('#sec-' + target)) setTimeout(() => BK.scrollToId('sec-' + target), 150);
    view().focus({ preventScroll: true });
  }
  BK.route = route;
  addEventListener('hashchange', route);

  /* ---- overlays ---- */
  const menu = BK.$('#menu'), menuButton = BK.$('#btn-menu');
  function setMenuOpen(open) {
    const wasOpen = document.body.classList.contains('menu-open');
    document.body.classList.toggle('menu-open', open);
    menuButton.setAttribute('aria-expanded', String(open));
    menuButton.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    menu.setAttribute('aria-hidden', String(!open));
    if (open && !wasOpen) BK.$('a', menu).focus();
    if (!open && wasOpen) menuButton.focus();
  }
  function closeOverlays() {
    setMenuOpen(false);
    if (BK.closeBag) BK.closeBag(); if (BK.closeReader) BK.closeReader(true); if (BK.closeSearch) BK.closeSearch();
  }
  BK.closeOverlays = closeOverlays;

  /* ---- nav behaviour: tone follows the section underneath, hides on scroll down, progress bar ---- */
  let lastY = 0, ticking = false;
  BK.navTone = () => {
    const nav = BK.$('#nav'); const els = document.elementsFromPoint(innerWidth / 2, nav.offsetHeight + 4);
    const s = els.find(e => e.classList && (e.classList.contains('sec') || e.classList.contains('app') || e.classList.contains('auth') || e.classList.contains('phead') || e.classList.contains('blk') || e.classList.contains('page-white') || e.classList.contains('foot')));
    let tone = 'black';
    if (s) tone = s.classList.contains('white') || s.classList.contains('app') || s.classList.contains('blk') || s.classList.contains('page-white') || s.classList.contains('foot') ? 'white' : s.classList.contains('red') ? 'red' : 'black';
    if (s && s.classList.contains('auth')) tone = innerWidth > 900 ? 'black' : 'black';
    nav.classList.remove('tone-white', 'tone-red'); if (tone !== 'black') nav.classList.add('tone-' + tone);
  };
  addEventListener('scroll', () => {
    if (ticking) return; ticking = true;
    requestAnimationFrame(() => {
      const y = scrollY, nav = BK.$('#nav');
      nav.classList.toggle('solid', y > 40);
      nav.classList.toggle('hide', y > lastY + 4 && y > 400 && !document.body.classList.contains('menu-open'));
      if (y < lastY - 4) nav.classList.remove('hide');
      document.body.classList.toggle('nav-hidden', nav.classList.contains('hide'));
      lastY = y;
      const max = document.documentElement.scrollHeight - innerHeight;
      BK.$('#progress').style.transform = `scaleX(${max > 0 ? Math.min(1, y / max) : 0})`;
      BK.navTone(); ticking = false;
    });
  }, { passive: true });
  addEventListener('resize', () => BK.navTone());

  menuButton.addEventListener('click', () => setMenuOpen(!document.body.classList.contains('menu-open')));
  menu.addEventListener('click', e => { if (e.target.closest('a')) setMenuOpen(false); });
  addEventListener('keydown', e => { if (e.key === 'Escape') closeOverlays(); });
})();
