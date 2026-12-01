'use strict';
/* Shop, product page, bag drawer, checkout, login/signup/reset and My Account. */
(function () {
  const BK = window.BK, { $, $$, esc, money } = BK;
  const msg = (f, t, ok) => BK.formMsg(f, t, ok), busy = (f, on) => BK.formBusy(f, on);
  const fld = (label, name, attrs = '') => `<label class="field"><span>${label}</span><input name="${name}" ${attrs}></label>`;

  /* ---- placeholder art for products without a photo ---- */
  const ART = {
    Lips: '<rect x="30" y="86" width="40" height="62" rx="3" fill="#fff" stroke="#000" stroke-width="3"/><rect x="33" y="70" width="34" height="18" fill="#000"/><path d="M34 70V34c0-9 7-16 16-16s16 7 16 16v36z" fill="#d3081e" stroke="#000" stroke-width="3"/>',
    Eyes: '<rect x="40" y="10" width="20" height="132" rx="4" fill="#000" stroke="#fff" stroke-width="2" transform="rotate(14 50 80)"/><path d="M36 150l14-34 14 34z" fill="#d3081e" transform="rotate(14 50 80)"/>',
    Face: '<circle cx="50" cy="80" r="42" fill="#000" stroke="#fff" stroke-width="2"/><circle cx="50" cy="80" r="30" fill="#d3081e"/><path d="M30 70c8-14 30-18 40-6" stroke="#fff" stroke-width="3" fill="none" opacity=".7"/>',
    Nails: '<rect x="34" y="12" width="32" height="40" rx="3" fill="#000" stroke="#fff" stroke-width="2"/><rect x="42" y="52" width="16" height="10" fill="#fff"/><rect x="22" y="62" width="56" height="82" rx="12" fill="#d3081e" stroke="#000" stroke-width="3"/>',
    Skincare: '<rect x="34" y="62" width="32" height="86" rx="6" fill="#fff" stroke="#000" stroke-width="3"/><rect x="42" y="30" width="16" height="32" fill="#000"/><ellipse cx="50" cy="28" rx="10" ry="14" fill="#d3081e"/><rect x="38" y="90" width="24" height="26" fill="#d3081e"/>',
    Tools: '<rect x="44" y="70" width="12" height="80" rx="5" fill="#000" stroke="#fff" stroke-width="2"/><path d="M38 70c0-30 6-52 12-58 6 6 12 28 12 58z" fill="#d3081e" stroke="#000" stroke-width="3"/>',
  };
  BK.art = cat => `<svg class="art" viewBox="0 0 100 160" aria-hidden="true">${ART[cat] || ART[Object.keys(ART).find(k => (cat || '').toLowerCase().includes(k.toLowerCase()))] || ART.Lips}</svg>`;
  const pic = p => p.img ? `<img src="${esc(p.img)}" alt="${esc(p.name)}" loading="lazy">` : BK.art(p.category);
  const isWished = id => BK.wish.includes(id);

  BK.productCard = p => `
    <article class="pcard" data-r="flip">
      <div class="pic"><a href="#/product/${p.id}" aria-label="${esc(p.name)}" style="display:grid;place-items:center;width:100%;height:100%">${pic(p)}</a>
        ${p.demo ? '<span class="chip-demo">Demo item</span>' : p.stock <= 0 ? '<span class="chip-flag">Sold out</span>' : p.stock <= 5 ? `<span class="chip-flag">Only ${p.stock} left</span>` : ''}
        <button class="heart ${isWished(p.id) ? 'on' : ''}" data-wish="${p.id}" aria-label="Save product">${BK.svg.heart}</button></div>
      <h3><a href="#/product/${p.id}">${esc(p.name)}</a></h3>
      <div class="meta"><span>${esc([p.brand, p.category].filter(Boolean).join(', '))}</span><span class="price">${money(p.price)}${p.mrp > p.price ? `<s>${money(p.mrp)}</s>` : ''}</span></div>
      <button class="btn small" data-add="${p.id}" ${p.stock <= 0 ? 'disabled' : ''}>${p.stock <= 0 ? 'Sold out' : 'Add to bag'}</button>
    </article>`;

  document.addEventListener('click', e => {
    const a = e.target.closest('[data-add]'); if (a) { BK.addToCart(a.dataset.add, +(a.dataset.qty || 1)); return; }
    const w = e.target.closest('[data-wish]');
    if (w) { e.preventDefault(); const id = w.dataset.wish, i = BK.wish.indexOf(id); if (i >= 0) BK.wish.splice(i, 1); else BK.wish.push(id); BK.persist(); $$(`[data-wish="${id}"]`).forEach(x => x.classList.toggle('on', i < 0)); BK.toast(i < 0 ? 'Saved to your list.' : 'Removed from your list.'); }
  });

  /* ---- shop ---- */
  BK.routes.shop = async ([cat], v) => {
    BK.pageTitle = 'Shop'; await BK.loadProducts();
    const cats = [...new Set(BK.products.map(p => p.category))].sort();
    let list = BK.products.filter(p => !cat || p.category === cat);
    v.innerHTML = `<section class="app"><div class="wrap">
      <h1 data-split>The shop.</h1><p class="sub" data-r>Prepaid orders by UPI. Delivery in about 3 to 7 business days.</p>
      ${BK.products.length ? `<div class="toolbar"><div class="chips" style="margin:0"><a class="chip ${!cat ? 'on' : ''}" href="#/shop">All</a>${cats.map(c => `<a class="chip ${cat === c ? 'on' : ''}" href="#/shop/${encodeURIComponent(c)}">${esc(c)}</a>`).join('')}</div>
        <select id="sort" style="margin-left:auto" aria-label="Sort"><option value="f">Featured</option><option value="a">Price, low to high</option><option value="d">Price, high to low</option></select></div>
      <div class="shelf" id="shelf">${list.map(BK.productCard).join('')}</div>`
        : `<div class="card" style="max-width:44rem"><h3 style="font-size:2rem;margin-bottom:.8rem">The shelves are being stocked.</h3><p style="color:var(--mute);margin-bottom:1.4rem">Meanwhile, every item in the catalogues can be ordered through us. Save the pages you like and send them on WhatsApp.</p><div class="toolbar"><a class="btn" href="#/home/brands">Browse the catalogues ${BK.svg.arrow}</a><a class="btn ghost" style="--t:#000;--h:#000;color:#000" href="${BK.wa('Hi BeautyKart, I would like to order from the catalogues.')}" target="_blank" rel="noopener">Chat on WhatsApp</a></div></div>`}
    </div></section>` + BK.footer();
    const s = $('#sort', v); if (s) s.addEventListener('change', () => { const o = s.value; list = [...list].sort((x, y) => o === 'a' ? x.price - y.price : o === 'd' ? y.price - x.price : 0); $('#shelf', v).innerHTML = list.map(BK.productCard).join(''); BK.mountFx($('#shelf', v)); });
  };
  BK.routes.product = async ([id], v) => {
    await BK.loadProducts(); const p = BK.products.find(x => x.id === id);
    if (!p) { v.innerHTML = `<section class="app"><div class="wrap"><h1>Product not found</h1><p class="sub">It may have sold out or been removed.</p><a class="btn" href="#/shop">Back to the shop</a></div></section>` + BK.footer(); return; }
    BK.pageTitle = p.name;
    v.innerHTML = `<section class="app"><div class="wrap"><div class="detail">
      <div class="pic" data-r="flip"><div class="tilt" data-tilt="6" style="width:100%;height:100%;display:grid;place-items:center">${pic(p)}</div></div>
      <div><div class="crumbs" style="color:var(--mute)"><a href="#/shop">Shop</a><span><a href="#/shop/${encodeURIComponent(p.category)}">${esc(p.category)}</a></span></div>
        <h1 data-split>${esc(p.name)}</h1>
        <p class="price">${money(p.price)}${p.mrp > p.price ? `<s>${money(p.mrp)}</s>` : ''}</p>
        <p style="color:var(--mute);max-width:34rem;margin-bottom:1.6rem">${esc(p.description) || 'No description yet.'}</p>
        <p style="margin-bottom:1.4rem">${p.demo ? '<b style="color:var(--red)">Demo item. Not for sale.</b>' : p.stock <= 0 ? '<b style="color:var(--red)">Sold out</b>' : p.stock <= 5 ? `<b style="color:var(--red)">Only ${p.stock} left</b>` : 'In stock'}</p>
        <div class="toolbar"><button class="btn" data-add="${p.id}" ${p.stock <= 0 ? 'disabled' : ''}>Add to bag</button><button class="btn ghost" style="--t:#000;--h:#000;color:#000" data-wish="${p.id}">${isWished(p.id) ? 'Saved to your list' : 'Save for later'}</button></div>
        <p style="margin-top:2rem;color:var(--mute);font-size:.95rem">Prepaid only. All sales are final. See the <a class="link-u" style="color:var(--red)" href="#/policy">store policies</a>.</p></div>
    </div></div></section>` + BK.footer();
  };

  /* ---- bag drawer ---- */
  let coupon = null;
  const lines = () => BK.cart.map(i => ({ ...i, p: BK.products.find(p => p.id === i.id) })).filter(l => l.p);
  const totals = () => { const sub = lines().reduce((s, l) => s + l.p.price * l.qty, 0), off = coupon ? Math.round(sub * coupon.percent / 100) : 0; return { sub, off, total: sub - off }; };
  BK.addToCart = id => {
    const p = BK.products.find(x => x.id === id); if (!p) return BK.toast('That item is no longer available.', true);
    if (p.demo) return BK.toast('This is a demo item and cannot be ordered.', true);
    const l = BK.cart.find(x => x.id === id), have = l ? l.qty : 0;
    if (have + 1 > p.stock) return BK.toast(`Only ${p.stock} in stock.`, true);
    l ? l.qty++ : BK.cart.push({ id, qty: 1 }); BK.persist(); BK.openBag();
  };
  function renderBag() {
    BK.cart = BK.cart.filter(i => BK.products.some(p => p.id === i.id)); const ls = lines(), t = totals();
    $('.bag-panel').innerHTML = `
      <div class="bag-head"><h3>Your bag</h3><button class="x" data-close-bag aria-label="Close bag">${BK.svg.close}</button></div>
      <div class="bag-body">${ls.length ? ls.map(l => `<div class="bline"><div class="th">${pic(l.p)}</div><div><b>${esc(l.p.name)}</b><small>${money(l.p.price)}</small><div class="qty"><button data-q="-1" data-id="${l.p.id}" aria-label="Less">−</button><span>${l.qty}</span><button data-q="1" data-id="${l.p.id}" aria-label="More">+</button></div></div><div><b style="font-family:var(--sans);font-size:1rem">${money(l.p.price * l.qty)}</b><br><button class="link-u" style="font-size:.85rem;color:var(--mute)" data-rm="${l.p.id}">Remove</button></div></div>`).join('') : `<p class="empty">Your bag is empty.</p><a class="btn small" href="#/shop" data-close-bag>Visit the shop</a>`}</div>
      ${ls.length ? `<div class="bag-foot">
        <div class="coupon"><input id="cp" placeholder="Coupon code" value="${coupon ? esc(coupon.code) : ''}" aria-label="Coupon code"><button class="mini" id="cp-go">Apply</button></div>
        <div class="sumrow"><span>Subtotal</span><span>${money(t.sub)}</span></div>
        ${coupon ? `<div class="sumrow" style="color:var(--red)"><span>${esc(coupon.code)} (${coupon.percent}% off)</span><span>− ${money(t.off)}</span></div>` : ''}
        <div class="sumrow tot"><span>Total</span><span>${money(t.total)}</span></div>
        <a class="btn" href="#/checkout" data-close-bag>Checkout ${BK.svg.arrow}</a></div>` : ''}`;
  }
  BK.openBag = () => { renderBag(); const b = $('#bag'); b.classList.add('open'); b.setAttribute('aria-hidden', 'false'); document.body.style.overflow = 'hidden'; };
  BK.closeBag = () => { const b = $('#bag'); if (!b.classList.contains('open')) return; b.classList.remove('open'); b.setAttribute('aria-hidden', 'true'); if (!$('#reader').classList.contains('open')) document.body.style.overflow = ''; };
  $('#btn-bag').addEventListener('click', async () => { await BK.loadProducts(); BK.openBag(); });
  $('#bag').addEventListener('click', async e => {
    if (e.target.closest('[data-close-bag]')) { BK.closeBag(); return; }
    const q = e.target.closest('[data-q]'), rm = e.target.closest('[data-rm]');
    if (q) { const l = BK.cart.find(x => x.id === q.dataset.id), p = BK.products.find(x => x.id === q.dataset.id); const n = l.qty + +q.dataset.q; if (n < 1) BK.cart = BK.cart.filter(x => x !== l); else if (n > p.stock) BK.toast(`Only ${p.stock} in stock.`, true); else l.qty = n; BK.persist(); renderBag(); }
    if (rm) { BK.cart = BK.cart.filter(x => x.id !== rm.dataset.rm); BK.persist(); renderBag(); }
    if (e.target.closest('#cp-go')) {
      const code = $('#cp').value.trim(); if (!code) { coupon = null; renderBag(); return; }
      try { const c = await BK.api('/api/coupons/check', 'POST', { code, items: BK.cart }); coupon = { code: c.code, percent: c.percent }; BK.toast(`${c.code} applied.`); } catch (err) { coupon = null; BK.toast(err.message, true); }
      renderBag();
    }
  });

  /* ---- checkout ---- */
  const needLogin = (next) => { BK.next = next; BK.go('login'); };
  BK.routes.checkout = async (a, v) => {
    BK.pageTitle = 'Checkout'; await BK.loadProducts();
    if (!BK.me) return needLogin('checkout');
    const ls = lines(), t = totals();
    if (!ls.length) { v.innerHTML = `<section class="app"><div class="wrap"><h1>Your bag is empty</h1><p class="sub">Add something from the shop first.</p><a class="btn" href="#/shop">Visit the shop</a></div></section>`; return; }
    let pay = { qr: '', upi: '' }; try { pay = await BK.api('/api/payment'); } catch (_) {}
    const ready = Boolean(pay.qr || pay.upi), upiLink = pay.upi ? `upi://pay?pa=${encodeURIComponent(pay.upi)}&pn=BeautyKart&am=${t.total}&cu=INR&tn=BeautyKart%20order` : '';
    v.innerHTML = `<section class="app"><div class="wrap"><h1 data-split>Checkout.</h1><p class="sub" data-r>Pay by UPI, then enter the transaction ID. We confirm your order after checking the payment.</p>
      <div class="cols2"><form class="stack" data-form="order" novalidate>
        <label class="field"><span>Delivery address</span><textarea name="address" required>${esc(BK.me.address)}</textarea></label>
        <div class="card stack"><h3 style="font-size:1.6rem">Pay ${money(t.total)}</h3>
          ${ready ? `<div class="pay ${pay.qr ? '' : 'noqr'}">${pay.qr ? `<img src="${esc(pay.qr)}" alt="UPI QR code">` : ''}<div class="stack" style="gap:.6rem">${pay.upi ? `<p>UPI ID: <b>${esc(pay.upi)}</b></p>` : ''}<p style="color:var(--mute);font-size:.95rem">Scan the code or use the UPI ID in any UPI app. Pay the exact total.</p>${upiLink ? `<a class="btn small" href="${upiLink}" style="justify-self:start">Open UPI app</a>` : ''}</div></div>`
            : '<p class="notice">The store has not added payment details yet, so checkout is paused. Please contact us on WhatsApp.</p>'}
          ${fld('UPI transaction ID (UTR)', 'utr', 'required maxlength="30" autocomplete="off" placeholder="12 digit reference from your UPI app"')}</div>
        <label class="check"><input type="checkbox" name="agree" required><span>I understand that all sales are final and agree to the <a href="#/policy" target="_blank">store policies</a>.</span></label>
        <button class="btn" type="submit" ${ready ? '' : 'disabled'}>Place order</button><p class="msg" role="status"></p></form>
        <div class="card stack"><h3 style="font-size:1.6rem">Order summary</h3>${ls.map(l => `<div class="sumrow"><span>${esc(l.p.name)} × ${l.qty}</span><span>${money(l.p.price * l.qty)}</span></div>`).join('')}
          <div class="sumrow"><span>Subtotal</span><span>${money(t.sub)}</span></div>${coupon ? `<div class="sumrow" style="color:var(--red)"><span>${esc(coupon.code)}</span><span>− ${money(t.off)}</span></div>` : ''}
          <div class="sumrow tot"><span>Total</span><span>${money(t.total)}</span></div></div></div></div></section>`;
  };
  BK.forms.order = async f => {
    if (!f.agree.checked) return msg(f, 'Please accept the store policies.', false);
    busy(f, true);
    try {
      const { order } = await BK.api('/api/orders', 'POST', { items: BK.cart, address: f.address.value, utr: f.utr.value, coupon: coupon ? coupon.code : '' });
      BK.cart = []; coupon = null; BK.persist(); BK.lastOrder = order; BK.go('order/' + order.id);
    } catch (e) { msg(f, e.message, false); busy(f, false); }
  };
  BK.routes.order = async ([id], v) => {
    BK.pageTitle = 'Order received'; if (!BK.me) return needLogin('account/orders');
    let o = BK.lastOrder && BK.lastOrder.id === id ? BK.lastOrder : null;
    if (!o) { try { o = (await BK.api('/api/orders')).orders.find(x => x.id === id); } catch (_) {} }
    if (!o) { v.innerHTML = `<section class="app"><div class="wrap"><h1>Order not found</h1><a class="btn" href="#/account/orders">My orders</a></div></section>`; return; }
    v.innerHTML = `<section class="app"><div class="wrap" style="max-width:760px"><h1 data-split>Thank you.</h1><p class="sub" data-r>Order <b>#${o.id}</b> is placed. We will check your payment and confirm it soon. A copy was sent to ${esc(o.email)}.</p>
      <div class="order" data-r>${orderBody(o)}</div><div class="toolbar" style="margin-top:2rem"><a class="btn" href="#/account/orders">View my orders</a><a class="btn ghost" style="--t:#000;--h:#000;color:#000" href="#/home/brands">Keep browsing</a></div></div></section>` + BK.footer();
  };
  const STEPS = ['Placed', 'Confirmed', 'Shipped', 'Delivered'];
  function orderBody(o) {
    const idx = STEPS.indexOf(o.status);
    return `<header><h3>#${o.id}</h3><span class="status ${o.status}">${o.status}</span><span style="color:var(--mute)">${BK.date(o.at)}</span></header>
      ${o.status !== 'Cancelled' ? `<div class="track" aria-label="Order progress">${STEPS.map((s, k) => `<i class="${k <= idx ? 'on' : ''}" title="${s}"></i>`).join('')}</div>` : ''}
      <table class="otable">${o.items.map(i => `<tr><td>${esc(i.name)} × ${i.qty}</td><td>${money(i.price * i.qty)}</td></tr>`).join('')}${o.discount ? `<tr><td>Coupon ${esc(o.coupon)}</td><td>− ${money(o.discount)}</td></tr>` : ''}<tr><td><b>Total</b></td><td><b>${money(o.total)}</b></td></tr></table>
      <p style="color:var(--mute);font-size:.92rem">UPI reference ${esc(o.utr)}. Delivering to ${esc(o.address)}</p>`;
  }

  /* ---- auth ---- */
  const authShell = (title, sub, formHtml, alt) => `<section class="auth"><div class="art-side"><canvas class="petals" data-n="28" aria-hidden="true"></canvas><h1 data-split class="float">${title}</h1><p data-r>${sub}</p></div>
    <div class="form-side">${formHtml}<p class="alt">${alt}</p></div></section>`;
  BK.afterAuth = async () => { await BK.syncFromServer(); const n = BK.next; BK.next = ''; BK.go(n || 'account'); };
  BK.routes.login = async (a, v) => {
    BK.pageTitle = 'Log in'; if (BK.me) return BK.go('account');
    v.innerHTML = authShell('Welcome back.', 'Log in to see your orders and keep your saved pages on every device.', `<h2>Log in</h2><form class="form" data-form="login" novalidate>${fld('Email', 'email', 'type="email" required autocomplete="email"')}${fld('Password', 'password', 'type="password" required autocomplete="current-password"')}<button class="btn" type="submit">Log in</button><p class="msg" role="status"></p><a class="link-u" href="#/forgot" style="justify-self:start">Forgot your password?</a></form>`, 'New here? <a href="#/signup">Create an account</a>');
  };
  BK.forms.login = async f => {
    busy(f, true);
    try { BK.me = (await BK.api('/api/login', 'POST', { email: f.email.value, password: f.password.value })).user; await BK.loadMe(); await BK.afterAuth(); }
    catch (e) { msg(f, e.message, false); busy(f, false); }
  };
  BK.routes.signup = async (a, v) => {
    BK.pageTitle = 'Create account'; if (BK.me) return BK.go('account');
    v.innerHTML = authShell('Join BeautyKart.', 'Save catalogue pages, order from the shop and track every delivery.', `<h2>Create your account</h2><form class="form" data-form="signup" novalidate>
      ${fld('Full name', 'name', 'required autocomplete="name"')}<div class="row2">${fld('Email', 'email', 'type="email" required autocomplete="email"')}${fld('Mobile number', 'phone', 'type="tel" required maxlength="10" inputmode="numeric" autocomplete="tel-national"')}</div>
      <label class="field"><span>Delivery address</span><textarea name="address" required autocomplete="street-address"></textarea></label>${fld('Password (8 or more characters)', 'password', 'type="password" required minlength="8" autocomplete="new-password"')}
      <label class="check"><input type="checkbox" name="policy" required><span>I agree to the <a href="#/policy" target="_blank">store policies</a>.</span></label>
      <label class="check"><input type="checkbox" name="marketing"><span>Send me new launches by email (optional).</span></label>
      <button class="btn" type="submit">Create account</button><p class="msg" role="status"></p></form>`, 'Already registered? <a href="#/login">Log in</a>');
  };
  BK.forms.signup = async f => {
    busy(f, true);
    try { await BK.api('/api/signup', 'POST', { name: f.name.value, email: f.email.value, phone: f.phone.value, address: f.address.value, password: f.password.value, policy: f.policy.checked, marketing: f.marketing.checked }); await BK.loadMe(); await BK.afterAuth(); BK.toast('Welcome to BeautyKart.'); }
    catch (e) { msg(f, e.message, false); busy(f, false); }
  };
  BK.routes.forgot = async (a, v) => {
    BK.pageTitle = 'Reset password';
    v.innerHTML = authShell('Let’s get you back in.', 'We will send a 6-digit code to your email. It works for 15 minutes.', `<h2>Reset your password</h2>
      <form class="form" data-form="forgot" novalidate>${fld('Email', 'email', 'type="email" required autocomplete="email"')}<button class="btn" type="submit">Send code</button><p class="msg" role="status"></p></form>
      <form class="form" data-form="reset" novalidate hidden style="margin-top:1.4rem">${fld('6-digit code', 'code', 'required maxlength="6" inputmode="numeric" autocomplete="one-time-code"')}${fld('New password', 'password', 'type="password" required minlength="8" autocomplete="new-password"')}<button class="btn" type="submit">Set new password</button><p class="msg" role="status"></p></form>`, '<a href="#/login">Back to log in</a>');
  };
  BK.forms.forgot = async f => {
    busy(f, true);
    try { const d = await BK.api('/api/password/forgot', 'POST', { email: f.email.value }); msg(f, d.emailEnabled ? 'If that email has an account, a code is on its way.' : 'If that email has an account, a code was created. This store has not set up email yet, so please ask us (WhatsApp or phone) to read it to you.', true); const r = $('[data-form="reset"]'); r.hidden = false; r.dataset.email = f.email.value; } catch (e) { msg(f, e.message, false); }
    busy(f, false);
  };
  BK.forms.reset = async f => {
    busy(f, true);
    try { await BK.api('/api/password/reset', 'POST', { email: f.dataset.email, code: f.code.value, password: f.password.value }); BK.toast('Password changed. Please log in.'); BK.go('login'); } catch (e) { msg(f, e.message, false); busy(f, false); }
  };

  /* ---- account ---- */
  BK.routes.account = async ([tab = 'orders'], v) => {
    BK.pageTitle = 'My account'; if (!BK.me) return needLogin('account');
    const u = BK.me; let orders = [];
    try { orders = (await BK.api('/api/orders')).orders; } catch (_) {}
    const tabs = [['orders', 'Orders'], ['profile', 'Profile'], ['security', 'Security']];
    const body = tab === 'profile' ? `<form class="form" data-form="profile" style="max-width:560px" novalidate>${fld('Full name', 'name', `required value="${esc(u.name)}"`)}${fld('Mobile number', 'phone', `required maxlength="10" value="${esc(u.phone)}"`)}<label class="field"><span>Delivery address</span><textarea name="address" required>${esc(u.address)}</textarea></label>
        <label class="check"><input type="checkbox" name="marketing" ${u.marketing ? 'checked' : ''}><span>Email me about new launches.</span></label><p style="color:var(--mute)">Email: ${esc(u.email)}</p><button class="btn" type="submit" style="justify-self:start">Save changes</button><p class="msg" role="status"></p></form>`
      : tab === 'security' ? `<div class="cols2"><form class="form" data-form="chpw" novalidate><h3 style="font-size:1.8rem">Change password</h3>${fld('Current password', 'current', 'type="password" required autocomplete="current-password"')}${fld('New password', 'next', 'type="password" required minlength="8" autocomplete="new-password"')}<button class="btn" type="submit" style="justify-self:start">Update password</button><p class="msg" role="status"></p></form>
        <div class="stack"><div class="card stack"><h3 style="font-size:1.8rem">Log out</h3><button class="btn ghost" style="--t:#000;--h:#000;color:#000;justify-self:start" id="logout">Log out of this device</button></div>
        <form class="card form" data-form="delme" novalidate><h3 style="font-size:1.8rem">Delete account</h3><p style="color:var(--mute)">This removes your profile, saved pages and login. Past orders are kept for our records without a login.</p>${fld('Confirm with your password', 'password', 'type="password" required')}<button class="btn" type="submit" style="justify-self:start;--b:#000;--h:var(--red)">Delete my account</button><p class="msg" role="status"></p></form></div></div>`
      : orders.length ? `<div class="stack">${orders.map(o => `<div class="order" data-r>${orderBody(o)}${o.status === 'Placed' && Date.now() - o.at < 864e5 ? `<button class="mini red" style="justify-self:start" data-cancel="${o.id}">Cancel this order</button>` : ''}</div>`).join('')}</div>`
        : `<p class="empty" style="color:var(--mute)">No orders yet.</p><a class="btn" href="#/shop">Visit the shop</a>`;
    v.innerHTML = `<section class="app"><div class="wrap"><h1 data-split>Hello, ${esc(u.name.split(' ')[0])}.</h1><p class="sub" data-r>Manage your orders, details and saved pages.</p>
      <div class="tabs">${tabs.map(([k, l]) => `<a class="tab ${tab === k ? 'on' : ''}" href="#/account/${k}">${l}</a>`).join('')}<a class="tab" href="#/saved">Saved pages (${BK.saved.length})</a></div>${body}</div></section>` + BK.footer();
    const lo = $('#logout', v); if (lo) lo.addEventListener('click', async () => { await BK.api('/api/logout', 'POST'); BK.me = null; await BK.loadMe(); BK.toast('Logged out.'); BK.go('home'); });
    $$('[data-cancel]', v).forEach(b => b.addEventListener('click', async () => { if (!confirm('Cancel this order?')) return; try { await BK.api(`/api/orders/${b.dataset.cancel}/cancel`, 'POST'); BK.toast('Order cancelled.'); BK.route(); } catch (e) { BK.toast(e.message, true); } }));
  };
  BK.forms.profile = async f => { busy(f, true); try { BK.me = (await BK.api('/api/me', 'PATCH', { name: f.name.value, phone: f.phone.value, address: f.address.value, marketing: f.marketing.checked })).user; msg(f, 'Saved.', true); } catch (e) { msg(f, e.message, false); } busy(f, false); };
  BK.forms.chpw = async f => { busy(f, true); try { await BK.api('/api/me/password', 'POST', { current: f.current.value, next: f.next.value }); msg(f, 'Password updated.', true); f.reset(); } catch (e) { msg(f, e.message, false); } busy(f, false); };
  BK.forms.delme = async f => { if (!confirm('Delete your account permanently?')) return; busy(f, true); try { await BK.api('/api/me', 'DELETE', { password: f.password.value }); BK.me = null; BK.saved = []; BK.persist(); await BK.loadMe(); BK.toast('Your account was deleted.'); BK.go('home'); } catch (e) { msg(f, e.message, false); busy(f, false); } };
})();
