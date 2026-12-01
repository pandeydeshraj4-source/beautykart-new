'use strict';
/*
 * BeautyKart database layer (SQLite, built into Node 22.13+; no npm packages).
 *  - WAL journal, foreign keys, indexes, explicit transactions
 *  - schema versioning via PRAGMA user_version
 *  - automatic daily backups (data/backups) + on-demand consistent snapshots
 *  - one-time import of the old data/db.json (v1 JSON store)
 */
const fs = require('fs');
const path = require('path');

// Silence only the "SQLite is experimental" notice; keep every other warning.
const origEmit = process.emitWarning;
process.emitWarning = function (w, ...a) {
  const msg = typeof w === 'string' ? w : (w && w.message) || '';
  if (/SQLite is an experimental/i.test(msg)) return;
  return origEmit.call(process, w, ...a);
};

let DatabaseSync;
try { ({ DatabaseSync } = require('node:sqlite')); }
catch (e) {
  console.error('\nBeautyKart needs Node.js 22.13 or newer (it uses the built-in SQLite database).');
  console.error('Your Node version is ' + process.version + '. Install the LTS version from https://nodejs.org/ and run again.\n');
  process.exit(1);
}

const DATA_DIR = path.join(__dirname, '..', 'data');
const DB_FILE = process.env.DB_FILE || path.join(DATA_DIR, 'beautykart.sqlite');
const BACKUP_DIR = path.join(path.dirname(DB_FILE), 'backups');
fs.mkdirSync(BACKUP_DIR, { recursive: true });

const db = new DatabaseSync(DB_FILE);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000;');

const SCHEMA_V1 = `
CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  phone TEXT NOT NULL,
  address TEXT NOT NULL DEFAULT '',
  pass_hash TEXT NOT NULL,
  marketing INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  last_login_at INTEGER
);
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  ip TEXT, ua TEXT
);
CREATE INDEX idx_sessions_user ON sessions(user_id);
CREATE INDEX idx_sessions_exp ON sessions(expires_at);
CREATE TABLE admin_sessions (
  token_hash TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  ip TEXT
);
CREATE TABLE reset_codes (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE products (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  brand TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL,
  price INTEGER NOT NULL CHECK (price > 0),
  mrp INTEGER NOT NULL DEFAULT 0,
  description TEXT NOT NULL DEFAULT '',
  img TEXT NOT NULL DEFAULT '',
  stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
  featured INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_products_cat ON products(category);
CREATE TABLE coupons (
  code TEXT PRIMARY KEY COLLATE NOCASE,
  percent INTEGER NOT NULL CHECK (percent BETWEEN 1 AND 90),
  first_order_only INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  expires_at INTEGER,
  note TEXT NOT NULL DEFAULT ''
);
CREATE TABLE orders (
  id TEXT PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  email TEXT NOT NULL,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  address TEXT NOT NULL,
  utr TEXT NOT NULL,
  coupon TEXT NOT NULL DEFAULT '',
  subtotal INTEGER NOT NULL,
  discount INTEGER NOT NULL DEFAULT 0,
  total INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'Placed',
  note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  cancelled_at INTEGER
);
CREATE INDEX idx_orders_user ON orders(user_id);
CREATE INDEX idx_orders_email ON orders(email);
CREATE INDEX idx_orders_status ON orders(status, created_at);
CREATE INDEX idx_orders_utr ON orders(utr);
CREATE TABLE order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL,
  name TEXT NOT NULL,
  qty INTEGER NOT NULL CHECK (qty > 0),
  price INTEGER NOT NULL
);
CREATE INDEX idx_items_order ON order_items(order_id);
CREATE TABLE inquiries (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL, phone TEXT NOT NULL, email TEXT NOT NULL,
  city TEXT NOT NULL, format TEXT NOT NULL DEFAULT '', message TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'New',
  created_at INTEGER NOT NULL
);
CREATE TABLE subscribers (
  email TEXT PRIMARY KEY COLLATE NOCASE,
  created_at INTEGER NOT NULL
);
CREATE TABLE shortlist (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  brand TEXT NOT NULL,
  page INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, brand, page)
);
CREATE TABLE wishlist (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, product_id)
);
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE outbox (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  to_addr TEXT NOT NULL, subject TEXT NOT NULL, body TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  sent INTEGER NOT NULL DEFAULT 0,
  error TEXT
);
CREATE TABLE audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT ''
);
`;

const MIGRATIONS = [SCHEMA_V1];

function migrate() {
  let v = db.prepare('PRAGMA user_version').get().user_version;
  while (v < MIGRATIONS.length) {
    db.exec('BEGIN');
    try { db.exec(MIGRATIONS[v]); db.exec('PRAGMA user_version = ' + (v + 1)); db.exec('COMMIT'); }
    catch (e) { db.exec('ROLLBACK'); throw e; }
    v++;
  }
}
migrate();

/* ---------- tiny helpers ---------- */
const q = {
  get: (sql, ...p) => db.prepare(sql).get(...p),
  all: (sql, ...p) => db.prepare(sql).all(...p),
  run: (sql, ...p) => db.prepare(sql).run(...p),
};
// Run fn inside an immediate write transaction. Throws roll everything back.
function tx(fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const r = fn(); db.exec('COMMIT'); return r; }
  catch (e) { try { db.exec('ROLLBACK'); } catch (_) {} throw e; }
}
const getSetting = (k, d = '') => { const r = q.get('SELECT value FROM settings WHERE key = ?', k); return r ? r.value : d; };
const setSetting = (k, v) => q.run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', k, String(v));
const audit = (actor, action, detail = '') => q.run('INSERT INTO audit_log(at,actor,action,detail) VALUES(?,?,?,?)', Date.now(), actor, action, String(detail).slice(0, 500));

