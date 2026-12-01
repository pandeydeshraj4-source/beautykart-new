'use strict';
/* BeautyKart server — zero npm dependencies. Needs Node.js 22.13+.  Run: node server.js */
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto'), zlib = require('zlib');

/* ---------- .env (auto-created on first run with a strong admin password) ---------- */
const ENV_FILE = path.join(__dirname, '.env');
let firstRunPassword = '';
if (!fs.existsSync(ENV_FILE) && !process.env.ADMIN_PASSWORD) {
  firstRunPassword = crypto.randomBytes(12).toString('base64url');
  let tpl = '';
  try { tpl = fs.readFileSync(path.join(__dirname, '.env.example'), 'utf8'); } catch (_) {}
  if (!/^ADMIN_PASSWORD=/m.test(tpl)) tpl = 'PORT=3000\nADMIN_PASSWORD=\nADMIN_EMAIL=\nGMAIL_USER=\nGMAIL_APP_PASSWORD=\nSECURE_COOKIES=0\n';
  try { fs.writeFileSync(ENV_FILE, tpl.replace(/^ADMIN_PASSWORD=.*$/m, 'ADMIN_PASSWORD=' + firstRunPassword), { mode: 0o600 }); }
  catch (e) { console.warn('Could not create .env:', e.message); }
}
try {
  fs.readFileSync(ENV_FILE, 'utf8').split(/\r?\n/).forEach(l => {
    const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  });
} catch (_) {}

const E = process.env;
const PORT = +E.PORT || 3000;
const ADMIN_PW = E.ADMIN_PASSWORD || '';
const ADMIN_EMAIL = E.ADMIN_EMAIL || 'beautykart.work@gmail.com';
const SECURE = E.SECURE_COOKIES === '1';
const TRUST_PROXY = E.TRUST_PROXY === '1';
const STORE_PHONE = E.STORE_PHONE || '+91 8448913345';

const { q, tx, getSetting, setSetting, audit, snapshot, BACKUP_DIR, DB_FILE } = require('./lib/db');
const { mail, enabled: MAIL_ON } = require('./lib/mail');

if (!ADMIN_PW) console.warn('WARNING: ADMIN_PASSWORD is empty in .env, so the admin portal is disabled.');

/* ---------- helpers ---------- */
const money = n => 'Rs.' + Number(n).toLocaleString('en-IN');
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const fail = (code, msg) => { const e = new Error(msg); e.code = code; return e; };
const RAW = Symbol('raw');
const hashPw = (p, salt = crypto.randomBytes(16).toString('hex')) => salt + ':' + crypto.scryptSync(p, salt, 64).toString('hex');
const checkPw = (p, stored) => {
  const [s, h] = String(stored).split(':'); if (!s || !h) return false;
  const a = Buffer.from(h, 'hex'), b = crypto.scryptSync(p, s, 64);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};
const safeEq = (a, b) => crypto.timingSafeEqual(Buffer.from(sha(String(a))), Buffer.from(sha(String(b))));
const clientIp = req => (TRUST_PROXY && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress || '?';
const cookies = req => Object.fromEntries(String(req.headers.cookie || '').split(';').map(c => c.trim().split('=')).filter(a => a[0]).map(a => [a[0], a.slice(1).join('=')]));
const cookie = (n, v, age) => `${n}=${v}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${age}${SECURE ? '; Secure' : ''}`;
const str = (v, max) => String(v == null ? '' : v).trim().slice(0, max);
const isEmail = e => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) && e.length <= 254;
const isPhone = p => /^[6-9]\d{9}$/.test(p);
const IMG_RE = /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/;

const buckets = new Map();
function limit(req, name, max, windowMs = 15 * 60 * 1000) {
  const k = name + ':' + clientIp(req), n = Date.now();
  const r = buckets.get(k);
  if (!r || n - r.t > windowMs) { buckets.set(k, { c: 1, t: n }); return; }
  if (++r.c > max) throw fail(429, 'Too many attempts. Please wait a few minutes and try again.');
}
setInterval(() => { const n = Date.now(); for (const [k, r] of buckets) if (n - r.t > 36e5) buckets.delete(k); }, 6e5).unref();
const failedLogins = new Map();
const lockCheck = key => { const r = failedLogins.get(key); if (r && Date.now() - r.t < 9e5 && r.c >= 6) throw fail(429, 'Too many wrong passwords. Try again in 15 minutes or reset your password.'); };
const lockHit = key => { const r = failedLogins.get(key); if (!r || Date.now() - r.t > 9e5) failedLogins.set(key, { c: 1, t: Date.now() }); else r.c++; };

/* ---------- auth context ---------- */
function ctx(req) {
  const c = cookies(req); let user = null, admin = false;
  if (c.bk_sid) {
    const s = q.get('SELECT user_id, expires_at FROM sessions WHERE token_hash = ?', sha(c.bk_sid));
    if (s && s.expires_at > Date.now()) user = q.get('SELECT * FROM users WHERE id = ?', s.user_id) || null;
  }
  if (c.bk_adm) {
    const a = q.get('SELECT expires_at FROM admin_sessions WHERE token_hash = ?', sha(c.bk_adm));
    if (a && a.expires_at > Date.now()) admin = true;
  }
  return { user, admin };
}
const needUser = x => { if (!x.user) throw fail(401, 'Please log in first.'); return x.user; };
const needAdmin = x => { if (!x.admin) throw fail(401, 'Admin login required.'); };
const pubUser = u => ({ name: u.name, email: u.email, phone: u.phone, address: u.address, marketing: !!u.marketing, joined: u.created_at });
function startSession(req, res, userId) {
  const t = crypto.randomBytes(32).toString('hex');
  q.run('INSERT INTO sessions(token_hash,user_id,created_at,expires_at,ip,ua) VALUES(?,?,?,?,?,?)', sha(t), userId, Date.now(), Date.now() + 30 * 864e5, clientIp(req), str(req.headers['user-agent'], 200));
  q.run('UPDATE users SET last_login_at = ? WHERE id = ?', Date.now(), userId);
  res.setHeader('Set-Cookie', cookie('bk_sid', t, 30 * 86400));
}

