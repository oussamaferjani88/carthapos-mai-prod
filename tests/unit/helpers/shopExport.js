/**
 * A small shop's real export: the template's own till (handlers, schema) sells in three order
 * types, takes a return, receives and pays supplier deliveries, then writes its BI export ZIP.
 *
 *   T-shirt in sizes: M sold 2 and 1 given back, L sold 1, S sold 1 then taken off sale.
 *   Bondin: 2 x L at 18 and 10 belts at 10 (they cost 8) = 136, 50 paid.
 *   Centrale: one delivery of 40 entered by mistake, then cancelled.
 *   Revenue: 70 (on the spot) - 35 (return) + 39 (takeaway) + 35 (delivery) = 109.
 */
const path = require('path');

const { createTemplateMain, registerTemplateApp, activeSessions, ELECTRON, ALL_LICENCE_MODULES } = require('./templateMain');
const sessions = require(path.join(ELECTRON, 'security', 'session.cjs'));
const { IPCBiExportHandler } = require(path.join(ELECTRON, 'handlers', 'ipc-bi-export-handler.cjs'));

const quiet = { info: () => {}, warn: () => {}, error: () => {} };

/** Writes the export into `dir` (`more(admin, main)`: what else the shop did); returns { zip, metadata, warnings }. */
async function exportShop(dir, { clientId, sector = 'retail', modules = ALL_LICENCE_MODULES, more } = {}) {
  activeSessions.clear();
  activeSessions.now = () => Date.now();
  const main = await createTemplateMain();
  try {
    await registerTemplateApp(main);
    const admin = async (channel, ...args) => {
      const answer = await main.invoke(channel, 1, ...args);
      if (answer && answer.ok === false) throw new Error(`${channel}: ${answer.code} ${answer.message || ''}`);
      return answer;
    };
    const boss = await main.createUser({ username: 'boss', role: 'admin' });
    await main.quietly(() => sessions.startSession(main.db, { sender: { id: 1 } }, boss));
    await main.db.runQuery(`INSERT INTO products (id, name, price, cost_price, category, family, stock, price_type, manage_stock) VALUES
      (1, 'T-shirt', 35, 18, 'Hauts', 'Hauts', 0, 'ttc', 1), (2, 'Ceinture', 20, 8, 'Accessoires', 'Accessoires', 5, 'ttc', 1)`);
    await main.db.runQuery("INSERT INTO suppliers (id, name) VALUES (1, 'Bondin'), (2, 'Centrale')");

    const size = (name, priceCents, stock) => ({ size: name, color: 'Noir', priceCents, costCents: 1800, stock, barcode: '' });
    const all = [size('M', 3500, 4), size('L', 3900, 2), size('S', 3500, 1)];
    await admin('pos:variants-save', { productId: 1, variants: all });
    const rows = await main.db.getData('SELECT id, size FROM products WHERE parent_id = 1');
    const ids = Object.fromEntries(rows.map((row) => [row.size, row.id]));

    await admin('caisse:open-shift', { opening_float: 100 });
    const sell = (id, quantity, cents, order) => admin('pos:checkout', {
      lines: [{ productId: String(id), quantity }], discount: null, method: 'cash', expectedTotalCents: cents, ...(order ? { order } : {}),
    });
    const { receipt } = await sell(ids.M, 2, 7000);
    await sell(ids.L, 1, 3900, { type: 'takeaway', name: 'Ali', phone: '20000000' });
    await sell(ids.S, 1, 3500, { type: 'delivery', name: 'Sana', phone: '21000000', address: 'Rue de Sfax' });
    const sold = await admin('pos:refund-sale', receipt.saleId);
    await admin('pos:refund', { saleId: receipt.saleId, lines: [{ itemId: sold.lines[0].itemId, quantity: 1, restock: true }], method: 'cash', reason: 'changed-mind', expectedTotalCents: 3500 });

    await admin('pos:variants-save', { productId: 1, variants: all.slice(0, 2).map((row) => ({ ...row, id: ids[row.size], stock: undefined })) });
    await admin('pos:purchase-receive', {
      supplierId: 1, reference: 'F-88', paidCents: 5000, method: 'transfer',
      lines: [{ productId: ids.L, quantity: 2, costCents: 1800 }, { productId: 2, quantity: 10, costCents: 1000 }],
    });
    const mistake = await admin('pos:purchase-receive', { supplierId: 2, lines: [{ productId: 2, quantity: 4, costCents: 1000 }] });
    await admin('pos:purchase-cancel', mistake.id);

    if (more) await more(admin, main);

    const handler = new IPCBiExportHandler(quiet, { getDatabase: () => main.db.db }, main.ipc);
    handler._loadAppConfig = () => ({ clientId, theme: { sector, businessName: 'Boutique', timezone: 'Africa/Tunis' }, modules: modules.map((name) => ({ name, isEnabled: true })) });
    handler._getOutputDir = () => dir;
    const result = await handler.runExport();
    return { zip: result.filePath, metadata: result.metadata, warnings: result.validation.warnings };
  } finally {
    await main.close();
  }
}

module.exports = { exportShop };
