/**
 * Printing (pos-template/src/electron/printing/): receipts and kitchen tickets really reach a
 * printer. The printer here is a TCP server on this PC that keeps what it is sent.
 */
const { describe, it, beforeEach, afterEach, expect } = require('@jest/globals');
const net = require('net');
const path = require('path');

const { createTemplateMain, registerTemplateApp, activeSessions, ELECTRON } = require('./helpers/templateMain');
const sessions = require(path.join(ELECTRON, 'security', 'session.cjs'));
const { ticketBytes, pictureBytes, ticketHtml, needsPicture, PAGES } = require(path.join(ELECTRON, 'printing', 'ticketText.cjs'));
const { printOptions, scanNetwork, sendToNetwork } = require(path.join(ELECTRON, 'printing', 'printers.cjs'));
const { createPrintJobs } = require(path.join(ELECTRON, 'printing', 'printJobs.cjs'));

/** What a person would read on the paper: commands removed, letters decoded. */
function read(bytes, encoding = 'PC437') {
  const letters = new Map([...PAGES[encoding].codes].map(([char, code]) => [code, char]));
  let text = '';
  for (let i = 0; i < bytes.length; i++) {
    const byte = bytes[i];
    if (byte === 0x1b) { i += bytes[i + 1] === 0x40 ? 1 : 2; continue; }
    if (byte === 0x1d) { if (bytes[i + 1] === 0x56) { text += '[COUPE]\n'; i += 3; } else i += 2; continue; }
    text += byte < 128 ? String.fromCharCode(byte) : letters.get(byte);
  }
  return text;
}