/* ---------- mappers ---------- */
const productOut = p => ({
  id: p.id, name: p.name, brand: p.brand, category: p.category, price: p.price, mrp: p.mrp, description: p.description,
  img: p.img ? `/api/img/product/${p.id}?v=${p.updated_at}` : '', stock: p.stock, featured: !!p.featured, demo: !!p.is_demo, active: !!p.active,
});
function withItems(orders) {
  if (!orders.length) return orders;
  const ids = orders.map(o => o.id), marks = ids.map(() => '?').join(',');
  const items = q.all(`SELECT order_id, product_id AS id, name, qty, price FROM order_items WHERE order_id IN (${marks}) ORDER BY id`, ...ids);
  const by = {}; items.forEach(i => (by[i.order_id] = by[i.order_id] || []).push({ id: i.id, name: i.name, qty: i.qty, price: i.price }));
  return orders.map(o => ({ id: o.id, email: o.email, name: o.name, phone: o.phone, address: o.address, utr: o.utr, coupon: o.coupon, subtotal: o.subtotal, discount: o.discount, total: o.total, status: o.status, note: o.note, at: o.created_at, updatedAt: o.updated_at, items: by[o.id] || [] }));
}
const orderText = (o, u) => `ORDER #${o.id}\nPlaced: ${new Date(o.at).toLocaleString('en-IN')}\nStatus: ${o.status}\n\nCUSTOMER\nName: ${u.name}\nEmail: ${u.email}\nPhone: ${u.phone}\nDelivery address: ${o.address}\n\nITEMS\n${o.items.map(i => `- ${i.name} x${i.qty} = ${money(i.price * i.qty)}`).join('\n')}\n\nTotal paid: ${money(o.total)}${o.coupon ? ' (coupon ' + o.coupon + ')' : ''}\nUPI transaction ID: ${o.utr}\n\nPlease verify this payment in your bank/UPI app, then mark the order "Confirmed" in the Admin Portal.`;

function couponFor(code, user, subtotal) {
  const c = q.get('SELECT * FROM coupons WHERE code = ?', code);
  if (!c || !c.active) throw fail(400, 'That coupon code is not valid.');
  if (c.expires_at && c.expires_at < Date.now()) throw fail(400, 'That coupon has expired.');
  if (c.first_order_only && user && q.get("SELECT 1 FROM orders WHERE user_id = ? AND status != 'Cancelled' LIMIT 1", user.id)) throw fail(400, `${c.code.toUpperCase()} is valid on your first order only.`);
  return { code: c.code.toUpperCase(), percent: c.percent, off: Math.round(subtotal * c.percent / 100) };
}

/* ---------- routes ---------- */
const routes = [];
const R = (m, p, h) => routes.push([m, new RegExp('^' + p + '$'), h]);

