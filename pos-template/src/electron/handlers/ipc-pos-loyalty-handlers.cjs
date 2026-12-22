/**
 * The customer of a ticket (module `customer-management`) and the loyalty programme (module
 * `loyalty`): sales/loyalty.cjs. Access: security/channelRules.cjs. A business refusal is
 * returned as { ok: false, code, message }; the guard's refusals are thrown.
 */

const { sessionAuthor } = require('../security/session.cjs');
const { SaleRefusal } = require('../sales/saleRefusal.cjs');
const loyalty = require('../sales/loyalty.cjs');

const LIMIT = 30;
const fold = (value) => String(value || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const digits = (value) => String(value || '').replace(/\D/g, '');

/** A customer as the sale screen shows one. */
const ticketCustomer = (row) => (row ? { id: row.id, name: row.name, phone: row.phone || '', address: row.address || '', points: Number(row.loyalty_points) || 0 } : null);

function registerPosLoyaltyHandlers(ipcMain, db) {
  const answer = (channel, work) => ipcMain.handle(channel, async (event, ...args) => {
    try {
      return { ok: true, ...(await work(sessionAuthor(event, channel), ...args)) };
    } catch (error) {
      if (error instanceof SaleRefusal) return { ok: false, code: error.code, message: error.message };
      throw error;
    }
  });

  // By name or phone (« 22 123 » finds « +216 22123456 »); without a query, the latest visitors.
  ipcMain.handle('pos:sale-customers', async (_event, rawQuery) => {
    const query = fold(rawQuery).trim().slice(0, 60);
    const number = /^[\d\s+().-]+$/.test(query) ? digits(query) : '';
    const rows = (await db.getData(
      `SELECT id, name, phone, address, loyalty_points FROM customers WHERE COALESCE(is_active, 1) = 1
       ORDER BY last_visit_date IS NULL, last_visit_date DESC, name COLLATE NOCASE`)) || [];
    return rows.filter((row) => query === '' || (number ? digits(row.phone).includes(number) : fold(row.name).includes(query))).slice(0, LIMIT).map(ticketCustomer);
  });

  answer('pos:loyalty', async () => ({ program: await loyalty.readProgram((...args) => db.getRow(...args)), rewards: await loyalty.listRewards(db) }));
  answer('pos:loyalty-save', async (_author, change) => ({ program: await loyalty.saveProgram(db, change) }));
  answer('pos:loyalty-reward-save', (_author, reward) => loyalty.saveReward(db, reward));
  answer('pos:loyalty-reward-delete', async (_author, id) => { await loyalty.removeReward(db, id); return {}; });
  answer('pos:loyalty-adjust', (author, change) => loyalty.adjustPoints(db, change || {}, author));
  answer('pos:loyalty-history', async (_author, customerId) => ({ movements: await loyalty.pointsHistory(db, customerId) }));
}

module.exports = { registerPosLoyaltyHandlers, ticketCustomer };
