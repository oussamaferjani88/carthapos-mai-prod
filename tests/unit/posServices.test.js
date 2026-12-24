/**
 * Services and appointments (pos-template/src/electron/sales/services.cjs) through the app's
 * guarded IPC on the template's real schema: a service is sold like a product and appears
 * nowhere among the goods; an appointment is paid once, by the ticket that carries it.
 */
const { describe, it, beforeEach, afterEach, expect } = require('@jest/globals');
const path = require('path');

const { createTemplateMain, registerTemplateApp, activeSessions, ELECTRON, ALL_LICENCE_MODULES } = require('./helpers/templateMain');
const sessions = require(path.join(ELECTRON, 'security', 'session.cjs'));
const { linkOldServices } = require(path.join(ELECTRON, 'sales', 'services.cjs'));

const SENDER = { admin: 1, cashier: 2 };
let main;
const admin = (channel, ...args) => main.invoke(channel, SENDER.admin, ...args);
const cashier = (channel, ...args) => main.invoke(channel, SENDER.cashier, ...args);
const row = (sql, params) => main.db.getRow(sql, params);
const failure = (promise) => promise.then(() => 'resolved', (error) => error.message);
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const cut = { name: 'Coupe femme', description: 'Avec shampoing', price: 35, duration: 45, category: 'Coiffure' };
const names = async (channel) => { const answer = await admin(channel); return (answer.products ?? answer).map((product) => product.name); };
const book = (serviceId, extra = {}) => admin('add-appointment', { customerId: 1, serviceId, appointmentDate: `${today()}T10:00`, notes: 'Mèches', ...extra });
const only = async () => (await admin('get-appointments', today()))[0];
const pay = (appointmentId, productId, expectedTotalCents, extra = {}) => cashier('pos:checkout', { lines: [{ productId, quantity: 1 }], method: 'cash', expectedTotalCents, appointmentId, ...extra });

async function start(licensedModules = ALL_LICENCE_MODULES) {
  activeSessions.clear();
  activeSessions.now = () => Date.now();
  main = await createTemplateMain();
  await registerTemplateApp(main, { licensedModules });
  const ids = { admin: await main.createUser({ username: 'boss', role: 'admin' }), cashier: await main.createUser({ username: 'kim', role: 'cashier' }) };
  for (const who of Object.keys(ids)) await main.quietly(() => sessions.startSession(main.db, { sender: { id: SENDER[who] } }, ids[who]));
  await main.db.runQuery("INSERT INTO products (id, name, price, category, stock, manage_stock) VALUES (1, 'Shampoing', 12, 'Produits', 5, 1)");
  await main.db.runQuery("INSERT INTO customers (id, name, phone) VALUES (1, 'Salma Béji', '22 123 456')");
  await cashier('caisse:open-shift', { opening_float: 100 });
}
beforeEach(() => start());
afterEach(async () => { activeSessions.clear(); await main.close(); });

