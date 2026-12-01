'use strict';
/* Public pages: home, brand, category, saved, policy, footer. */
(function () {
  const BK = window.BK, { $, $$, esc } = BK, C = BK.cat;
  BK.forms = {};
  document.addEventListener('submit', e => { const f = e.target.closest('form[data-form]'); if (f) { e.preventDefault(); const fn = BK.forms[f.dataset.form]; if (fn) fn(f); } });
  document.addEventListener('click', e => {
    const s = e.target.closest('[data-scroll]'); if (s) { e.preventDefault(); BK.scrollToId(s.dataset.scroll); }
    if (e.target.closest('[data-search-open]')) { e.preventDefault(); BK.openSearch(); }
  });
  const msg = (f, text, ok) => { const m = $('.msg', f); if (m) { m.textContent = text; m.className = 'msg ' + (ok ? 'ok' : 'err'); } };
  const busy = (f, on) => $$('button[type=submit]', f).forEach(b => { b.disabled = on; });
  BK.formMsg = msg; BK.formBusy = busy;

  /* ---- footer (shared) ---- */
  BK.footer = () => `
  <footer class="sec foot">
    <div class="wrap">
      <h2 class="foot-big" data-split aria-label="BeautyKart">Beauty<em>Kart</em></h2>
      <div class="foot-cols">
        <div data-r><h4>Stay in the loop</h4><p>New catalogue pages and launches, now and then. No spam.</p>
          <form class="news" data-form="news" novalidate><input type="email" name="email" placeholder="Your email" aria-label="Email address" required><button class="btn small" type="submit">Join</button></form><p class="msg" role="status"></p></div>
        <div data-r style="--d:1"><h4>Catalogues</h4><ul>${(C.brands || []).map(b => `<li><a href="#/brand/${b.id}">${esc(b.name)}</a></li>`).join('')}<li><a href="#/shop">Shop</a></li><li><a href="#/saved">Saved pages</a></li></ul></div>
        <div data-r style="--d:2"><h4>Account</h4><ul><li><a href="#/account">My account</a></li><li><a href="#/account/orders">Orders</a></li><li><a href="#/policy">Policies</a></li><li><a href="#/admin">Admin</a></li></ul></div>
        <div data-r style="--d:3"><h4>Visit or call</h4><ul><li>${esc(BK.cfg.address)}</li><li><a href="tel:+91${BK.cfg.phone}">+91 ${BK.cfg.phone}</a></li><li><a href="mailto:${BK.cfg.email}">${BK.cfg.email}</a></li><li>${esc(BK.cfg.hours)}</li><li><a href="${BK.wa('Hi BeautyKart, I have a question.')}" target="_blank" rel="noopener">Chat on WhatsApp</a></li></ul></div>
      </div>
      <div class="foot-end"><span>© ${new Date().getFullYear()} BeautyKart. Catalogue content belongs to the respective brands.</span><a href="#/policy">Terms, privacy and store policies</a></div>
    </div>
  </footer>`;
  BK.forms.news = async f => {
    busy(f, true); try { await BK.api('/api/newsletter', 'POST', { email: f.email.value }); msg(f, 'Thanks, you are on the list.', true); f.reset(); } catch (e) { msg(f, e.message, false); } busy(f, false);
  };

  const notFound = (v) => { v.innerHTML = `<section class="app"><div class="wrap"><h1>Page not found</h1><p class="sub">That page does not exist.</p><a class="btn" href="#/home">Back to home</a></div></section>` + BK.footer(); };
  BK.routes.notfound = async (a, v) => { await C.load(); notFound(v); };

  /* ---- home ---- */
  const RING = [['colors-queen', 1], ['mila-beaute', 1], ['natures-essence', 1], ['colors-queen', 7], ['mila-beaute', 27], ['colors-queen', 87], ['colors-queen', 58], ['mila-beaute', 64], ['natures-essence', 28]];
  const WORDS = ['Lipsticks', 'Kajal', 'Foundation', 'Nail polish', 'Serum', 'Sindoor', 'Brush sets', 'Body lotion', 'Highlighters', 'Facial kits', 'Sunscreen', 'Mascara'];
  BK.routes.home = async (args, v) => {
    await C.load();
    const total = C.totalPages(), secs = C.brands.reduce((s, b) => s + b.sections.length, 0);
    const feat = C.featured;
    const shelf = BK.products.slice(0, 4);
    v.innerHTML = `
    <section class="sec hero black" id="sec-top">
      <canvas class="petals" data-n="34" aria-hidden="true"></canvas>
      <div class="wrap">
        <div>
          <h1><span class="ln float" data-split="0">Beauty,</span><span class="ln it float" data-split="380">shade by</span><span class="ln float" data-split="760">shade.</span></h1>
          <p class="hero-copy" data-r style="--d:6">Flip through ${total} catalogue pages from Colors Queen, Mila Beauté and Nature’s Essence. Every lipstick, kajal, serum and sindoor, sorted by what it does.</p>
          <div class="hero-cta" data-r style="--d:7"><a class="btn" href="#/home/brands" data-magnetic>Open the catalogues ${BK.svg.arrow}</a><button class="btn ghost" data-search-open data-magnetic>Search a product</button></div>
        </div>
        <div class="stage3d" aria-label="Catalogue covers. Drag to turn." role="img">
          <div class="floor"></div>
          <div class="ring">${RING.map(([b, p], i) => `<div class="c" style="--i:${i}"><img src="${C.img(b, p)}" alt="" draggable="false"></div>`).join('')}</div>
          <span class="ring-hint">Drag to turn</span>
        </div>
      </div>
      <div class="hero-stats" data-r style="--d:8">
        <div><b data-count="${total}">0</b><span>catalogue pages</span></div>
        <div><b data-count="${C.brands.length}">0</b><span>brands</span></div>
        <div><b data-count="${C.categories.length}">0</b><span>categories</span></div>
        <div class="scroll-cue"><span>Scroll</span><i></i></div>
      </div>
    </section>

    <div class="marquee" aria-hidden="true"><div class="track">${[0, 1].map(() => WORDS.map(w => `<span>${w}</span>`).join('')).join('')}</div></div>

    <section class="sec white" id="sec-brands">
      <div class="wrap">
        <div class="sec-head"><span class="label" data-r>The catalogues</span><h2 data-split>Three catalogues, one counter.</h2><p data-r>Pick a brand to read it page by page, or jump straight to the section you need.</p></div>
        <div class="brands">${C.brands.map((b, i) => `
          <article class="bcard" data-r="flip" style="--d:${i}">
            <a class="cover" href="#/brand/${b.id}" aria-label="Open ${esc(b.name)}"><div class="tilt" data-tilt="9"><img src="${C.img(b.id, 1)}" alt="${esc(b.name)} catalogue cover" loading="lazy"><span class="tag">${b.pageCount} pages</span></div></a>
            <h3>${esc(b.name)}</h3><p>${esc(b.tagline)}. ${esc(b.about)}</p>
            <div class="meta"><span><b>${b.sections.length}</b> sections</span><span><b>${b.pageCount}</b> pages</span></div>
            <a class="btn small" href="#/brand/${b.id}" style="justify-self:start">Open catalogue ${BK.svg.arrow}</a>
          </article>`).join('')}</div>
      </div>
    </section>

    <section class="sec black" id="sec-categories">
      <div class="wrap">
        <div class="sec-head"><span class="label" data-r>Categories</span><h2 data-split>Find it by what it does.</h2><p data-r>Eight categories gather pages from every brand, so you can compare lipsticks with lipsticks and serums with serums.</p></div>
        <div class="cats">${C.categories.map((c, i) => `
          <a class="cat" href="#/category/${c.id}" data-r="flip" style="--d:${i % 4}" data-tilt="5">
            <img src="${C.img(c.cover[0], c.cover[1])}" alt="" loading="lazy">
            <span class="in"><h3>${esc(c.name)}</h3><small>${esc(c.blurb)}</small><span class="n"><span>${C.catCount(c.id)} pages from ${C.catBrands(c.id).length} brand${C.catBrands(c.id).length > 1 ? 's' : ''}</span>${BK.svg.arrow}</span></span>
          </a>`).join('')}</div>
      </div>
    </section>

    <section class="sec red" id="sec-launches">
      <canvas class="petals" data-n="22" data-colors="#ffffff,#000000,#8f0615" aria-hidden="true"></canvas>
      <div class="wrap">
        <div class="sec-head"><span class="label" data-r>New launches</span><h2 data-split>Just launched.</h2><p data-r>Cushion foundation, sun care, chrome eyeshadow and fresh facial kits, straight from the newest pages.</p></div>
        <div class="flow" id="flow">${feat.map(([b, p]) => `<div class="it"><img src="${C.img(b, p)}" alt="${esc(C.name(b))} page ${p}" draggable="false"></div>`).join('')}</div>
        <div class="flow-cap"><div><h3 id="flow-t"></h3><p id="flow-s"></p></div>
          <div class="arrows"><button class="arrow" data-flow="-1" aria-label="Previous">${BK.svg.left}</button><button class="arrow" data-flow="1" aria-label="Next">${BK.svg.right}</button><button class="btn" id="flow-open" style="margin-left:.6rem">Read this page</button></div></div>
      </div>
    </section>

    ${shelf.length ? `<section class="sec white" id="sec-shelves"><div class="wrap">
      <div class="sec-head"><span class="label" data-r>The shop</span><h2 data-split>From our shelves.</h2><p data-r>Ready to order today, with payment by UPI.</p></div>
      <div class="shelf">${shelf.map(BK.productCard).join('')}</div>
      <p style="margin-top:2.5rem"><a class="btn" href="#/shop">Visit the shop ${BK.svg.arrow}</a></p></div></section>` : ''}

    <section class="sec black" id="sec-search">
      <div class="wrap">
        <div class="sec-head"><span class="label" data-r>Search</span><h2 data-split>Looking for something specific?</h2><p data-r>Search every page by product name, item code, shade or ingredient.</p></div>
        <div data-r><div class="searchbox"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 5 5"/></svg><input id="home-q" type="search" placeholder="Try “kajal” or “vitamin c”" aria-label="Search the catalogues" autocomplete="off"></div>
        <div class="chips" id="home-chips">${['Matte lipstick', 'Kajal', 'Foundation', 'Nail polish', 'Vitamin C', 'Brush set', 'Sindoor', 'Body lotion'].map(c => `<button class="chip" data-q="${c}">${c}</button>`).join('')}</div></div>
        <p class="count-note" id="home-note"></p><div class="results" id="home-res"></div>
      </div>
    </section>

    <section class="sec white" id="sec-how">
      <div class="wrap">
        <div class="sec-head"><span class="label" data-r>How it works</span><h2 data-split>From page to doorstep.</h2></div>
        <div class="steps">
          <div class="step" data-r="flip"><span class="no">1</span><h3>Find the page</h3><p>Browse by brand or category, or search for a product, shade or item code.</p></div>
          <div class="step" data-r="flip" style="--d:1"><span class="no">2</span><h3>Save what you like</h3><p>Tap the bookmark on any page. Your list stays with you and syncs to your account when you log in.</p></div>
          <div class="step" data-r="flip" style="--d:2"><span class="no">3</span><h3>Send it to us</h3><p>Share your saved pages on WhatsApp, or buy from the shop when items are listed there.</p></div>
        </div>
      </div>
    </section>

    <section class="sec black" id="sec-franchise">
      <canvas class="petals" data-n="16" aria-hidden="true"></canvas>
      <div class="wrap fr-grid">
        <div><span class="label" data-r>Franchise and partners</span><h2 data-split style="margin-top:1.2rem">Open a BeautyKart counter.</h2>
          <p class="lead" data-r>Tell us about your city and the space you have. We will call you back with the formats that fit.</p>
          <ul class="fr-list" data-r><li>Flagship store, 600 to 1,000 sq. ft.</li><li>Kiosk or shop-in-shop</li><li>Distributor or reseller partner</li></ul></div>
        <form class="form" data-form="franchise" novalidate data-r="right">
          <div class="row2"><label class="field"><span>Your name</span><input name="name" required autocomplete="name"></label><label class="field"><span>Phone</span><input name="phone" type="tel" required autocomplete="tel"></label></div>
          <div class="row2"><label class="field"><span>Email</span><input name="email" type="email" required autocomplete="email"></label><label class="field"><span>City</span><input name="city" required></label></div>
          <label class="field"><span>Format you are interested in</span><select name="format"><option>Flagship store</option><option>Kiosk or shop-in-shop</option><option>Distributor or reseller</option></select></label>
          <label class="field"><span>Anything else we should know</span><textarea name="message" maxlength="1000"></textarea></label>
          <button class="btn" type="submit">Send enquiry</button><p class="msg" role="status"></p>
        </form>
      </div>
    </section>` + BK.footer();

    BK.ring($('.stage3d', v));
    const flow = $('#flow', v), cap = i => { const [b, p] = feat[i]; $('#flow-t', v).textContent = C.label(b, p).split(' / ')[0] === 'New launches' ? C.name(b) : C.name(b); $('#flow-s', v).textContent = `${C.label(b, p)}, page ${p}`; };
    BK.flow(flow, i => C.openReader(feat.map(([b, p]) => ({ b, p })), i, 'New launches'));
    flow.addEventListener('flow', e => cap(e.detail)); cap(0);
    $$('[data-flow]', v).forEach(b => b.addEventListener('click', () => flow.flowTo(flow.flowCur() + +b.dataset.flow)));
    $('#flow-open', v).addEventListener('click', () => C.openReader(feat.map(([b, p]) => ({ b, p })), flow.flowCur(), 'New launches'));
    C.bindSearch($('#home-q', v), $('#home-res', v), $('#home-note', v), $('#home-chips', v));
  };
  BK.forms.franchise = async f => {
    busy(f, true);
    try { await BK.api('/api/inquiries', 'POST', Object.fromEntries(new FormData(f))); msg(f, 'Thank you. We will call you back soon.', true); f.reset(); } catch (e) { msg(f, e.message, false); }
    busy(f, false);
  };

  /* ---- brand page ---- */
  const sectionBlock = (b, s, showBrandName) => {
    const scope = s.pages.map(p => ({ b: b.id, p }));
    const inGroups = new Set(s.groups.flatMap(g => g.pages)), openers = s.intro.filter(p => !inGroups.has(p));
    return `<div class="blk page-white" id="sec-${showBrandName ? b.id + '-' : ''}${s.id}">
      <div class="blk-head"><div><h2 data-split>${esc(s.name)}</h2><p data-r>${esc(s.desc)}</p></div>
        <button class="btn small" data-read-sec="${b.id}:${s.id}">Read this section ${BK.svg.arrow}</button></div>
      ${openers.length ? `<div class="grp"><h4>Introduction <small>${openers.length} page${openers.length > 1 ? 's' : ''}</small></h4>${C.grid(b.id, openers, scope, s.name)}</div>` : ''}
      ${s.groups.map(g => `<div class="grp"><h4>${esc(g.name)} <small>${g.pages.length} page${g.pages.length > 1 ? 's' : ''}</small></h4>${C.grid(b.id, g.pages, scope, s.name)}</div>`).join('')}
    </div>`;
  };
  document.addEventListener('click', e => {
    const r = e.target.closest('[data-read-sec]'); if (!r) return;
    const [bid, sid] = r.dataset.readSec.split(':'), b = C.by[bid], s = b.sections.find(x => x.id === sid);
    C.openReader(s.pages.map(p => ({ b: bid, p })), 0, s.name);
  });
  BK.routes.brand = async ([id], v) => {
    await C.load(); const b = C.by[id]; if (!b) return notFound(v);
    BK.pageTitle = b.name;
    const all = Array.from({ length: b.pageCount }, (_, i) => i + 1);
    v.innerHTML = `
    <section class="sec phead black"><div class="wrap">
      <div><div class="crumbs"><a href="#/home">Home</a><span><a href="#/home/brands">Catalogues</a></span><span>${esc(b.name)}</span></div>
        <h1 data-split class="float">${esc(b.name)}</h1><p class="lead" data-r>${esc(b.tagline)}. ${esc(b.about)}</p>
        <div class="facts" data-r><div><b data-count="${b.pageCount}">0</b><span>pages</span></div><div><b data-count="${b.sections.length}">0</b><span>sections</span></div></div>
        <div class="acts" data-r><button class="btn" id="read-all">Read from page 1 ${BK.svg.arrow}</button><a class="btn ghost" href="${BK.wa('Hi BeautyKart, I would like to enquire about ' + b.name + '.')}" target="_blank" rel="noopener">Ask on WhatsApp</a></div></div>
      <div class="side" data-r="flip"><div class="tilt" data-tilt="10"><img src="${C.img(b.id, 1)}" style="aspect-ratio:${b.ar}" alt="${esc(b.name)} cover"></div></div>
    </div></section>
    <nav class="subnav" aria-label="Sections">${b.sections.map(s => `<button class="chip" data-scroll="sec-${s.id}">${esc(s.name)}</button>`).join('')}<button class="chip" data-scroll="sec-all">All ${b.pageCount} pages</button></nav>
    ${b.sections.map(s => sectionBlock(b, s)).join('')}
    <div class="blk page-white" id="sec-all"><div class="blk-head"><div><h2 data-split>All ${b.pageCount} pages</h2><p data-r>The full catalogue in order, from cover to closing page.</p></div></div>${C.grid(b.id, all, null, 'Full catalogue')}</div>
    ${BK.footer()}`;
    $('#read-all', v).addEventListener('click', () => C.openReader(all.map(p => ({ b: b.id, p })), 0, 'Full catalogue'));
  };

  /* ---- category page ---- */
  BK.routes.category = async ([id], v) => {
    await C.load(); const c = C.categories.find(x => x.id === id); if (!c) return notFound(v);
    BK.pageTitle = c.name;
    const brands = C.brands.filter(b => b.sections.some(s => s.cat === id)), pages = C.catPages(id);
    v.innerHTML = `
    <section class="sec phead black"><div class="wrap">
      <div><div class="crumbs"><a href="#/home">Home</a><span><a href="#/home/categories">Categories</a></span><span>${esc(c.name)}</span></div>
        <h1 data-split class="float">${esc(c.name)}</h1><p class="lead" data-r>${esc(c.blurb)} Pages from ${brands.map(b => esc(b.name)).join(', ').replace(/, ([^,]*)$/, ' and $1')}.</p>
        <div class="facts" data-r><div><b data-count="${pages.length}">0</b><span>pages</span></div><div><b data-count="${brands.length}">0</b><span>brand${brands.length > 1 ? 's' : ''}</span></div></div>
        <div class="acts" data-r><button class="btn" id="read-cat">Read all ${c.name.toLowerCase()} pages ${BK.svg.arrow}</button></div></div>
      <div class="side" data-r="flip"><div class="tilt" data-tilt="10"><img src="${C.img(c.cover[0], c.cover[1])}" alt=""></div></div>
    </div></section>
    ${brands.length > 1 ? `<nav class="subnav" aria-label="Brands">${brands.map(b => `<button class="chip" data-scroll="sec-${b.id}">${esc(b.name)}</button>`).join('')}</nav>` : ''}
    ${brands.map(b => `<div class="page-white" id="sec-${b.id}"><div style="padding:clamp(3rem,6vw,5rem) var(--pad) 0"><h2 style="font-size:clamp(2.4rem,5vw,4rem)" data-split>${esc(b.name)}</h2></div>
      ${b.sections.filter(s => s.cat === id).map(s => sectionBlock(b, s, true)).join('')}</div>`).join('')}
    ${BK.footer()}`;
    $('#read-cat', v).addEventListener('click', () => C.openReader(pages, 0, c.name));
  };

  /* ---- saved pages ---- */
  async function renderSaved(v) {
    await C.load();
    const list = BK.saved.filter(x => C.by[x.b]), prods = BK.products.filter(p => BK.wish.includes(p.id));
    const byBrand = {}; list.forEach(x => (byBrand[x.b] = byBrand[x.b] || []).push(x.p));
    const text = 'Hi BeautyKart, I am interested in these catalogue pages:\n' + Object.entries(byBrand).map(([b, ps]) => `${C.name(b)}: page ${ps.sort((a, z) => a - z).join(', ')}`).join('\n') + '\nCould you share details and availability?';
    v.innerHTML = `<section class="app"><div class="wrap">
      <h1 data-split>Saved pages.</h1><p class="sub" data-r>${list.length ? `${list.length} page${list.length > 1 ? 's' : ''} saved. ${BK.me ? 'Synced to your account.' : '<a class="link-u" href="#/login" style="color:var(--red)">Log in</a> to keep them on every device.'}` : 'Tap the bookmark on any catalogue page to keep it here.'}</p>
      ${list.length ? `<div class="toolbar"><a class="btn" href="${BK.wa(text)}" target="_blank" rel="noopener">Send list on WhatsApp ${BK.svg.arrow}</a><button class="btn ghost" id="clear-saved" style="--t:#000;--h:#000;color:#000">Clear all</button></div>${C.gridMulti(list, 'Saved pages')}` : `<a class="btn" href="#/home/brands">Browse the catalogues ${BK.svg.arrow}</a>`}
      ${prods.length ? `<h2 style="margin:4rem 0 1.5rem;font-size:2.6rem">Saved products</h2><div class="shelf">${prods.map(BK.productCard).join('')}</div>` : ''}
    </div></section>` + BK.footer();
    const cl = $('#clear-saved', v); if (cl) cl.addEventListener('click', () => { BK.saved = []; BK.persist(); });
    BK.mountFx(v);
  }
  BK.routes.saved = async (a, v) => { BK.pageTitle = 'Saved pages'; await renderSaved(v); };
  BK.onChange(() => { if (document.body.dataset.route === 'saved' && !$('#reader').classList.contains('open')) renderSaved($('#view')); });

  /* ---- policy ---- */
  BK.routes.policy = async (a, v) => {
    BK.pageTitle = 'Policies';
    let html = ''; try { html = await (await fetch('assets/content/policy.html')).text(); } catch (_) { html = '<p>Could not load the policies. Please refresh.</p>'; }
    v.innerHTML = `<section class="app"><div class="wrap"><div class="policy"><header><h1 data-split>Terms, privacy and store policies.</h1><p class="sub" style="margin-top:1rem">Effective 28 November 2026</p></header>${html}</div></div></section>` + BK.footer();
  };
})();