R('GET', '/api/health', () => ({ ok: true, time: Date.now() }));
R('GET', '/api/state', () => ({
  products: q.all('SELECT * FROM products WHERE active = 1 ORDER BY featured DESC, created_at DESC').map(productOut),
  payReady: Boolean(getSetting('qr') || getSetting('upi')),
  mail: MAIL_ON,
}));
R('GET', '/api/payment', (x) => ({ qr: getSetting('qr') ? '/api/img/qr?v=' + sha(getSetting('qr')).slice(0, 8) : '', upi: getSetting('upi') }));
R('GET', '/api/me', (x) => ({ user: x.user ? pubUser(x.user) : null }));
R('GET', '/api/img/(product|qr)(?:/([a-z0-9-]+))?', (x, m, res) => {
  let data = '';
  if (m[1] === 'qr') data = getSetting('qr');
  else { const p = q.get('SELECT img FROM products WHERE id = ?', m[2] || ''); data = p ? p.img : ''; }
  const mt = data.match(/^data:(image\/[a-z]+);base64,(.*)$/s);
  if (!mt) throw fail(404, 'No image.');
  const buf = Buffer.from(mt[2], 'base64');
  res.writeHead(200, { 'Content-Type': mt[1], 'Content-Length': buf.length, 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox" });
  res.end(buf); return RAW;
});

/* --- accounts --- */
R('POST', '/api/signup', (x, m, res, b, req) => {
  limit(req, 'signup', 10);
  const n = str(b.name, 80), e = str(b.email, 254).toLowerCase(), ph = str(b.phone, 20), a = str(b.address, 400), p = String(b.password || '');
  if (!n || !e || !ph || !a || !p) throw fail(400, 'Please fill in all the details.');
  if (!isEmail(e)) throw fail(400, 'Enter a valid email address.');
  if (!isPhone(ph)) throw fail(400, 'Enter a valid 10-digit mobile number.');
  if (p.length < 8) throw fail(400, 'Password must be at least 8 characters.');
  if (p.length > 200) throw fail(400, 'Password is too long.');
  if (!b.policy) throw fail(400, 'Please accept the policies to continue.');
  if (q.get('SELECT 1 FROM users WHERE email = ?', e)) throw fail(409, 'This email is already registered. Please log in.');
  const r = q.run('INSERT INTO users(name,email,phone,address,pass_hash,marketing,created_at) VALUES(?,?,?,?,?,?,?)', n, e, ph, a, hashPw(p), b.marketing ? 1 : 0, Date.now());
  if (b.marketing) q.run('INSERT OR IGNORE INTO subscribers(email,created_at) VALUES(?,?)', e, Date.now());
  startSession(req, res, r.lastInsertRowid);
  mail(e, 'Welcome to BeautyKart', `Hi ${n},\n\nYour BeautyKart account is ready. You can now save catalogue pages, shop and track your orders.\n\nNeed help? Call ${STORE_PHONE} or reply to this email.\n\nBeautyKart, Main Market, Sant Nagar, Delhi 110084`);
  return { user: pubUser(q.get('SELECT * FROM users WHERE id = ?', r.lastInsertRowid)) };
});
R('POST', '/api/login', (x, m, res, b, req) => {
  limit(req, 'login', 20);
  const e = str(b.email, 254).toLowerCase(); lockCheck(e);
  const u = q.get('SELECT * FROM users WHERE email = ?', e);
  if (!u || !checkPw(String(b.password || ''), u.pass_hash)) { lockHit(e); throw fail(401, 'Incorrect email or password.'); }
  failedLogins.delete(e); startSession(req, res, u.id);
  return { user: pubUser(u) };
});
R('POST', '/api/logout', (x, m, res, b, req) => {
  const c = cookies(req); if (c.bk_sid) q.run('DELETE FROM sessions WHERE token_hash = ?', sha(c.bk_sid));
  res.setHeader('Set-Cookie', cookie('bk_sid', '', 0)); return { ok: true };
});
R('PATCH', '/api/me', (x, m, res, b) => {
  const u = needUser(x);
  const n = b.name != null ? str(b.name, 80) : u.name, ph = b.phone != null ? str(b.phone, 20) : u.phone, a = b.address != null ? str(b.address, 400) : u.address;
  if (!n || !a) throw fail(400, 'Name and address cannot be empty.');
  if (!isPhone(ph)) throw fail(400, 'Enter a valid 10-digit mobile number.');
  const mk = b.marketing != null ? (b.marketing ? 1 : 0) : u.marketing;
  q.run('UPDATE users SET name=?, phone=?, address=?, marketing=? WHERE id=?', n, ph, a, mk, u.id);
  if (b.marketing != null) { b.marketing ? q.run('INSERT OR IGNORE INTO subscribers(email,created_at) VALUES(?,?)', u.email, Date.now()) : q.run('DELETE FROM subscribers WHERE email = ?', u.email); }
  return { user: pubUser(q.get('SELECT * FROM users WHERE id = ?', u.id)) };
});
R('POST', '/api/me/password', (x, m, res, b, req) => {
  const u = needUser(x); limit(req, 'chpw', 10);
  if (!checkPw(String(b.current || ''), u.pass_hash)) throw fail(401, 'Your current password is not correct.');
  const p = String(b.next || ''); if (p.length < 8 || p.length > 200) throw fail(400, 'New password must be 8 to 200 characters.');
  q.run('UPDATE users SET pass_hash = ? WHERE id = ?', hashPw(p), u.id);
  const keep = sha(cookies(req).bk_sid || ''); q.run('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?', u.id, keep);
  return { ok: true };
});
R('DELETE', '/api/me', (x, m, res, b, req) => {
  const u = needUser(x); limit(req, 'delme', 5);
  if (!checkPw(String(b.password || ''), u.pass_hash)) throw fail(401, 'Password is not correct.');
  q.run('DELETE FROM subscribers WHERE email = ?', u.email); q.run('DELETE FROM users WHERE id = ?', u.id);
  res.setHeader('Set-Cookie', cookie('bk_sid', '', 0)); return { ok: true };
});
R('POST', '/api/password/forgot', async (x, m, res, b, req) => {
  limit(req, 'forgot', 6);
  const e = str(b.email, 254).toLowerCase(), u = isEmail(e) ? q.get('SELECT * FROM users WHERE email = ?', e) : null;
  if (u) {
    const code = String(crypto.randomInt(0, 1e6)).padStart(6, '0');
    q.run('INSERT INTO reset_codes(user_id,code_hash,expires_at,attempts) VALUES(?,?,?,0) ON CONFLICT(user_id) DO UPDATE SET code_hash=excluded.code_hash, expires_at=excluded.expires_at, attempts=0', u.id, sha(code + ':' + u.id), Date.now() + 15 * 60 * 1000);
    mail(u.email, 'Your BeautyKart password reset code', `Hi ${u.name},\n\nYour password reset code is ${code}. It works for 15 minutes.\n\nIf you did not ask for this, you can ignore this email.`);
  }
  return { ok: true, emailEnabled: MAIL_ON };
});
R('POST', '/api/password/reset', (x, m, res, b, req) => {
  limit(req, 'reset', 12);
  const e = str(b.email, 254).toLowerCase(), u = q.get('SELECT * FROM users WHERE email = ?', e), p = String(b.password || '');
  if (p.length < 8 || p.length > 200) throw fail(400, 'New password must be 8 to 200 characters.');
  const bad = () => fail(400, 'That code is not correct or has expired. Ask for a new one.');
  if (!u) throw bad();
  const r = q.get('SELECT * FROM reset_codes WHERE user_id = ?', u.id);
  if (!r || r.expires_at < Date.now() || r.attempts >= 5) throw bad();
  if (sha(str(b.code, 10) + ':' + u.id) !== r.code_hash) { q.run('UPDATE reset_codes SET attempts = attempts + 1 WHERE user_id = ?', u.id); throw bad(); }
  tx(() => { q.run('UPDATE users SET pass_hash = ? WHERE id = ?', hashPw(p), u.id); q.run('DELETE FROM reset_codes WHERE user_id = ?', u.id); q.run('DELETE FROM sessions WHERE user_id = ?', u.id); });
  return { ok: true };
});

/* --- saved catalogue pages & wishlist --- */
R('GET', '/api/shortlist', (x) => ({ items: q.all('SELECT brand AS b, page AS p FROM shortlist WHERE user_id = ? ORDER BY created_at', needUser(x).id) }));
R('PUT', '/api/shortlist', (x, m, res, b) => {
  const u = needUser(x), items = (Array.isArray(b.items) ? b.items : []).slice(0, 300).filter(i => i && /^[a-z0-9-]{1,40}$/.test(i.b) && Number.isInteger(+i.p) && +i.p >= 1 && +i.p <= 999);
  tx(() => { q.run('DELETE FROM shortlist WHERE user_id = ?', u.id); items.forEach((i, k) => q.run('INSERT OR IGNORE INTO shortlist(user_id,brand,page,created_at) VALUES(?,?,?,?)', u.id, i.b, +i.p, Date.now() + k)); });
  return { ok: true, count: items.length };
});
R('GET', '/api/wishlist', (x) => ({ ids: q.all('SELECT product_id FROM wishlist WHERE user_id = ?', needUser(x).id).map(r => r.product_id) }));
R('PUT', '/api/wishlist', (x, m, res, b) => {
  const u = needUser(x), ids = (Array.isArray(b.ids) ? b.ids : []).slice(0, 200).map(String);
  tx(() => { q.run('DELETE FROM wishlist WHERE user_id = ?', u.id); ids.forEach(id => { if (q.get('SELECT 1 FROM products WHERE id = ?', id)) q.run('INSERT OR IGNORE INTO wishlist(user_id,product_id,created_at) VALUES(?,?,?)', u.id, id, Date.now()); }); });
  return { ok: true };
});

/* --- orders --- */
R('POST', '/api/coupons/check', (x, m, res, b, req) => {
  limit(req, 'coupon', 40);
  const items = Array.isArray(b.items) ? b.items : [];
  let sub = 0; for (const it of items) { const p = q.get('SELECT price FROM products WHERE id = ? AND active = 1', String(it.id)); if (p) sub += p.price * Math.max(0, Math.floor(+it.qty || 0)); }
  const c = couponFor(str(b.code, 40), x.user, sub); return { code: c.code, percent: c.percent, off: c.off };
});
R('GET', '/api/orders', (x) => ({ orders: withItems(q.all('SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC', needUser(x).id)) }));
R('POST', '/api/orders', (x, m, res, b, req) => {
  const u = needUser(x); limit(req, 'order', 20);
  if (!getSetting('qr') && !getSetting('upi')) throw fail(503, 'Checkout is unavailable until the store adds a UPI QR code or UPI ID.');
  const items = Array.isArray(b.items) ? b.items : [];
  if (!items.length || items.length > 50) throw fail(400, 'Your bag is empty.');
  const utr = str(b.utr, 40).toUpperCase();
  if (!/^[A-Z0-9]{8,30}$/.test(utr)) throw fail(400, 'Enter a valid UPI transaction ID (8 to 30 letters or numbers).');
  const address = str(b.address, 400); if (!address) throw fail(400, 'Please enter a delivery address.');
  const id = 'BK' + crypto.randomBytes(4).toString('hex').toUpperCase();
  const order = tx(() => {
    if (q.get("SELECT 1 FROM orders WHERE utr = ? AND status != 'Cancelled'", utr)) throw fail(409, 'This transaction ID was already used for another order.');
    const lines = [];
    for (const it of items) {
      const qty = Math.floor(+it.qty), p = q.get('SELECT * FROM products WHERE id = ? AND active = 1', String(it.id));
      if (!p || !(qty >= 1) || qty > 99) throw fail(400, 'One of the items in your bag is no longer available.');
      if (q.run('UPDATE products SET stock = stock - ?, updated_at = ? WHERE id = ? AND stock >= ?', qty, Date.now(), p.id, qty).changes !== 1) throw fail(409, `Sorry, "${p.name}" does not have enough stock.`);
      lines.push({ id: p.id, name: p.name, qty, price: p.price });
    }
    const sub = lines.reduce((s, l) => s + l.price * l.qty, 0);
    let coupon = '', off = 0;
    if (b.coupon) { const c = couponFor(str(b.coupon, 40), u, sub); coupon = c.code; off = c.off; }
    const now = Date.now();
    q.run('INSERT INTO orders(id,user_id,email,name,phone,address,utr,coupon,subtotal,discount,total,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)', id, u.id, u.email, u.name, u.phone, address, utr, coupon, sub, off, sub - off, 'Placed', now, now);
    lines.forEach(l => q.run('INSERT INTO order_items(order_id,product_id,name,qty,price) VALUES(?,?,?,?,?)', id, l.id, l.name, l.qty, l.price));
    return withItems([q.get('SELECT * FROM orders WHERE id = ?', id)])[0];
  });
  const text = orderText(order, u);
  mail(ADMIN_EMAIL, 'New BeautyKart order #' + order.id, text);
  mail(u.email, 'Your BeautyKart order #' + order.id + ' is received', `Hi ${u.name},\n\nThank you for your order! We will check your payment and confirm shortly.\n\n` + text.split('\n\nPlease verify')[0] + `\n\nQuestions? Call ${STORE_PHONE}.\nTo cancel within 24 hours, open My Account on our website.`);
  return { order };
});
R('POST', '/api/orders/([A-Z0-9]+)/cancel', (x, m) => {
  const u = needUser(x), o = q.get('SELECT * FROM orders WHERE id = ? AND user_id = ?', m[1], u.id);
  if (!o) throw fail(404, 'Order not found.');
  if (o.status !== 'Placed') throw fail(400, 'This order can no longer be cancelled online. Please contact customer service.');
  if (Date.now() - o.created_at > 864e5) throw fail(400, 'Orders can only be cancelled within 24 hours.');
  tx(() => {
    q.run("UPDATE orders SET status='Cancelled', cancelled_at=?, updated_at=? WHERE id=?", Date.now(), Date.now(), o.id);
    q.all('SELECT product_id, qty FROM order_items WHERE order_id = ?', o.id).forEach(i => q.run('UPDATE products SET stock = stock + ? WHERE id = ?', i.qty, i.product_id));
  });
  const out = withItems([q.get('SELECT * FROM orders WHERE id = ?', o.id)])[0];
  mail(ADMIN_EMAIL, 'Order CANCELLED #' + o.id, 'The customer cancelled this order within 24 hours.\n\n' + orderText(out, u));
  return { order: out };
});

/* --- public forms --- */
R('POST', '/api/inquiries', (x, m, res, b, req) => {
  limit(req, 'inquiry', 5);
  const name = str(b.name, 100), phone = str(b.phone, 24), email = str(b.email, 254).toLowerCase(), city = str(b.city, 120);
  if (!name || !phone || !email || !city) throw fail(400, 'Please complete all the required fields.');
  if (!isEmail(email)) throw fail(400, 'Enter a valid email address.');
  if (!/^[+0-9 ()-]{10,16}$/.test(phone)) throw fail(400, 'Enter a valid phone number.');
  const id = 'IN' + crypto.randomBytes(4).toString('hex').toUpperCase(), format = str(b.format, 80), message = str(b.message, 1000);
  q.run('INSERT INTO inquiries(id,name,phone,email,city,format,message,status,created_at) VALUES(?,?,?,?,?,?,?,?,?)', id, name, phone, email, city, format, message, 'New', Date.now());
  mail(ADMIN_EMAIL, 'New BeautyKart franchise inquiry', `Name: ${name}\nPhone: ${phone}\nEmail: ${email}\nCity: ${city}\nFormat: ${format}\n\n${message}`);
  return { ok: true };
});
R('POST', '/api/newsletter', (x, m, res, b, req) => {
  limit(req, 'news', 8);
  const email = str(b.email, 254).toLowerCase(); if (!isEmail(email)) throw fail(400, 'Enter a valid email address.');
  q.run('INSERT OR IGNORE INTO subscribers(email,created_at) VALUES(?,?)', email, Date.now()); return { ok: true };
});

/* --- admin --- */
R('POST', '/api/admin/login', (x, m, res, b, req) => {
  limit(req, 'admin', 8);
  if (!ADMIN_PW) throw fail(403, 'Admin login is turned off. Set ADMIN_PASSWORD in the .env file.');
  if (!safeEq(b.password || '', ADMIN_PW)) { audit('admin', 'login_failed', clientIp(req)); throw fail(401, 'Wrong admin password.'); }
  const t = crypto.randomBytes(32).toString('hex');
  q.run('INSERT INTO admin_sessions(token_hash,created_at,expires_at,ip) VALUES(?,?,?,?)', sha(t), Date.now(), Date.now() + 8 * 36e5, clientIp(req));
  audit('admin', 'login', clientIp(req));
  res.setHeader('Set-Cookie', cookie('bk_adm', t, 8 * 3600)); return { ok: true };
});
R('GET', '/api/admin/me', (x) => { needAdmin(x); return { ok: true }; });
R('POST', '/api/admin/logout', (x, m, res, b, req) => { const c = cookies(req); if (c.bk_adm) q.run('DELETE FROM admin_sessions WHERE token_hash = ?', sha(c.bk_adm)); res.setHeader('Set-Cookie', cookie('bk_adm', '', 0)); return { ok: true }; });
R('GET', '/api/admin/dashboard', (x) => {
  needAdmin(x);
  const day = new Date(); day.setHours(0, 0, 0, 0); const t0 = day.getTime();
  const rev = "status IN ('Confirmed','Shipped','Delivered')";
  const series = []; for (let i = 6; i >= 0; i--) { const a = t0 - i * 864e5; series.push({ day: a, total: q.get(`SELECT COALESCE(SUM(total),0) s FROM orders WHERE ${rev} AND created_at >= ? AND created_at < ?`, a, a + 864e5).s, orders: q.get("SELECT COUNT(*) c FROM orders WHERE status != 'Cancelled' AND created_at >= ? AND created_at < ?", a, a + 864e5).c }); }
  return {
    orders: q.get('SELECT COUNT(*) c FROM orders').c, today: q.get('SELECT COUNT(*) c FROM orders WHERE created_at >= ?', t0).c,
    toVerify: q.get("SELECT COUNT(*) c FROM orders WHERE status = 'Placed'").c, revenue: q.get(`SELECT COALESCE(SUM(total),0) s FROM orders WHERE ${rev}`).s,
    customers: q.get('SELECT COUNT(*) c FROM users').c, products: q.get('SELECT COUNT(*) c FROM products').c,
    lowStock: q.all('SELECT id,name,stock FROM products WHERE active = 1 AND stock <= 5 ORDER BY stock LIMIT 10'),
    newInquiries: q.get("SELECT COUNT(*) c FROM inquiries WHERE status = 'New'").c, subscribers: q.get('SELECT COUNT(*) c FROM subscribers').c,
    series, mail: MAIL_ON, dbFile: path.basename(DB_FILE), lastBackup: fs.readdirSync(BACKUP_DIR).filter(n => n.endsWith('.sqlite')).sort().pop() || '',
  };
});
const STATUSES = ['Placed', 'Confirmed', 'Shipped', 'Delivered', 'Cancelled'];
R('GET', '/api/admin/orders', (x, m, res, b, req) => {
  needAdmin(x); const u = new URL(req.url, 'http://x').searchParams;
  const st = u.get('status'), s = str(u.get('q'), 60), where = [], p = [];
  if (STATUSES.includes(st)) { where.push('status = ?'); p.push(st); }
  if (s) { where.push('(id LIKE ? OR name LIKE ? OR email LIKE ? OR phone LIKE ? OR utr LIKE ?)'); const l = '%' + s.replace(/[%_]/g, '') + '%'; p.push(l, l, l, l, l); }
  const sql = 'SELECT * FROM orders' + (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY created_at DESC LIMIT 300';
  return { orders: withItems(q.all(sql, ...p)) };
});
R('PATCH', '/api/admin/orders/([A-Z0-9]+)', (x, m, res, b) => {
  needAdmin(x); const o = q.get('SELECT * FROM orders WHERE id = ?', m[1]);
  if (!o) throw fail(404, 'Order not found.');
  if (b.status != null && !STATUSES.includes(b.status)) throw fail(400, 'Invalid status.');
  if (o.status === 'Cancelled' && b.status && b.status !== 'Cancelled') throw fail(400, 'A cancelled order cannot be changed.');
  tx(() => {
    if (b.status === 'Cancelled' && o.status !== 'Cancelled') { q.all('SELECT product_id, qty FROM order_items WHERE order_id = ?', o.id).forEach(i => q.run('UPDATE products SET stock = stock + ? WHERE id = ?', i.qty, i.product_id)); q.run('UPDATE orders SET cancelled_at = ? WHERE id = ?', Date.now(), o.id); }
    if (b.status) q.run('UPDATE orders SET status = ?, updated_at = ? WHERE id = ?', b.status, Date.now(), o.id);
    if (b.note != null) q.run('UPDATE orders SET note = ?, updated_at = ? WHERE id = ?', str(b.note, 500), Date.now(), o.id);
  });
  audit('admin', 'order_update', `${o.id} ${b.status || ''}`);
  const out = withItems([q.get('SELECT * FROM orders WHERE id = ?', o.id)])[0];
  if (b.status && b.status !== o.status && ['Confirmed', 'Shipped', 'Delivered'].includes(b.status)) mail(o.email, `Your BeautyKart order #${o.id} is ${b.status.toLowerCase()}`, `Hi ${o.name},\n\nYour order #${o.id} is now: ${b.status}.\n\nQuestions? Call ${STORE_PHONE}.\n\nBeautyKart`);
  return { order: out };
});
R('GET', '/api/admin/products', (x) => { needAdmin(x); return { products: q.all('SELECT * FROM products ORDER BY created_at DESC').map(productOut) }; });
function readProduct(b, cur) {
  const o = {
    name: b.name != null ? str(b.name, 120) : cur.name, brand: b.brand != null ? str(b.brand, 60) : cur.brand, category: b.category != null ? str(b.category, 60) : cur.category,
    price: b.price != null ? Math.round(+b.price) : cur.price, mrp: b.mrp != null ? Math.max(0, Math.round(+b.mrp) || 0) : cur.mrp,
    description: b.description != null ? str(b.description, 1500) : cur.description, stock: b.stock != null ? Math.floor(+b.stock) : cur.stock,
    featured: b.featured != null ? (b.featured ? 1 : 0) : cur.featured, active: b.active != null ? (b.active ? 1 : 0) : cur.active, img: cur.img,
  };
  if (!o.name || !o.category) throw fail(400, 'Name and category are required.');
  if (!(o.price > 0)) throw fail(400, 'Price must be a positive whole number.');
  if (!(o.stock >= 0)) throw fail(400, 'Stock must be zero or more.');
  if (typeof b.img === 'string') { if (b.img === '') o.img = ''; else if (IMG_RE.test(b.img) && b.img.length < 2.8e6) o.img = b.img; else throw fail(400, 'Please upload a PNG, JPG, WebP or GIF image under 2 MB.'); }
  return o;
}
R('POST', '/api/admin/products', (x, m, res, b) => {
  needAdmin(x);
  const o = readProduct(b, { name: '', brand: '', category: '', price: 0, mrp: 0, description: '', stock: 0, featured: 0, active: 1, img: '' });
  const id = 'bk-' + crypto.randomBytes(3).toString('hex'), now = Date.now();
  q.run('INSERT INTO products(id,name,brand,category,price,mrp,description,img,stock,featured,active,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)', id, o.name, o.brand, o.category, o.price, o.mrp, o.description, o.img, o.stock, o.featured, o.active, now, now);
  audit('admin', 'product_add', id + ' ' + o.name); return { product: productOut(q.get('SELECT * FROM products WHERE id = ?', id)) };
});
R('PATCH', '/api/admin/products/([a-z0-9-]+)', (x, m, res, b) => {
  needAdmin(x); const cur = q.get('SELECT * FROM products WHERE id = ?', m[1]); if (!cur) throw fail(404, 'Product not found.');
  const o = readProduct(b, cur);
  q.run('UPDATE products SET name=?,brand=?,category=?,price=?,mrp=?,description=?,img=?,stock=?,featured=?,active=?,is_demo=?,updated_at=? WHERE id=?', o.name, o.brand, o.category, o.price, o.mrp, o.description, o.img, o.stock, o.featured, o.active, b.name != null || b.description != null ? 0 : cur.is_demo, Date.now(), cur.id);
  audit('admin', 'product_edit', cur.id); return { product: productOut(q.get('SELECT * FROM products WHERE id = ?', cur.id)) };
});
R('DELETE', '/api/admin/products/([a-z0-9-]+)', (x, m) => { needAdmin(x); q.run('DELETE FROM products WHERE id = ?', m[1]); audit('admin', 'product_delete', m[1]); return { ok: true }; });
const DEMO = [
  ['Matte Lipstick, Ruby', 'Demo', 'Lips', 249, 399, 'Sample listing. Replace with your real product.'], ['Liquid Lip Colour, Cherry', 'Demo', 'Lips', 199, 349, 'Sample listing. Replace with your real product.'],
  ['Waterproof Kajal', 'Demo', 'Eyes', 149, 249, 'Sample listing. Replace with your real product.'], ['Volume Mascara', 'Demo', 'Eyes', 179, 299, 'Sample listing. Replace with your real product.'],
  ['Cushion Foundation', 'Demo', 'Face', 449, 799, 'Sample listing. Replace with your real product.'], ['Gel Nail Polish, Red', 'Demo', 'Nails', 129, 229, 'Sample listing. Replace with your real product.'],
  ['Vitamin C Facial Kit', 'Demo', 'Skincare', 249, 399, 'Sample listing. Replace with your real product.'], ['Professional Brush Set', 'Demo', 'Tools', 599, 999, 'Sample listing. Replace with your real product.'],
];
R('POST', '/api/admin/products/demo', (x) => {
  needAdmin(x); const now = Date.now();
  tx(() => DEMO.forEach((d, i) => q.run('INSERT INTO products(id,name,brand,category,price,mrp,description,stock,featured,is_demo,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', 'bk-d' + crypto.randomBytes(3).toString('hex'), d[0], d[1], d[2], d[3], d[4], d[5], 25, i < 4 ? 1 : 0, 1, now + i, now + i)));
  audit('admin', 'demo_products_added'); return { ok: true };
});
R('DELETE', '/api/admin/products/demo', (x) => { needAdmin(x); q.run('DELETE FROM products WHERE is_demo = 1'); audit('admin', 'demo_products_removed'); return { ok: true }; });
R('GET', '/api/admin/customers', (x) => { needAdmin(x); return { customers: q.all("SELECT u.id,u.name,u.email,u.phone,u.address,u.created_at AS joined,u.last_login_at AS lastLogin,(SELECT COUNT(*) FROM orders o WHERE o.user_id=u.id AND o.status!='Cancelled') AS orders,(SELECT COALESCE(SUM(total),0) FROM orders o WHERE o.user_id=u.id AND o.status IN ('Confirmed','Shipped','Delivered')) AS spent FROM users u ORDER BY u.created_at DESC LIMIT 500") }; });
R('GET', '/api/admin/inbox', (x) => { needAdmin(x); return { inquiries: q.all('SELECT id,name,phone,email,city,format,message,status,created_at AS at FROM inquiries ORDER BY created_at DESC LIMIT 300'), subscribers: q.all('SELECT email, created_at AS at FROM subscribers ORDER BY created_at DESC LIMIT 2000') }; });
R('PATCH', '/api/admin/inquiries/([A-Z0-9]+)', (x, m, res, b) => {
  needAdmin(x); if (!['New', 'Contacted', 'Closed'].includes(b.status)) throw fail(400, 'Invalid inquiry status.');
  if (!q.run('UPDATE inquiries SET status = ? WHERE id = ?', b.status, m[1]).changes) throw fail(404, 'Inquiry not found.'); return { ok: true };
});
R('GET', '/api/admin/outbox', (x) => { needAdmin(x); return { mail: MAIL_ON, messages: q.all('SELECT id,to_addr AS "to",subject,body,created_at AS at,sent,error FROM outbox ORDER BY id DESC LIMIT 100') }; });
R('GET', '/api/admin/audit', (x) => { needAdmin(x); return { log: q.all('SELECT at,actor,action,detail FROM audit_log ORDER BY id DESC LIMIT 100') }; });
R('GET', '/api/admin/settings', (x) => { needAdmin(x); return { upi: getSetting('upi'), hasQr: Boolean(getSetting('qr')), mail: MAIL_ON, adminEmail: ADMIN_EMAIL }; });
R('POST', '/api/admin/settings', (x, m, res, b) => {
  needAdmin(x);
  if (typeof b.qr === 'string') { if (b.qr && !(IMG_RE.test(b.qr) && b.qr.length < 3e6)) throw fail(400, 'Invalid QR image.'); setSetting('qr', b.qr); }
  if (typeof b.upi === 'string') { const u = b.upi.trim().slice(0, 80); if (u && !/^[\w.\-]{2,}@[\w.\-]{2,}$/.test(u)) throw fail(400, 'UPI ID should look like name@bank.'); setSetting('upi', u); }
  audit('admin', 'settings_update'); return { ok: true };
});
R('GET', '/api/admin/coupons', (x) => { needAdmin(x); return { coupons: q.all('SELECT code,percent,first_order_only AS firstOrderOnly,active,expires_at AS expiresAt,note FROM coupons ORDER BY code') }; });
R('POST', '/api/admin/coupons', (x, m, res, b) => {
  needAdmin(x); const code = str(b.code, 24).toUpperCase(), pct = Math.round(+b.percent);
  if (!/^[A-Z0-9]{3,24}$/.test(code)) throw fail(400, 'Coupon code: 3 to 24 letters or numbers.');
  if (!(pct >= 1 && pct <= 90)) throw fail(400, 'Discount must be between 1% and 90%.');
  q.run('INSERT INTO coupons(code,percent,first_order_only,active,note) VALUES(?,?,?,1,?) ON CONFLICT(code) DO UPDATE SET percent=excluded.percent, first_order_only=excluded.first_order_only, note=excluded.note', code, pct, b.firstOrderOnly ? 1 : 0, str(b.note, 120));
  audit('admin', 'coupon_save', code); return { ok: true };
});
R('PATCH', '/api/admin/coupons/([A-Za-z0-9]+)', (x, m, res, b) => { needAdmin(x); q.run('UPDATE coupons SET active = ? WHERE code = ?', b.active ? 1 : 0, m[1]); return { ok: true }; });
R('DELETE', '/api/admin/coupons/([A-Za-z0-9]+)', (x, m) => { needAdmin(x); q.run('DELETE FROM coupons WHERE code = ?', m[1]); return { ok: true }; });

const csvCell = v => { let s = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
const sendCsv = (res, name, rows) => { const body = '\ufeff' + rows.map(r => r.map(csvCell).join(',')).join('\r\n'); res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}"`, 'Cache-Control': 'no-store' }); res.end(body); return RAW; };
R('GET', '/api/admin/export/(subscribers|orders|customers)', (x, m, res) => {
  needAdmin(x);
  if (m[1] === 'subscribers') return sendCsv(res, 'subscribers.csv', [['Email', 'Joined'], ...q.all('SELECT email, created_at FROM subscribers ORDER BY created_at DESC').map(r => [r.email, new Date(r.created_at).toISOString()])]);
  if (m[1] === 'customers') return sendCsv(res, 'customers.csv', [['Name', 'Email', 'Phone', 'Address', 'Joined'], ...q.all('SELECT name,email,phone,address,created_at FROM users ORDER BY created_at DESC').map(r => [r.name, r.email, r.phone, r.address, new Date(r.created_at).toISOString()])]);
  return sendCsv(res, 'orders.csv', [['Order', 'Date', 'Status', 'Name', 'Email', 'Phone', 'Address', 'Items', 'Coupon', 'Total', 'UPI ref'], ...withItems(q.all('SELECT * FROM orders ORDER BY created_at DESC')).map(o => [o.id, new Date(o.at).toISOString(), o.status, o.name, o.email, o.phone, o.address, o.items.map(i => i.name + ' x' + i.qty).join('; '), o.coupon, o.total, o.utr])]);
});
R('GET', '/api/admin/backup', (x, m, res) => {
  needAdmin(x);
  const f = path.join(BACKUP_DIR, 'download-' + Date.now() + '.sqlite'); snapshot(f);
  const st = fs.statSync(f);
  res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': st.size, 'Content-Disposition': `attachment; filename="beautykart-backup-${new Date().toISOString().slice(0, 10)}.sqlite"`, 'Cache-Control': 'no-store' });
  const s = fs.createReadStream(f); s.pipe(res); const rm = () => fs.rm(f, { force: true }, () => {}); s.on('close', rm); res.on('close', rm);
  audit('admin', 'backup_download'); return RAW;
});

/* ---------- static files ---------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8' };
const COMPRESSIBLE = /^(text\/|application\/json|image\/svg)/;
const gz = new Map();
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob:; connect-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'; object-src 'none'";
function serveStatic(req, res, url) {
  let f;
  if (url === '/' || url === '/index.html') f = path.join(__dirname, 'index.html');
  else if (url === '/favicon.ico') f = path.join(__dirname, 'assets', 'img', 'favicon.svg');
  else if (url === '/robots.txt') { res.writeHead(200, { 'Content-Type': MIME['.txt'] }); return res.end('User-agent: *\nDisallow: /api/\n'); }
  else if (url.startsWith('/assets/')) {
    let d; try { d = decodeURIComponent(url); } catch (_) { res.writeHead(400); return res.end('Bad path'); }
    if (d.includes('\0') || /(^|\/)\./.test(d)) { res.writeHead(403); return res.end('Forbidden'); }
    f = path.resolve(__dirname, '.' + d);
    if (!f.startsWith(path.resolve(__dirname, 'assets') + path.sep)) { res.writeHead(403); return res.end('Forbidden'); }
  } else { res.writeHead(404); return res.end('Not found'); }
  let st; try { st = fs.statSync(f); } catch (_) { res.writeHead(404); return res.end('Not found'); }
  if (!st.isFile()) { res.writeHead(404); return res.end('Not found'); }
  const type = MIME[path.extname(f).toLowerCase()] || 'application/octet-stream';
  const etag = `"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`;
  const isImg = /^image\/(webp|png|jpeg)/.test(type);
  const h = { 'Content-Type': type, ETag: etag, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': isImg ? 'public, max-age=604800' : 'no-cache', Vary: 'Accept-Encoding' };
  if (req.headers['if-none-match'] === etag) { res.writeHead(304, h); return res.end(); }
  if (COMPRESSIBLE.test(type) && /\bgzip\b/.test(req.headers['accept-encoding'] || '') && st.size > 1024) {
    let c = gz.get(f); if (!c || c.etag !== etag) { c = { etag, buf: zlib.gzipSync(fs.readFileSync(f), { level: 6 }) }; gz.set(f, c); }
    res.writeHead(200, { ...h, 'Content-Encoding': 'gzip', 'Content-Length': c.buf.length });
    return req.method === 'HEAD' ? res.end() : res.end(c.buf);
  }
  res.writeHead(200, { ...h, 'Content-Length': st.size });
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(f).pipe(res);
}

/* ---------- server ---------- */
function readBody(req, max = 6e6) {
  return new Promise((resolve, reject) => {
    const chunks = []; let n = 0;
    req.on('data', c => { n += c.length; if (n > max) { reject(fail(413, 'That upload is too large.')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}
function sameOrigin(req) {
  const o = req.headers.origin, host = req.headers.host;
  if (o) { try { return new URL(o).host === host || String(E.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).includes(o); } catch (_) { return false; } }
  const sf = req.headers['sec-fetch-site']; return !sf || sf === 'same-origin' || sf === 'none';
}
const server = http.createServer(async (req, res) => {
  const url = req.url.split('?')[0];
  res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin'); res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (!url.startsWith('/api/')) { res.setHeader('Content-Security-Policy', CSP); if (SECURE) res.setHeader('Strict-Transport-Security', 'max-age=31536000'); }
  if (url.startsWith('/api/')) {
    try {
      const mutating = req.method !== 'GET' && req.method !== 'HEAD';
      if (mutating && !sameOrigin(req)) throw fail(403, 'Request blocked (different origin).');
      let body = {};
      if (mutating) {
        const raw = await readBody(req);
        if (raw) { if (!/application\/json/i.test(req.headers['content-type'] || '')) throw fail(415, 'Send JSON.'); try { body = JSON.parse(raw); } catch (_) { throw fail(400, 'Bad request.'); } }
        if (body === null || typeof body !== 'object' || Array.isArray(body)) body = {};
      }
      for (const [m, re, h] of routes) {
        const mm = url.match(re);
        if (mm && (m === req.method || (m === 'GET' && req.method === 'HEAD'))) {
          const out = await h(ctx(req), mm, res, body, req);
          if (out === RAW) return;
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); return res.end(JSON.stringify(out));
        }
      }
      throw fail(404, 'Not found.');
    } catch (e) {
      if (!e.code || typeof e.code !== 'number') console.error(e);
      if (res.headersSent) return res.end();
      const code = typeof e.code === 'number' ? e.code : 500;
      res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify({ error: typeof e.code === 'number' ? e.message : 'Server error. Please try again.' }));
    }
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { Allow: 'GET, HEAD' }); return res.end('Method not allowed'); }
  serveStatic(req, res, url);
});
server.listen(PORT, () => {
  console.log(`\n  BeautyKart is running  →  http://localhost:${PORT}`);
  console.log(`  Database: data/${path.basename(DB_FILE)}  (daily backups in data/backups)`);
  if (firstRunPassword) {
    console.log('\n  First run: I created a .env file for you.');
    console.log('  Your admin password is:  ' + firstRunPassword);
    console.log('  Admin portal: http://localhost:' + PORT + '/#/admin   (you can change the password in .env)\n');
  }
  if (!MAIL_ON) console.log('  Email is not set up, so messages are saved in Admin → Outbox. See README to turn it on.');
});
const shutdown = () => { server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 3000).unref(); };
process.on('SIGINT', shutdown); process.on('SIGTERM', shutdown);