describe('a service', () => {
  it('keeps everything typed, and is sold at the till but is not among the goods', async () => {
    const { id } = await admin('add-service', cut);
    expect((await admin('get-services'))[0]).toMatchObject({ id, ...cut, is_active: 1 });
    expect(await names('pos:catalog')).toEqual(['Coupe femme', 'Shampoing']);
    expect(await names('pos:stock-list')).toEqual(['Shampoing']);
    const product = (await admin('pos:catalog')).products[0];
    expect(product).toMatchObject({ category: 'Coiffure', priceCents: 3500, manageStock: false, service: true });
    const paid = await cashier('pos:checkout', { lines: [{ productId: product.id, quantity: 2 }], method: 'cash', expectedTotalCents: 7000 });
    expect(paid.receipt.lines[0]).toMatchObject({ name: 'Coupe femme', quantity: 2 });
    expect(await row('SELECT stock FROM products WHERE id = 1')).toEqual({ stock: 5 });
  });

  it('is changed, for the till too; its name is its own', async () => {
    const { id } = await admin('add-service', cut);
    await admin('update-service', id, { ...cut, name: 'Coupe', price: 40 });
    expect((await admin('pos:catalog')).products[0]).toMatchObject({ name: 'Coupe', priceCents: 4000 });
    expect(await row('SELECT COUNT(*) AS n FROM products WHERE is_service = 1')).toEqual({ n: 1 });
    await admin('add-service', { ...cut, name: 'Barbe' });
    expect(await failure(admin('update-service', id, { ...cut, name: 'BARBE' }))).toMatch('Il y a déjà un service');
    for (const wrong of [{ name: ' ' }, { price: -1 }, { price: '' }, { price: 'abc' }, { duration: 2 }]) {
      expect(await failure(admin('update-service', id, { ...cut, ...wrong }))).not.toBe('resolved');
    }
  });

  it('switched off or taken away, it leaves the till; the past sales keep it and its name is free', async () => {
    const { id } = await admin('add-service', cut);
    await admin('update-service', id, { ...cut, is_active: false });
    expect(await names('pos:catalog')).toEqual(['Shampoing']);
    await admin('update-service', id, { ...cut, is_active: true });
    const productId = (await admin('pos:catalog')).products[0].id;
    await cashier('pos:checkout', { lines: [{ productId, quantity: 1 }], method: 'card', expectedTotalCents: 3500 });
    await admin('delete-service', id);
    expect(await admin('get-services')).toEqual([]);
    expect(await names('pos:catalog')).toEqual(['Shampoing']);
    expect(await row('SELECT p.name FROM sale_items i JOIN products p ON p.id = i.product_id')).toEqual({ name: 'Coupe femme' });
    await admin('add-service', cut);
    expect(await names('pos:catalog')).toEqual(['Coupe femme', 'Shampoing']);
  });

  it('booked for later, it cannot be taken away', async () => {
    const { id } = await admin('add-service', cut);
    const appointment = await book(id);
    expect(await failure(admin('delete-service', id))).toMatch('Un rendez-vous à venir');
    expect(await failure(admin('update-service', id, { ...cut, is_active: false }))).toMatch('Un rendez-vous à venir');
    await admin('update-appointment-status', appointment.id, 'cancelled');
    expect(await failure(admin('delete-service', id))).toBe('resolved');
  });

  it('is not sold by a shop without the module', async () => {
    await admin('add-service', cut);
    await main.close();
    await start(ALL_LICENCE_MODULES.filter((name) => name !== 'services' && name !== 'appointments'));
    await main.db.runQuery("INSERT INTO services (name, price) VALUES ('Coupe', 20)");
    await linkOldServices(main.db);
    expect(await names('pos:catalog')).toEqual(['Shampoing']);
  });

  it('written before the update: linked once, and the old appointments get its name, duration and price', async () => {
    await main.db.runQuery("INSERT INTO services (id, name, price, duration) VALUES (9, 'Brushing', 18, 25)");
    await main.db.runQuery(`INSERT INTO appointments (customer_name, service_id, appointment_date) VALUES ('Ali', 9, '${today()}T09:00')`);
    await linkOldServices(main.db);
    await linkOldServices(main.db);
    expect(await row('SELECT COUNT(*) AS n FROM products WHERE is_service = 1')).toEqual({ n: 1 });
    expect(await only()).toMatchObject({ service_name: 'Brushing', price: 18, duration: 25, paid: false });
  });
});