/* ---------- first-run defaults ---------- */
if (!q.get('SELECT 1 FROM coupons LIMIT 1')) {
  q.run("INSERT INTO coupons(code,percent,first_order_only,active,note) VALUES('GLOW15',15,1,1,'15% off the first order')");
}

/* ---------- import the old JSON database (v1) once ---------- */
function importLegacyJson() {
  const f = path.join(DATA_DIR, 'db.json');
  if (!fs.existsSync(f)) return;
  if (q.get('SELECT COUNT(*) c FROM users').c || q.get('SELECT COUNT(*) c FROM orders').c || q.get('SELECT COUNT(*) c FROM products').c) return;
  let old; try { old = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { console.warn('Could not read data/db.json for import:', e.message); return; }
  const now = Date.now();
  tx(() => {
    for (const u of old.users || []) {
      if (!u || !u.email || !u.pass) continue;
      q.run('INSERT OR IGNORE INTO users(name,email,phone,address,pass_hash,created_at) VALUES(?,?,?,?,?,?)', u.name || 'Customer', String(u.email).toLowerCase(), u.phone || '', u.address || '', u.pass, u.at || now);
    }
    for (const p of old.products || []) {
      if (!p || !p.id || !p.name) continue;
      q.run('INSERT OR IGNORE INTO products(id,name,brand,category,price,mrp,description,img,stock,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)',
        p.id, p.name, p.brand || '', p.category || 'General', Math.max(1, Math.round(+p.price || 1)), 0, p.description || '', p.img || '', Math.max(0, Math.floor((old.stock || {})[p.id] || 0)), now, now);
    }
    for (const o of old.orders || []) {
      if (!o || !o.id) continue;
      const u = q.get('SELECT id FROM users WHERE email = ?', String(o.email || '').toLowerCase());
      const items = Array.isArray(o.items) ? o.items : [];
      const sub = items.reduce((s, i) => s + (+i.price || 0) * (+i.qty || 0), 0);
      q.run('INSERT OR IGNORE INTO orders(id,user_id,email,name,phone,address,utr,coupon,subtotal,discount,total,status,created_at,updated_at,cancelled_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        o.id, u ? u.id : null, o.email || '', o.name || '', o.phone || '', o.address || '', o.utr || '', o.coupon || '', sub, Math.max(0, sub - (+o.total || 0)), +o.total || sub, o.status || 'Placed', o.at || now, o.at || now, o.cancelledAt || null);
      for (const i of items) q.run('INSERT INTO order_items(order_id,product_id,name,qty,price) VALUES(?,?,?,?,?)', o.id, i.id || '', i.name || '', Math.max(1, +i.qty || 1), +i.price || 0);
    }
    for (const i of old.inquiries || []) q.run('INSERT OR IGNORE INTO inquiries(id,name,phone,email,city,format,message,status,created_at) VALUES(?,?,?,?,?,?,?,?,?)', i.id, i.name || '', i.phone || '', i.email || '', i.city || '', i.format || '', i.message || '', i.status || 'New', i.at || now);
    for (const s of old.subscribers || []) q.run('INSERT OR IGNORE INTO subscribers(email,created_at) VALUES(?,?)', s.email, s.at || now);
    if (old.settings) { if (old.settings.qr) setSetting('qr', old.settings.qr); if (old.settings.upi) setSetting('upi', old.settings.upi); }
    for (const m of (old.outbox || []).slice(-200)) q.run('INSERT INTO outbox(to_addr,subject,body,created_at,sent,error) VALUES(?,?,?,?,?,?)', m.to || '', m.subject || '', m.text || '', m.at || now, m.sent ? 1 : 0, m.error || null);
  });
  fs.renameSync(f, f + '.imported');
  console.log('Imported your previous data/db.json into the new SQLite database (original kept as db.json.imported).');
}
importLegacyJson();

/* ---------- backups ---------- */
const stamp = (d = new Date()) => d.toISOString().slice(0, 10);
function snapshot(target) {
  try { fs.rmSync(target, { force: true }); } catch (_) {}
  db.exec("VACUUM INTO '" + target.replace(/'/g, "''") + "'");
  return target;
}
function dailyBackup() {
  const f = path.join(BACKUP_DIR, 'beautykart-' + stamp() + '.sqlite');
  if (!fs.existsSync(f)) { try { snapshot(f); } catch (e) { console.error('Backup failed:', e.message); return; } }
  const old = fs.readdirSync(BACKUP_DIR).filter(n => /^beautykart-.*\.sqlite$/.test(n)).sort().reverse().slice(14);
  old.forEach(n => fs.rmSync(path.join(BACKUP_DIR, n), { force: true }));
}
dailyBackup();
setInterval(dailyBackup, 6 * 3600 * 1000).unref();
// remove expired sessions / reset codes now and hourly
const sweep = () => { const n = Date.now(); q.run('DELETE FROM sessions WHERE expires_at < ?', n); q.run('DELETE FROM admin_sessions WHERE expires_at < ?', n); q.run('DELETE FROM reset_codes WHERE expires_at < ?', n); };
sweep(); setInterval(sweep, 3600 * 1000).unref();

module.exports = { db, q, tx, getSetting, setSetting, audit, snapshot, DATA_DIR, BACKUP_DIR, DB_FILE };
