'use strict';
/* Admin portal: overview, orders, products, customers, inbox, coupons, settings, outbox, activity. */
(function () {
  const BK = window.BK, { $, $$, esc, money } = BK;
  const msg = (f, t, ok) => BK.formMsg(f, t, ok), busy = (f, on) => BK.formBusy(f, on);
  const TABS = [['overview', 'Overview'], ['orders', 'Orders'], ['products', 'Products'], ['customers', 'Customers'], ['inbox', 'Inbox'], ['coupons', 'Coupons'], ['settings', 'Payments'], ['outbox', 'Outbox'], ['activity', 'Activity']];
  const fld = (label, name, attrs = '') => `<label class="field"><span>${label}</span><input name="${name}" ${attrs}></label>`;
  const table = (heads, rows, empty = 'Nothing here yet.') => rows.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr>${heads.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>` : `<p class="empty" style="color:var(--mute)">${empty}</p>`;
  let main, tab = 'overview';

  /* resize an uploaded image in the browser so the database stays small */
  const shrink = (file, max, type) => new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => { const im = new Image(); im.onload = () => { const k = Math.min(1, max / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height); res(c.toDataURL(type, .86)); }; im.onerror = () => rej(new Error('That file is not an image.')); im.src = r.result; };
    r.onerror = () => rej(new Error('Could not read the file.')); r.readAsDataURL(file);
  });

  BK.routes.admin = async ([t], v) => {
    BK.pageTitle = 'Admin';
    try { await BK.api('/api/admin/me'); } catch (_) {
      v.innerHTML = `<section class="auth"><div class="art-side"><canvas class="petals" data-n="20" aria-hidden="true"></canvas><h1 data-split class="float">Admin.</h1><p>Orders, products, customers and payments in one place.</p></div>
        <div class="form-side"><h2>Sign in</h2><form class="form" data-form="adminlogin" novalidate>${fld('Admin password', 'password', 'type="password" required autocomplete="current-password"')}<button class="btn" type="submit">Enter admin portal</button><p class="msg" role="status"></p></form><p class="alt">The password is the ADMIN_PASSWORD in your .env file.</p></div></section>`;
      return;
    }
    tab = TABS.some(x => x[0] === t) ? t : 'overview';
    v.innerHTML = `<section class="app"><div class="wrap" style="max-width:1500px"><h1>Admin.</h1><p class="sub">Signed in as the store owner.</p>
      <div class="adm"><aside>${TABS.map(([k, l]) => `<button data-tab="${k}" class="${k === tab ? 'on' : ''}">${l}</button>`).join('')}<button id="adm-out">Sign out</button></aside><div id="adm-main"></div></div></div></section>`;
    main = $('#adm-main', v);
    $('aside', v).addEventListener('click', async e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.id === 'adm-out') { await BK.api('/api/admin/logout', 'POST'); BK.toast('Signed out.'); return BK.go('home'); }
      tab = b.dataset.tab; $$('aside button', v).forEach(x => x.classList.toggle('on', x === b)); history.replaceState(null, '', '#/admin/' + tab); load();
    });
    load();
  };
  BK.forms.adminlogin = async f => { busy(f, true); try { await BK.api('/api/admin/login', 'POST', { password: f.password.value }); BK.route(); } catch (e) { msg(f, e.message, false); busy(f, false); } };

  async function load() {
    main.onclick = main.onchange = null;
    main.innerHTML = '<p class="empty" style="color:var(--mute)">Loading…</p>';
    try { await VIEWS[tab](); } catch (e) { if (e.status === 401) return BK.route(); main.innerHTML = `<p class="notice">${esc(e.message)}</p>`; }
  }
  const act = async (fn, ok) => { try { await fn(); if (ok) BK.toast(ok); load(); } catch (e) { BK.toast(e.message, true); } };

  const VIEWS = {
    async overview() {
      const d = await BK.api('/api/admin/dashboard'), max = Math.max(1, ...d.series.map(s => s.total));
      main.innerHTML = `<div class="kpis"><div class="kpi ${d.toVerify ? 'hot' : ''}"><b>${d.toVerify}</b><span>orders to verify</span></div><div class="kpi"><b>${d.today}</b><span>orders today</span></div><div class="kpi"><b>${money(d.revenue)}</b><span>confirmed revenue</span></div><div class="kpi"><b>${d.customers}</b><span>customers</span></div><div class="kpi"><b>${d.newInquiries}</b><span>new franchise enquiries</span></div><div class="kpi"><b>${d.subscribers}</b><span>subscribers</span></div></div>
        <div class="cols2"><div class="card"><h3 style="font-size:1.6rem">Revenue, last 7 days</h3><div class="bars">${d.series.map(s => `<div style="height:${Math.max(2, s.total / max * 100)}%"><span>${s.total ? money(s.total) : ''}</span></div>`).join('')}</div><div class="barlbl">${d.series.map(s => `<span>${new Date(s.day).toLocaleDateString('en-IN', { weekday: 'short' })}</span>`).join('')}</div></div>
        <div class="card stack"><h3 style="font-size:1.6rem">Low stock</h3>${d.lowStock.length ? d.lowStock.map(p => `<div class="sumrow"><span>${esc(p.name)}</span><b>${p.stock} left</b></div>`).join('') : '<p style="color:var(--mute)">All stocked up.</p>'}</div></div>
        <div class="card stack" style="margin-top:2rem"><h3 style="font-size:1.6rem">System</h3><p>Database: <b>${esc(d.dbFile)}</b>. Latest automatic backup: <b>${esc(d.lastBackup || 'none yet')}</b>. Email: <b>${d.mail ? 'connected' : 'not set up (messages go to Outbox)'}</b>.</p>
        <div class="toolbar"><a class="btn small" href="/api/admin/backup">Download database backup</a><a class="btn small ghost" style="--t:#000;--h:#000;color:#000" href="/api/admin/export/orders">Orders CSV</a><a class="btn small ghost" style="--t:#000;--h:#000;color:#000" href="/api/admin/export/customers">Customers CSV</a><a class="btn small ghost" style="--t:#000;--h:#000;color:#000" href="/api/admin/export/subscribers">Subscribers CSV</a></div></div>`;
    },
    async orders() {
      const draw = async () => {
        const st = $('#o-st').value, q = $('#o-q').value.trim();
        const d = await BK.api('/api/admin/orders?status=' + encodeURIComponent(st) + '&q=' + encodeURIComponent(q));
        $('#o-list').innerHTML = table(['Order', 'Customer', 'Items', 'Total', 'Status', 'Payment ref'], d.orders.map(o => `<tr><td><b>#${o.id}</b><br><small>${BK.date(o.at)}</small></td><td>${esc(o.name)}<br><small>${esc(o.phone)}<br>${esc(o.email)}</small><br><small>${esc(o.address)}</small></td><td>${o.items.map(i => `${esc(i.name)} × ${i.qty}`).join('<br>')}</td><td><b>${money(o.total)}</b>${o.coupon ? `<br><small>${esc(o.coupon)}</small>` : ''}</td>
          <td><select data-ost="${o.id}" aria-label="Status">${['Placed', 'Confirmed', 'Shipped', 'Delivered', 'Cancelled'].map(s => `<option ${s === o.status ? 'selected' : ''}>${s}</option>`).join('')}</select><br><input data-note="${o.id}" placeholder="Private note" value="${esc(o.note)}" style="margin-top:.4rem;font-size:.85rem"></td><td>${esc(o.utr)}</td></tr>`), 'No orders match.');
      };
      main.innerHTML = `<div class="toolbar"><select id="o-st"><option value="">All statuses</option>${['Placed', 'Confirmed', 'Shipped', 'Delivered', 'Cancelled'].map(s => `<option>${s}</option>`).join('')}</select><input id="o-q" type="search" placeholder="Search name, phone, order, UPI ref"><a class="mini" href="/api/admin/export/orders">Export CSV</a></div><p class="notice" style="margin-bottom:1rem">Check each UPI payment in your bank app, then set the order to Confirmed. Cancelling returns the stock.</p><div id="o-list"></div>`;
      let t; $('#o-st').addEventListener('change', draw); $('#o-q').addEventListener('input', () => { clearTimeout(t); t = setTimeout(draw, 250); });
      main.onchange = async e => {
        const s = e.target.closest('[data-ost]'), n = e.target.closest('[data-note]');
        try {
          if (s) { if (s.value === 'Cancelled' && !confirm('Cancel this order and return stock?')) return draw(); await BK.api('/api/admin/orders/' + s.dataset.ost, 'PATCH', { status: s.value }); BK.toast('Order updated.'); draw(); }
          if (n) { await BK.api('/api/admin/orders/' + n.dataset.note, 'PATCH', { note: n.value }); BK.toast('Note saved.'); }
        } catch (err) { BK.toast(err.message, true); draw(); }
      };
      draw();
    },
    async products() {
      const d = await BK.api('/api/admin/products'), hasDemo = d.products.some(p => p.demo);
      const form = (p = {}) => `<form class="pform form" data-form="product" data-id="${p.id || ''}" novalidate><h3 style="font-size:1.6rem">${p.id ? 'Edit product' : 'Add a product'}</h3>
        <div class="row2">${fld('Name', 'name', `required value="${esc(p.name || '')}"`)}${fld('Brand', 'brand', `value="${esc(p.brand || '')}"`)}</div>
        <div class="row2">${fld('Category (e.g. Lips, Eyes, Skincare)', 'category', `required value="${esc(p.category || '')}"`)}${fld('Stock', 'stock', `type="number" min="0" required value="${p.stock ?? 0}"`)}</div>
        <div class="row2">${fld('Selling price (₹)', 'price', `type="number" min="1" required value="${p.price || ''}"`)}${fld('MRP (₹, optional)', 'mrp', `type="number" min="0" value="${p.mrp || ''}"`)}</div>
        <label class="field"><span>Description</span><textarea name="description" maxlength="1500">${esc(p.description || '')}</textarea></label>
        <label class="field"><span>Photo (JPG, PNG or WebP). It is resized for you.</span><input type="file" name="file" accept="image/*"></label>
        <div class="toolbar"><label class="check"><input type="checkbox" name="featured" ${p.featured ? 'checked' : ''}><span>Featured on the home page</span></label><label class="check"><input type="checkbox" name="active" ${p.active === false ? '' : 'checked'}><span>Visible in the shop</span></label></div>
        <div class="toolbar"><button class="btn small" type="submit">${p.id ? 'Save changes' : 'Add product'}</button>${p.id ? '<button class="mini" type="button" data-cancel-edit>Cancel</button>' : ''}</div><p class="msg" role="status"></p></form>`;
      main.innerHTML = `<div id="pf">${form()}</div><div class="toolbar">${hasDemo ? '<button class="mini red" id="demo-rm">Remove demo products</button>' : '<button class="mini" id="demo-add">Load 8 demo products to preview the shop</button>'}</div>
        ${table(['', 'Product', 'Price', 'Stock', 'Shown', ''], d.products.map(p => `<tr><td style="width:56px">${p.img ? `<img src="${esc(p.img)}" alt="" style="width:48px;height:48px;object-fit:cover">` : ''}</td><td><b>${esc(p.name)}</b>${p.demo ? ' <small style="color:var(--red)">demo</small>' : ''}<br><small>${esc([p.brand, p.category].filter(Boolean).join(', '))}</small></td><td>${money(p.price)}</td><td>${p.stock}</td><td>${p.active ? 'Yes' : 'Hidden'}</td><td style="white-space:nowrap"><button class="mini" data-edit="${p.id}">Edit</button> <button class="mini red" data-del="${p.id}">Delete</button></td></tr>`), 'No products yet. Add your first one above.')}`;
      main.onclick = async e => {
        const ed = e.target.closest('[data-edit]'), del = e.target.closest('[data-del]');
        if (ed) { $('#pf').innerHTML = form(d.products.find(p => p.id === ed.dataset.edit)); scrollTo({ top: 0, behavior: 'smooth' }); }
        if (e.target.closest('[data-cancel-edit]')) $('#pf').innerHTML = form();
        if (del && confirm('Delete this product?')) act(() => BK.api('/api/admin/products/' + del.dataset.del, 'DELETE'), 'Product deleted.');
        if (e.target.closest('#demo-add')) act(() => BK.api('/api/admin/products/demo', 'POST'), 'Demo products added.');
        if (e.target.closest('#demo-rm')) act(() => BK.api('/api/admin/products/demo', 'DELETE'), 'Demo products removed.');
      };
    },
    async customers() {
      const d = await BK.api('/api/admin/customers');
      main.innerHTML = `<div class="toolbar"><a class="mini" href="/api/admin/export/customers">Export CSV</a></div>` + table(['Name', 'Contact', 'Orders', 'Spent', 'Joined', 'Last login'], d.customers.map(c => `<tr><td><b>${esc(c.name)}</b></td><td>${esc(c.email)}<br><small>${esc(c.phone)}</small></td><td>${c.orders}</td><td>${money(c.spent)}</td><td>${BK.date(c.joined)}</td><td>${c.lastLogin ? BK.date(c.lastLogin) : ''}</td></tr>`), 'No customers yet.');
    },
    async inbox() {
      const d = await BK.api('/api/admin/inbox');
      main.innerHTML = `<h3 style="font-size:1.8rem;margin-bottom:1rem">Franchise enquiries</h3>` + table(['When', 'Who', 'City and format', 'Message', 'Status'], d.inquiries.map(i => `<tr><td>${BK.date(i.at)}</td><td><b>${esc(i.name)}</b><br><small>${esc(i.phone)}<br>${esc(i.email)}</small></td><td>${esc(i.city)}<br><small>${esc(i.format)}</small></td><td>${esc(i.message)}</td><td><select data-inq="${i.id}">${['New', 'Contacted', 'Closed'].map(s => `<option ${s === i.status ? 'selected' : ''}>${s}</option>`).join('')}</select></td></tr>`), 'No enquiries yet.')
        + `<h3 style="font-size:1.8rem;margin:2.5rem 0 1rem">Subscribers (${d.subscribers.length})</h3><div class="toolbar"><a class="mini" href="/api/admin/export/subscribers">Export CSV</a></div>` + table(['Email', 'Joined'], d.subscribers.slice(0, 200).map(s => `<tr><td>${esc(s.email)}</td><td>${BK.date(s.at)}</td></tr>`), 'No subscribers yet.');
      main.onchange = e => { const s = e.target.closest('[data-inq]'); if (s) act(() => BK.api('/api/admin/inquiries/' + s.dataset.inq, 'PATCH', { status: s.value }), 'Updated.'); };
    },
    async coupons() {
      const d = await BK.api('/api/admin/coupons');
      main.innerHTML = `<form class="pform form" data-form="coupon" novalidate><h3 style="font-size:1.6rem">Add or update a coupon</h3><div class="row2">${fld('Code', 'code', 'required maxlength="24" placeholder="DIWALI10"')}${fld('Percent off (1 to 90)', 'percent', 'type="number" min="1" max="90" required')}</div>${fld('Note (private)', 'note', 'maxlength="120"')}<label class="check"><input type="checkbox" name="firstOrderOnly"><span>First order only</span></label><button class="btn small" type="submit" style="justify-self:start">Save coupon</button><p class="msg" role="status"></p></form>`
        + table(['Code', 'Discount', 'Rule', 'Active', ''], d.coupons.map(c => `<tr><td><b>${esc(c.code.toUpperCase())}</b><br><small>${esc(c.note)}</small></td><td>${c.percent}%</td><td>${c.firstOrderOnly ? 'First order only' : 'Any order'}</td><td>${c.active ? 'Yes' : 'Paused'}</td><td style="white-space:nowrap"><button class="mini" data-cp-toggle="${c.code}" data-on="${c.active ? 0 : 1}">${c.active ? 'Pause' : 'Resume'}</button> <button class="mini red" data-cp-del="${c.code}">Delete</button></td></tr>`), 'No coupons.');
      main.onclick = e => { const t = e.target.closest('[data-cp-toggle]'), x = e.target.closest('[data-cp-del]'); if (t) act(() => BK.api('/api/admin/coupons/' + t.dataset.cpToggle, 'PATCH', { active: t.dataset.on === '1' })); if (x && confirm('Delete this coupon?')) act(() => BK.api('/api/admin/coupons/' + x.dataset.cpDel, 'DELETE')); };
    },
    async settings() {
      const d = await BK.api('/api/admin/settings');
      main.innerHTML = `<p class="notice" style="margin-bottom:1.5rem">Customers pay by UPI and enter the transaction ID at checkout. Add your UPI ID and/or QR code here, otherwise checkout stays paused.</p>
        <form class="pform form" data-form="payset" novalidate style="max-width:640px">${fld('UPI ID', 'upi', `value="${esc(d.upi)}" placeholder="yourname@bank" autocomplete="off"`)}
        <label class="field"><span>UPI QR code image ${d.hasQr ? '(one is saved, upload to replace)' : ''}</span><input type="file" name="qr" accept="image/*"></label>${d.hasQr ? `<div class="toolbar"><img src="/api/img/qr?v=${Date.now()}" alt="Saved QR" style="width:150px;border:1.5px solid #000"><button type="button" class="mini red" data-rm-qr>Remove QR</button></div>` : ''}
        <button class="btn small" type="submit" style="justify-self:start">Save payment details</button><p class="msg" role="status"></p></form>
        <p style="margin-top:1.5rem;color:var(--mute)">Order emails go to <b>${esc(d.adminEmail)}</b>. Email sending is <b>${d.mail ? 'on' : 'off'}</b>. Change these in the .env file.</p>`;
      main.onclick = e => { if (e.target.closest('[data-rm-qr]') && confirm('Remove the QR code?')) act(() => BK.api('/api/admin/settings', 'POST', { qr: '' }), 'QR removed.'); };
    },
    async outbox() {
      const d = await BK.api('/api/admin/outbox');
      main.innerHTML = `<p class="notice" style="margin-bottom:1rem">${d.mail ? 'Every email the site sends is listed here, with delivery status.' : 'Email is not set up, so messages are only stored here. This includes password reset codes: read the code to a customer who asks.'}</p>` + (d.messages.length ? d.messages.map(m => `<div class="mailrow"><b>${esc(m.subject)}</b> <small>to ${esc(m.to)}, ${BK.date(m.at)}, ${m.sent ? 'sent' : m.error ? 'failed: ' + esc(m.error) : 'stored only'}</small><pre>${esc(m.body)}</pre></div>`).join('') : '<p class="empty" style="color:var(--mute)">No messages yet.</p>');
    },
    async activity() {
      const d = await BK.api('/api/admin/audit');
      main.innerHTML = table(['When', 'Who', 'Action', 'Detail'], d.log.map(l => `<tr><td>${BK.date(l.at)}</td><td>${esc(l.actor)}</td><td>${esc(l.action)}</td><td>${esc(l.detail)}</td></tr>`), 'No activity yet.');
    },
  };

  BK.forms.product = async f => {
    busy(f, true);
    try {
      const body = { name: f.name.value, brand: f.brand.value, category: f.category.value, price: f.price.value, mrp: f.mrp.value || 0, stock: f.stock.value, description: f.description.value, featured: f.featured.checked, active: f.active.checked };
      if (f.file.files[0]) body.img = await shrink(f.file.files[0], 900, 'image/jpeg');
      await BK.api(f.dataset.id ? '/api/admin/products/' + f.dataset.id : '/api/admin/products', f.dataset.id ? 'PATCH' : 'POST', body);
      BK.toast(f.dataset.id ? 'Product saved.' : 'Product added.'); load();
    } catch (e) { msg(f, e.message, false); busy(f, false); }
  };
  BK.forms.coupon = async f => { busy(f, true); try { await BK.api('/api/admin/coupons', 'POST', { code: f.code.value, percent: f.percent.value, note: f.note.value, firstOrderOnly: f.firstOrderOnly.checked }); BK.toast('Coupon saved.'); load(); } catch (e) { msg(f, e.message, false); busy(f, false); } };
  BK.forms.payset = async f => {
    busy(f, true);
    try { const body = { upi: f.upi.value }; if (f.qr.files[0]) body.qr = await shrink(f.qr.files[0], 700, 'image/png'); await BK.api('/api/admin/settings', 'POST', body); BK.toast('Payment details saved.'); load(); }
    catch (e) { msg(f, e.message, false); busy(f, false); }
  };
})();