describe('an appointment', () => {
  it('keeps its service, duration and customer, and can be changed', async () => {
    const { id: serviceId } = await admin('add-service', cut);
    const { id: other } = await admin('add-service', { ...cut, name: 'Coloration', price: 80, duration: 120 });
    const { id } = await book(serviceId, { duration: 60 });
    expect(await only()).toMatchObject({ customer_name: 'Salma Béji', customer_phone: '22 123 456', service_name: 'Coupe femme', duration: 60, price: 35, notes: 'Mèches', paid: false });
    await admin('update-appointment', id, { customerId: 1, serviceId: other, appointmentDate: `${today()}T15:30`, duration: 90, notes: '' });
    expect(await only()).toMatchObject({ id, service_name: 'Coloration', duration: 90, price: 80, appointment_date: `${today()}T15:30`, notes: '' });
    expect(await failure(book(serviceId, { appointmentDate: 'demain' }))).toMatch('Date');
    expect(await failure(book(serviceId, { customerId: 77 }))).toMatch("Ce client n'existe plus");
  });

  it('is paid at the sale screen, once, by the ticket that has its service', async () => {
    const { id: serviceId } = await admin('add-service', cut);
    const { id } = await book(serviceId);
    const ticket = await cashier('pos:appointment-ticket', id);
    expect(ticket).toMatchObject({ ok: true, appointmentId: id, ticketId: null, customer: { id: 1, name: 'Salma Béji' } });
    // Something else was paid: the appointment still waits.
    await pay(id, '1', 1200);
    expect((await only()).paid).toBe(false);
    const paid = await pay(id, ticket.productId, 3500, { customerId: 1 });
    expect(await only()).toMatchObject({ paid: true, status: 'completed', price: 35, receipt_number: paid.receipt.receiptNumber });
    expect(await pay(id, ticket.productId, 3500)).toMatchObject({ ok: false, code: 'appointment-paid' });
    expect(await cashier('pos:appointment-ticket', id)).toMatchObject({ ok: false, code: 'appointment-paid' });
    expect(await failure(admin('update-appointment-status', id, 'cancelled'))).toMatch('déjà encaissé');
    // What was paid does not follow the service's next prices.
    await admin('update-service', serviceId, { ...cut, price: 50 });
    expect((await only()).price).toBe(35);
  });

  it('given back, it can be paid again', async () => {
    const { id: serviceId } = await admin('add-service', cut);
    const { id } = await book(serviceId);
    const { productId } = await cashier('pos:appointment-ticket', id);
    const { receipt } = await pay(id, productId, 3500);
    const { lines } = await cashier('pos:refund-sale', receipt.saleId);
    expect(await cashier('pos:refund', { saleId: receipt.saleId, lines: [{ itemId: lines[0].itemId, quantity: 1 }], method: 'cash', reason: 'defective', expectedTotalCents: 3500 })).toMatchObject({ ok: true });
    expect((await only()).paid).toBe(false);
    expect(await pay(id, productId, 3500)).toMatchObject({ ok: true });
  });

  it('put on hold, its ticket is the one opened again and still pays it', async () => {
    const { id: serviceId } = await admin('add-service', cut);
    const { id } = await book(serviceId);
    const { productId } = await cashier('pos:appointment-ticket', id);
    const held = await cashier('pos:hold-ticket', { lines: [{ productId, quantity: 1 }], customerId: 1, appointmentId: id });
    expect(await cashier('pos:appointment-ticket', id)).toMatchObject({ ok: true, ticketId: held.id });
    expect(await cashier('pos:recall-ticket', held.id)).toMatchObject({ ok: true, appointmentId: id });
  });

  it('is paid by the built-in sale screen too', async () => {
    const { id: serviceId } = await admin('add-service', cut);
    const { id } = await book(serviceId);
    const { productId } = await cashier('pos:appointment-ticket', id);
    const sale = { items: [{ id: Number(productId), name: 'Coupe femme', quantity: 1, price: 35 }], subtotal: 35, total: 35, tax: 0, discount: 0, payment_method: 'cash', appointment_id: id };
    await cashier('add-sale', sale);
    expect((await only()).paid).toBe(true);
    expect(await failure(cashier('add-sale', sale))).toMatch('déjà encaissé');
  });

  it('a shop with appointments and no customer file can still add who it is for', async () => {
    await main.close();
    await start(['appointments', 'services']);
    const { id: customerId } = await admin('add-customer', { name: 'Nour', phone: '55 000 111' });
    const { id: serviceId } = await admin('add-service', cut);
    await book(serviceId, { customerId });
    expect((await admin('pos:sale-customers', 'nour'))[0]).toMatchObject({ id: customerId });
    expect(await only()).toMatchObject({ customer_name: 'Nour' });
  });
});
