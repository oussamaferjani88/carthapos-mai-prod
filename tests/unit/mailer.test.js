/** Outgoing mail (backend/services/mailer.js): a real SMTP exchange with a local server. */
const net = require('net');
const { sendMail, canDeliver, missingSmtp } = require('../../backend/services/mailer.js');
const { productionConfigErrors } = require('../../backend/security/startupChecks.js');

const saved = { ...process.env };
afterEach(() => { process.env = { ...saved }; });

/** Takes one message; resolves with what it was given. */
function mailServer() {
  let done;
  const message = new Promise((resolve) => { done = resolve; });
  const server = net.createServer((socket) => {
    let buffer = '';
    let data = false;
    const seen = { to: '', body: '' };
    socket.on('error', () => {});
    socket.write('220 test\r\n');
    socket.on('data', (part) => {
      buffer += part;
      for (;;) {
        const end = buffer.indexOf(data ? '\r\n.\r\n' : '\r\n');
        if (end < 0) return;
        const text = buffer.slice(0, end);
        buffer = buffer.slice(end + (data ? 5 : 2));
        if (data) { seen.body = text; data = false; socket.write('250 ok\r\n'); done(seen); continue; }
        if (/^RCPT/i.test(text)) seen.to = text;
        if (/^DATA/i.test(text)) { data = true; socket.write('354 go\r\n'); } else if (/^QUIT/i.test(text)) socket.end('221 bye\r\n');
        else socket.write('250 ok\r\n');
      }
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ port: server.address().port, message, close: () => server.close() })));
}

it('sends through the SMTP account', async () => {
  const server = await mailServer();
  Object.assign(process.env, { MAIL_TRANSPORT: 'smtp', SMTP_HOST: '127.0.0.1', SMTP_PORT: String(server.port), MAIL_FROM: 'CarthaPOS <no-reply@example.test>' });
  expect(canDeliver()).toBe(true);
  await expect(sendMail({ to: 'shop@example.test', subject: 'Lien', text: 'http://x/reset?token=abc' })).resolves.toMatchObject({ transport: 'smtp' });
  const got = await server.message;
  server.close();
  expect(got.to).toContain('shop@example.test');
  expect(got.body).toContain('token');
});

it('a dead mail server never fails or slows the answer, and the log keeps no link', async () => {
  const log = jest.spyOn(console, 'error').mockImplementation(() => {});
  Object.assign(process.env, { MAIL_TRANSPORT: 'smtp', SMTP_HOST: '127.0.0.1', SMTP_PORT: '1', MAIL_FROM: 'a@example.test' });
  await expect(sendMail({ to: 'shop@example.test', subject: 's', text: 'secret-token' })).resolves.toBeDefined();
  for (let i = 0; i < 50 && !log.mock.calls.length; i += 1) await new Promise((r) => setTimeout(r, 50));
  expect(log).toHaveBeenCalled();
  expect(JSON.stringify(log.mock.calls)).not.toContain('secret-token');
  log.mockRestore();
});

it('an incomplete SMTP account cannot deliver, and production refuses to start with it', () => {
  Object.assign(process.env, { MAIL_TRANSPORT: 'smtp', SMTP_HOST: '', MAIL_FROM: 'a@example.test' });
  expect(canDeliver()).toBe(false);
  expect(missingSmtp()).toEqual(['SMTP_HOST']);
  expect(productionConfigErrors({ NODE_ENV: 'production', MAIL_TRANSPORT: 'smtp' }).join()).toMatch(/MAIL_TRANSPORT=smtp needs SMTP_HOST and MAIL_FROM/);
});