async function pretendPrinter() {
  const jobs = [];
  let open = 0;
  const seen = { most: 0 };
  const server = net.createServer((socket) => {
    seen.most = Math.max(seen.most, ++open);
    const parts = [];
    socket.on('data', (part) => parts.push(part));
    socket.on('error', () => {});
    socket.on('close', () => { open--; if (parts.length) jobs.push(Buffer.concat(parts)); });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { jobs, seen, port: String(server.address().port), papers: () => jobs.map((job) => read(job)), close: () => new Promise((resolve) => server.close(resolve)) };
}
const until = async (check) => { for (let i = 0; i < 200 && !check(); i++) await new Promise((resolve) => setTimeout(resolve, 10)); };

let main;
let paper;
const boss = (channel, ...args) => main.invoke(channel, 1, ...args);
const addPrinter = (more = {}) => boss('hardware:addPrinter', { name: 'Comptoir', printer_type: 'receipt', connection_type: 'network_ip', ip_address: '127.0.0.1', port: paper.port, auto_cut: true, ...more });
/** Waits for the kitchen's tickets, then for the pretend printer to have them. */
const printed = async (count) => { await main.db.printJobs.idle(); await until(() => paper.jobs.length >= count); return paper.papers(); };

beforeEach(async () => {
  activeSessions.clear();
  activeSessions.now = () => Date.now();
  main = await createTemplateMain();
  await registerTemplateApp(main);
  const id = await main.createUser({ username: 'boss', role: 'admin' });
  await main.quietly(() => sessions.startSession(main.db, { sender: { id: 1 } }, id));
  await main.db.runQuery(`INSERT INTO products (id, name, price, family, category, stock, price_type, manage_stock, requires_kitchen, preparation_department) VALUES
    (1, 'Crêpe salée', 10, 'Plats', 'Plats', 50, 'ttc', 1, 1, 'Cuisine'), (2, 'Mojito', 8, 'Boissons', 'Boissons', 50, 'ttc', 1, 1, 'Bar'), (3, 'Eau', 1, 'Boissons', 'Boissons', 50, 'ttc', 1, 0, NULL)`);
  await boss('caisse:open-shift', { opening_float: 0 });
  paper = await pretendPrinter();
});
afterEach(async () => { await main.db.printJobs.idle(); await main.close(); await paper.close(); });

describe('a ticket on paper', () => {
  it('fits the width, writes the accents, the prices at the edge, and cuts', () => {
    const lines = [{ text: 'Café Élysée' }, { sep: true }, { text: '2x  Une très longue pizza aux quatre fromages et aux champignons', align: 'left' }, { label: 'Total', value: '12.50 €' }];
    for (const [paperWidth, columns] of [[58, 32], [80, 48]]) {
      const rows = read(ticketBytes(lines, { paperWidth })).split('\n');
      expect(Math.max(...rows.map((row) => row.length))).toBe(columns);
      expect(rows[0]).toBe('Café Élysée');
      expect(rows.find((row) => row.startsWith('Total'))).toMatch(/^Total +12\.50 EUR$/);
      expect(rows.join('\n')).toContain('[COUPE]');
    }
    expect(read(ticketBytes(lines, { encoding: 'PC858' }), 'PC858')).toContain('12.50 €');
    expect(read(ticketBytes([{ text: 'x' }], { cut: false }))).not.toContain('[COUPE]');
  });

  it('text from the shop can send no command to the printer, nor markup to Windows', () => {
    expect([...ticketBytes([{ text: 'a\x1bp\x00\x1d' }], { cut: false })].filter((byte) => byte === 0x70)).toHaveLength(1);
    expect(read(ticketBytes([{ text: 'a\x1b\x1d\nb' }], { cut: false }))).toContain('ab');
    expect(ticketHtml([{ text: '<img src=x>' }])).toContain('&lt;img src=x&gt;');
  });

  it('is drawn as a picture when the printer has no letters for it', () => {
    expect(needsPicture([{ text: 'Crêpe À la crème, 3 € 🍕' }], 'PC437')).toBe(false);
    expect(needsPicture([{ label: 'قهوة', value: '2' }], 'PC437')).toBe(true);
    const picture = pictureBytes({ width: 16, height: 1, dots: Uint8Array.from([1, ...Array(14).fill(0), 1]) }, { cut: false });
    expect([...picture.subarray(5, 15)]).toEqual([0x1d, 0x76, 0x30, 0, 2, 0, 1, 0, 0x80, 0x01]);
  });

  it('goes to Windows without a window, on paper as long as the ticket', () => {
    expect(printOptions('EPSON TM', 58, 960)).toMatchObject({ silent: true, deviceName: 'EPSON TM', pageSize: { width: 58000, height: 260350 } });
  });
});

describe('receipts', () => {
  const lines = [{ text: 'CAFÉ TUNIS', align: 'center' }, { label: 'TOTAL', value: '12.50 DT' }];

  it('come out on the receipt printer', async () => {
    await addPrinter();
    expect(await boss('print:receipt', lines)).toEqual({ printed: true, printer: 'Comptoir' });
    expect((await printed(1))[0]).toMatch(/CAFÉ TUNIS\nTOTAL +12\.50 DT\n\[COUPE\]/);
  });

  it('without a printer, the screen is told to use the Windows window; a dead one is an error', async () => {
    expect(await boss('print:receipt', lines)).toEqual({ printed: false, reason: 'no-printer' });
    const gone = await pretendPrinter();
    await gone.close();
    await addPrinter({ port: gone.port });
    expect(await boss('print:receipt', lines)).toMatchObject({ printed: false, reason: 'failed', message: expect.stringContaining('injoignable') });
  });

  it('the test page is real, and so is its failure', async () => {
    const { id } = await addPrinter();
    expect(await boss('hardware:testPrinterPrint', id)).toMatchObject({ success: true });
    expect((await printed(1))[0]).toContain("Test d'impression");
    expect((await boss('hardware:getPrinters'))[0].status).toBe('connected');
    await boss('hardware:updatePrinter', id, { connection_type: 'windows', device_name: 'Absente' });
    expect(await boss('hardware:testPrinterConnection', id)).toMatchObject({ success: false });
    expect((await boss('hardware:getPrinters'))[0].status).toBe('error');
  });

  it('the drawer test opens the drawer, or says why not', async () => {
    expect(await boss('hardware:testCashDrawer')).toMatchObject({ success: false });
    expect((await boss('hardware:getCashDrawerStatus')).isConnected).toBe(false);
    await addPrinter();
    expect(await boss('hardware:testCashDrawer')).toMatchObject({ success: true, method: 'network' });
    await until(() => paper.jobs.length);
    expect([...paper.jobs[0]]).toEqual([0x1b, 0x70, 0, 0x19, 0xfa]);
  });
});

describe('kitchen tickets', () => {
  const order = (lines, more = {}) => boss('pos:hold-ticket', { lines, tableNumber: '4', send: true, ...more });
  const pay = (lines, cents, more = {}) => boss('pos:checkout', { lines, method: 'card', expectedTotalCents: cents, ...more });

  it('come out when sent, then only what is new, and not again at payment', async () => {
    await addPrinter({ name: 'Cuisine', printer_type: 'kitchen' });
    await order([{ productId: 1, quantity: 2 }, { productId: 3, quantity: 1 }]);
    const [first] = await printed(1);
    expect(first).toMatch(/CUISINE\nTable 4\n/);
    expect(first).toContain('2 x Crêpe salée');
    expect(first).not.toContain('Eau');
    await order([{ productId: 1, quantity: 3 }], { openedTable: '4' });
    expect((await printed(2))[1]).toContain('1 x Crêpe salée');
    expect(await pay([{ productId: 1, quantity: 3 }], 3000, { tableNumber: '4', openedTable: '4' })).toMatchObject({ ok: true });
    expect(await printed(2)).toHaveLength(2);
  });

  it('a dish taken off is printed as cancelled', async () => {
    await addPrinter({ name: 'Cuisine', printer_type: 'kitchen' });
    await order([{ productId: 1, quantity: 2 }]);
    await printed(1);
    await order([{ productId: 1, quantity: 1 }], { openedTable: '4' });
    const papers = await printed(2);
    expect(papers).toHaveLength(2);
    expect(papers[1]).toMatch(/ANNULÉ[^]*1 x Crêpe salée[^]*Ne pas préparer/);
  });

  it('a sale paid at once prints too; an order that failed does not', async () => {
    await addPrinter({ name: 'Cuisine', printer_type: 'kitchen' });
    expect(await pay([{ productId: 1, quantity: 1 }], 1000)).toMatchObject({ ok: true });
    expect(await printed(1)).toHaveLength(1);
    main.db.printJobs.kitchenOrder(999);
    expect(await printed(1)).toHaveLength(1);
  });

  it('each department to its own printer, never two at once on the same one', async () => {
    const bar = await pretendPrinter();
    await addPrinter({ name: 'Cuisine', printer_type: 'kitchen' });
    const { id } = await addPrinter({ name: 'Bar', printer_type: 'bar', port: bar.port });
    await order([{ productId: 1, quantity: 1 }, { productId: 2, quantity: 1 }]);
    await printed(1);
    await until(() => bar.jobs.length);
    expect(paper.papers().join()).not.toContain('Mojito');
    expect(bar.papers()).toEqual([expect.stringContaining('Mojito')]);

    await boss('hardware:updatePrinter', id, { is_enabled: false });
    await order([{ productId: 1, quantity: 2 }, { productId: 2, quantity: 2 }], { openedTable: '4' });
    expect(await printed(3)).toHaveLength(3);
    expect(paper.seen.most).toBe(1);
    await bar.close();
  });

  it('routes: chosen printer, copies, one paper for both, or nothing', async () => {
    const { id } = await addPrinter({ name: 'Cuisine', printer_type: 'kitchen' });
    const names = (await boss('hardware:getDepartmentRoutes')).map((route) => route.department);
    expect(names).toEqual(expect.arrayContaining(['Cuisine', 'Bar', 'Pizza']));
    for (const department of ['Cuisine', 'Bar']) await boss('hardware:updateDepartmentRoute', department, { printer_id: id, auto_print: true, copies: 2, group_orders: true });
    await order([{ productId: 1, quantity: 1 }, { productId: 2, quantity: 1 }]);
    const [together] = await printed(1);
    expect(together.match(/Mojito/g)).toHaveLength(2);
    expect(together.match(/\[COUPE\]/g)).toHaveLength(2);
    for (const department of ['Cuisine', 'Bar']) await boss('hardware:updateDepartmentRoute', department, { printer_id: id, auto_print: false });
    await order([{ productId: 1, quantity: 2 }, { productId: 2, quantity: 1 }], { openedTable: '4' });
    expect(await printed(1)).toHaveLength(1);
  });

  it('the setting stops them; the button of the kitchen screen still prints', async () => {
    await addPrinter({ name: 'Cuisine', printer_type: 'kitchen' });
    await main.db.runQuery("INSERT OR REPLACE INTO settings (key, value) VALUES ('printKitchen', 'false')");
    await order([{ productId: 1, quantity: 1 }]);
    expect(await printed(0)).toHaveLength(0);
    const { id } = await main.db.getRow('SELECT id FROM kitchen_orders');
    expect(await boss('print:kitchen-order', id)).toMatchObject({ printed: true });
    expect(await printed(1)).toHaveLength(1);
  });
});

describe('a printer that does not answer', () => {
  const row = { id: 7, name: 'Cuisine' };
  const jobsWith = (printTicket, told = []) => createPrintJobs({ db: { getRow: async (sql) => (sql.includes('printer_configs') ? row : null), getData: async () => [] }, out: { printTicket }, retryMs: 1, settleMs: 1, notify: (failure) => told.push(failure) });

  it('is tried once more, unless something may have printed already', async () => {
    let tries = 0;
    const late = jobsWith(async () => { if (++tries === 1) throw Object.assign(new Error('off'), { reached: false }); });
    expect(await late.receipt([{ text: 'x' }])).toMatchObject({ printed: true });
    tries = 0;
    const half = jobsWith(async () => { tries++; throw Object.assign(new Error('cut off'), { reached: true }); });
    expect(await half.receipt([{ text: 'x' }])).toMatchObject({ printed: false, message: 'cut off' });
    expect(tries).toBe(1);
  });

  it('the screen is told of the kitchen ticket that is missing', async () => {
    const told = [];
    await jobsWith(async () => { throw new Error('plus de papier'); }, told).kitchenCancelled([{ department: 'Cuisine', place: 'Table 4', items: [] }]);
    expect(told).toEqual([{ what: 'Annulation (Table 4)', printer: 'Cuisine', message: 'plus de papier' }]);
  });
});

describe('looking for printers', () => {
  it('asks only the shop\'s own network, once per address', async () => {
    const asked = [];
    const connect = ({ host, port }) => {
      asked.push(host);
      const handlers = {};
      setImmediate(() => handlers[host === '192.168.5.50' ? 'connect' : 'error']?.(new Error('no')));
      return { on: (event, run) => { handlers[event] = run; }, end: () => {}, destroy: () => {}, port };
    };
    const own = (address, internal = false) => [{ family: 'IPv4', address, internal }];
    expect(await scanNetwork({ connect, interfaces: { a: own('192.168.5.10'), b: own('127.0.0.1', true), c: own('41.226.1.2') } })).toEqual([{ ip_address: '192.168.5.50', port: '9100' }]);
    expect(asked).toHaveLength(253);
    expect(asked.every((host) => host.startsWith('192.168.5.'))).toBe(true);
  });

  it('gives up on an address that never answers', async () => {
    await expect(sendToNetwork({ host: '10.0.0.1', port: 9100, timeoutMs: 20, connect: () => ({ on: () => {}, end: () => {}, destroy: () => {} }) })).rejects.toMatchObject({ reached: false });
  });
});
