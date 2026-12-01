# BeautyKart 2.0

A black, red and white redesign of the BeautyKart website: 3D covers, floating letters, page-flip catalogue reader, a working shop, customer accounts and an admin portal, now on a real SQLite database.

## What's new

**Design**
- Black, red and white only. Bodoni Moda (fashion didone) for display type, Jost for text.
- Floating, per-letter headings, a drag-to-turn 3D ring of real catalogue covers, a 3D coverflow of new launches, tilt-and-glare cards, a red "lipstick swipe" page transition, falling petals, a custom cursor and scroll reveals on every block. All of it switches off for visitors who prefer reduced motion.
- No Tailwind and no Three.js. Everything is plain CSS and JavaScript, so there are no CDN dependencies except Google Fonts (with fallbacks).

**Catalogues (225 pages, sorted by product)**
- Every page of Colors Queen (125), Mila Beauté (69) and Nature's Essence (31) is assigned to a section and sub-group. Example: Colors Queen › Lips › Lipsticks.
- 8 cross-brand category pages (Lips, Eyes, Face, Nails, Skincare, Body care, Hair and tools, Sindoor) that gather the matching pages from every brand.
- Page reader with 3D page-flip, thumbnails, keyboard arrows, swipe, zoom, "Save page" and "Ask on WhatsApp" for the exact page.
- Search across all pages: every word must match, accents are ignored (`beaute` finds Beauté), matches are highlighted.
- Saved pages (bookmarks) that sync to the customer's account and can be sent as one WhatsApp message.
- The section map lives in `assets/catalogues/sections.json`. Edit it to move a page.

**Backend and database**
- SQLite (built into Node 22.13+) with transactions, indexes, foreign keys and WAL mode. Replaces the old `data/db.json`.
- Your old `data/db.json` is imported automatically the first time the new server starts, then renamed to `db.json.imported`.
- Customers: signup, login, persistent sessions (survive restarts, stored hashed), profile editing, change password, delete account, forgot-password with a 6-digit code.
- Orders are processed in a transaction, so stock can never be oversold. Cancelling restores stock.
- Admin: overview with 7-day revenue, orders (search, filter, status, notes), products (photo upload, edit, stock, featured, hide), customers, franchise inbox, coupons, UPI settings, email outbox, activity log, CSV exports and a one-click database backup download.
- Automatic daily backups in `data/backups` (the last 14 are kept).
- Security: scrypt password hashes, hashed session tokens, login lockouts and rate limits, Origin checks on every write, security headers including a strict Content-Security-Policy, CSV-injection protection, no public access to anything except `index.html` and `assets/`.
- On first run the server creates `.env` for you with a strong random admin password and prints it in the terminal.

## Run on Windows

1. Install **Node.js 22 LTS** (22.13 or newer) from https://nodejs.org/
2. Extract the ZIP somewhere you can write to.
3. Double-click **Start BeautyKart.bat** (or run `npm start`).
4. First run only: the terminal prints your admin password. It is also saved in `.env`.
5. Open http://localhost:3000. Admin is at http://localhost:3000/#/admin

Run `npm test` to check the backend (starts a temporary server and exercises signup, orders, stock, coupons, security).

## First steps in the admin

1. **Payments:** add your UPI ID and/or QR image. Until you do, checkout stays paused.
2. **Products:** add your products with photos. The shop is empty by default, and "Load 8 demo products" lets you preview it (demo items cannot be ordered and can be removed in one click).
3. **Coupons:** `GLOW15` (15% off the first order) already exists. Add or pause others.

## Email (optional)

Set `GMAIL_USER` and `GMAIL_APP_PASSWORD` in `.env` (a Google App Password, not your normal password) and restart. Order alerts, customer receipts and reset codes are then emailed. Without email, every message is still saved under Admin → Outbox, so you can read a reset code to a customer who asks.

## Deploying

Use a Node 22.13+ host **with a persistent disk** (a VPS, Railway or Render with a disk). Mount the disk at `data/`. Set `SECURE_COOKIES=1` when using HTTPS and `TRUST_PROXY=1` behind a proxy. Set variables in the host dashboard instead of uploading `.env`. Download backups regularly (Admin → Overview). The catalogue pages alone can be served from any static host, but accounts, shop and admin need `node server.js`.

## Project layout

```
server.js            HTTP server, API routes, security, static files
lib/db.js            SQLite schema, migrations, backups, import of old db.json
lib/mail.js          Email sending (Gmail/SMTP) and outbox
index.html           Page shell
assets/css/main.css  All styling
assets/js/fx.js      Motion engine: floating letters, tilt, 3D ring, coverflow, petals
assets/js/core.js    Helpers, API client, state, router, nav
assets/js/catalogue.js  Catalogue data, search, page reader
assets/js/pages.js   Home, brand, category, saved, policy, footer
assets/js/store.js   Shop, bag, checkout, login, account
assets/js/admin.js   Admin portal
assets/catalogues/   Page images, catalogues.json (page text), sections.json (section map)
assets/content/policy.html  Your policy text
assets/img/          New favicon and your original logo (logo-original.jpg)
test/smoke.js        Backend tests
```

Contact details (phone, WhatsApp, email, address) are at the top of `assets/js/core.js`.

## Limitations (what this version cannot do yet)

- **No automatic payment verification.** Customers pay by UPI and enter the transaction ID, and you check each payment yourself. Automatic confirmation needs a payment gateway account (Razorpay, Cashfree and similar) with API keys that only you can create.
- **Catalogue images are low resolution** (420 px wide for Colors Queen, about 570 px for the others), so zoom looks soft. Sharper pages need higher-resolution source files. Search relies on the text already extracted in `catalogues.json`, and OCR text can contain mistakes.
- **No product photos or prices are bundled.** The shop starts empty. Please also confirm you have permission to publish the brands' catalogue pages.
- **Node 22.13+ is now required** (it was 18) because the database is built in.
- **SQLite suits one server.** It handles a small to medium shop well, but it cannot be shared by several servers, and it will lose data on hosts that wipe the disk on restart. Backups are stored on the same machine unless you download them.
- **Security is good but not enterprise-grade.** There is one admin password (no roles, no two-factor login), no CSRF tokens (Origin checks and SameSite cookies are used instead), and rate limits reset when the server restarts.
- **Password reset needs email** to be self-service (see Email above).
- **Not covered:** shipping charges, GST invoices, product variants such as shades, reviews, order tracking numbers, returns handling.
- **Fonts** load from Google Fonts, so the intended typography needs an internet connection. Georgia and Futura-style fallbacks are used otherwise.
- **Tested** in desktop Chromium and an iPhone-sized emulator. It has not been tried on real iOS Safari, Firefox or Android devices.
- **Content changes:** I removed unverified numbers and claims from the old page (franchise studio/ROI statistics, "ritual" effectiveness figures, sample product ratings) and the internal note asking for a legal review at the bottom of the policy page. The policy wording is otherwise unchanged. It is not legal advice, so please have it reviewed.
- The original pink logo is saved as `assets/img/logo-original.jpg`. The site uses a new black, red and white mark to keep to your colours.
