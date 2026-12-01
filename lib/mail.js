'use strict';
/* Outgoing email over implicit TLS (Gmail App Password or any SMTP host on port 465).
 * Every message is also written to the `outbox` table so nothing is lost if sending fails
 * or email is not configured. */
const tls = require('tls');
const { q } = require('./db');

const E = process.env;
const USER = E.GMAIL_USER || E.SMTP_USER || '';
const PASS = (E.GMAIL_APP_PASSWORD || E.SMTP_PASSWORD || '').replace(/\s/g, '');
const HOST = E.SMTP_HOST || 'smtp.gmail.com';
const PORT = +E.SMTP_PORT || 465;
const FROM_NAME = E.MAIL_FROM_NAME || 'BeautyKart';
const enabled = Boolean(USER && PASS);

function smtpSend(to, subject, text) {
  return new Promise((resolve, reject) => {
    const s = tls.connect({ host: HOST, port: PORT, servername: HOST });
    const queue = [], waiters = []; let buf = '', done = false;
    const finish = (err) => { if (done) return; done = true; clearTimeout(timer); try { s.destroy(); } catch (_) {} err ? reject(err) : resolve(); };
    const timer = setTimeout(() => finish(new Error('SMTP timeout')), 25000);
    s.on('data', d => {
      buf += d;
      let m;
      while ((m = buf.match(/^(?:\d{3}-[^\n]*\n)*(\d{3}) [^\n]*\n/))) {
        buf = buf.slice(m[0].length);
        waiters.length ? waiters.shift()(+m[1]) : queue.push(+m[1]);
      }
    });
    s.on('error', finish);
    const read = () => new Promise(r => queue.length ? r(queue.shift()) : waiters.push(r));
    const send = async (c, ok) => { s.write(c + '\r\n'); const code = await read(); if (code !== ok) throw new Error('SMTP ' + code + ' after ' + c.slice(0, 12)); };
    const b64 = x => Buffer.from(x).toString('base64');
    (async () => {
      await new Promise(r => s.once('secureConnect', r));
      if (await read() !== 220) throw new Error('SMTP greeting failed');
      await send('EHLO beautykart', 250); await send('AUTH LOGIN', 334); await send(b64(USER), 334); await send(b64(PASS), 235);
      await send('MAIL FROM:<' + USER + '>', 250); await send('RCPT TO:<' + to + '>', 250); await send('DATA', 354);
      const msg = `From: ${FROM_NAME} <${USER}>\r\nTo: ${to}\r\nSubject: =?UTF-8?B?${b64(subject)}?=\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${b64(text).replace(/(.{76})/g, '$1\r\n')}`;
      await send(msg + '\r\n.', 250);
      s.write('QUIT\r\n'); finish();
    })().catch(finish);
  });
}

async function mail(to, subject, text) {
  let sent = 0, error = null;
  if (enabled) { try { await smtpSend(to, subject, text); sent = 1; } catch (e) { error = e.message; console.error('Email failed:', e.message); } }
  q.run('INSERT INTO outbox(to_addr,subject,body,created_at,sent,error) VALUES(?,?,?,?,?,?)', to, subject, text, Date.now(), sent, error);
  q.run('DELETE FROM outbox WHERE id NOT IN (SELECT id FROM outbox ORDER BY id DESC LIMIT 500)');
  return Boolean(sent);
}

module.exports = { mail, enabled };
