/**
 * Outgoing mail. MAIL_TRANSPORT names the transport:
 *   - smtp:   any mail account (SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM). The
 *             message leaves in the background: the caller's answer neither waits for it nor
 *             shows whether it left (an address must not be recognisable by that).
 *   - outbox: each message is written as a JSON file in MAIL_OUTBOX_DIR (default
 *     <cwd>/mail-outbox, git-ignored). Development and tests.
 *   - log:    the subject and recipient are logged; the body (it holds one-time links) is not.
 *   - none:   dropped (default).
 * Production refuses a configuration that needs real e-mail (public sign-up, self-service
 * password reset) unless MAIL_TRANSPORT=smtp is complete (security/startupChecks.js);
 * without it, clients join by invitation links the admin hands over.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const REAL_TRANSPORTS = ['smtp'];

function transport() {
  return String(process.env.MAIL_TRANSPORT || 'none').toLowerCase();
}

/** The settings MAIL_TRANSPORT=smtp still lacks. */
function missingSmtp(env = process.env) {
  return ['SMTP_HOST', 'MAIL_FROM'].filter((name) => !env[name]);
}

function canDeliver() {
  if (transport() === 'smtp') return missingSmtp().length === 0;
  return REAL_TRANSPORTS.includes(transport()) || (process.env.NODE_ENV !== 'production' && ['outbox', 'log'].includes(transport()));
}

function smtp() {
  const port = Number(process.env.SMTP_PORT) || 587;
  return require('nodemailer').createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    // The links are one-time secrets: never in clear, except to a server on this machine.
    requireTLS: port !== 465 && !/^(localhost|127\.0\.0\.1|::1)$/.test(process.env.SMTP_HOST),
    ...(process.env.SMTP_USER ? { auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS || '' } } : {}),
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 30000,
  });
}

async function sendMail({ to, subject, text }) {
  const t = transport();
  if (t === 'smtp' && canDeliver()) {
    smtp().sendMail({ from: process.env.MAIL_FROM, to, subject, text })
      .catch((error) => console.error(`[MAIL] not sent (${error.code || 'error'}): ${String(error.message).slice(0, 200)}`));
    return { delivered: true, transport: t };
  }
  if (t === 'outbox') {
    const dir = path.resolve(process.env.MAIL_OUTBOX_DIR || path.join(process.cwd(), 'mail-outbox'));
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${Date.now()}-${crypto.randomBytes(4).toString('hex')}.json`);
    fs.writeFileSync(file, JSON.stringify({ to, subject, text, at: new Date().toISOString() }, null, 2));
    return { delivered: true, transport: t };
  }
  if (t === 'log') {
    console.log(`[MAIL] to=${to} subject=${JSON.stringify(subject)} (body not logged)`);
    return { delivered: true, transport: t };
  }
  return { delivered: false, transport: t };
}

module.exports = { sendMail, canDeliver, missingSmtp, transport, REAL_TRANSPORTS };
