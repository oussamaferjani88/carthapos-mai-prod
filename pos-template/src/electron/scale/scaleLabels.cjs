/**
 * The labels a shop's scale prints (licence module `weight-scale`): an EAN-13 that starts with
 * 20 to 29 and holds the product's number on the scale, then its weight or its price.
 *
 *   21 00012 00350 C   ->  product 12, 0.350 kg
 *
 * Makers place the figures differently, and no owner knows how: they scan one label and type
 * what is printed on it, `learnLabel` finds the layout. One layout per prefix, in the setting
 * `scale` next to the connected scale (lib/scaleLink.js in the renderer).
 *
 * A label with a price is turned into a weight, the only thing a product by the kilo is sold
 * and counted in: the line can differ from the label by the rounding of a gram.
 */
const { tr } = require('../i18n/index.cjs');
const { SaleRefusal } = require('../sales/saleRefusal.cjs');
const { measureOf, roundQuantity } = require('../stock/units.cjs');

const SETTING = 'scale';
const SCALE_SCHEMA = Object.freeze(['ALTER TABLE products ADD COLUMN scale_code TEXT DEFAULT NULL']);
const LABEL = /^2\d{12}$/;
const refuse = (code, message) => { throw new SaleRefusal(code, message); };

function validEan(code) {
  const digits = [...code].map(Number);
  return (10 - (digits.slice(0, 12).reduce((sum, digit, index) => sum + digit * (index % 2 ? 3 : 1), 0) % 10)) % 10 === digits[12];
}

/** « 0012 » and « 12 » are the same product; null when it is not a number. */
function scaleCodeOf(value) {
  const text = String(value ?? '').trim();
  return /^\d{1,6}$/.test(text) && Number(text) > 0 ? String(Number(text)) : null;
}

/** { number, kg } or { number, cents } read from a label, else null. */
function readLabel(code, layouts) {
  const text = String(code ?? '').trim();
  if (!LABEL.test(text) || !validEan(text)) return null;
  const layout = (layouts || []).find((one) => one.prefix === text.slice(0, 2));
  if (!layout) return null;
  const number = String(Number(text.slice(2, 2 + layout.code)));
  const value = Number(text.slice(12 - layout.value, 12)) / 10 ** layout.decimals;
  return layout.content === 'price' ? { number, cents: Math.round(value * 100) } : { number, kg: value };
}

/** The quantity a label stands for, in the product's unit. `kiloCents`: the price of one, VAT included. */
function labelQuantity(label, unit, unitCents) {
  if (label.kg !== undefined) return unit === 'g' ? Math.round(label.kg * 1000) : roundQuantity(label.kg);
  if (!(unitCents > 0)) return null;
  const quantity = label.cents / unitCents;
  return unit === 'g' ? Math.round(quantity) : roundQuantity(quantity);
}

/**
 * The layout of a label, from what is printed on it: the product's number and its weight in
 * kilos or its price. `written`: { number, content: 'weight'|'price', amount }.
 */
function learnLabel(code, written) {
  const text = String(code ?? '').trim();
  if (!/^\d{13}$/.test(text) || !validEan(text)) refuse('invalid-label', tr('Ce n\'est pas une étiquette de balance entière : scannez-la de nouveau'));
  if (!LABEL.test(text)) refuse('not-a-label', tr('Ce code est celui d\'un produit emballé, pas d\'une étiquette de balance (elles commencent par 2)'));
  const number = scaleCodeOf(written?.number) ?? refuse('no-number', tr('Tapez le numéro du produit sur la balance'));
  const content = written?.content === 'price' ? 'price' : 'weight';
  const amount = Number(String(written?.amount ?? '').trim().replace(',', '.'));
  if (!(amount > 0)) refuse('no-amount', content === 'price' ? tr('Tapez le prix écrit sur l\'étiquette') : tr('Tapez le poids écrit sur l\'étiquette'));
  const numbered = [5, 4, 6].filter((length) => String(Number(text.slice(2, 2 + length))) === number);
  if (numbered.length === 0) refuse('number-not-found', tr('Le numéro {number} n\'est pas dans cette étiquette. Vérifiez le numéro du produit sur la balance.', { number }));
  for (const value of [5, 6, 4]) {
    for (const decimals of content === 'price' ? [2, 3] : [3, 2]) {
      const code = numbered.find((length) => length + value <= 10);
      if (code && Number(text.slice(12 - value, 12)) === Math.round(amount * 10 ** decimals)) return { prefix: text.slice(0, 2), code, value, content, decimals };
    }
  }
  return refuse('amount-not-found', content === 'price' ? tr('Ce prix n\'est pas dans l\'étiquette : elle contient peut-être le poids') : tr('Ce poids n\'est pas dans l\'étiquette : elle contient peut-être le prix'));
}

/** { labels: [layout], device: {...}|null } */
async function readScale(db) {
  const row = await db.getRow('SELECT value FROM settings WHERE key = ?', [SETTING]).catch(() => null);
  try {
    const { labels, device } = JSON.parse(row?.value || '{}') || {};
    return { labels: Array.isArray(labels) ? labels : [], device: device?.port ? device : null };
  } catch {
    return { labels: [], device: null };
  }
}
const writeScale = (db, next) => db.runQuery(
  'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP', [SETTING, JSON.stringify(next)]);

async function addLabel(db, code, written) {
  const layout = learnLabel(code, written);
  const scale = await readScale(db);
  await writeScale(db, { ...scale, labels: [...scale.labels.filter((one) => one.prefix !== layout.prefix), layout].sort((a, b) => a.prefix.localeCompare(b.prefix)) });
  const product = await db.getRow('SELECT name FROM products WHERE scale_code = ?', [scaleCodeOf(written.number)]);
  return { layout, product: product?.name ?? null };
}
async function removeLabel(db, prefix) {
  const scale = await readScale(db);
  await writeScale(db, { ...scale, labels: scale.labels.filter((one) => one.prefix !== String(prefix)) });
}

/** How the connected scale talks (found by lib/scaleLink.js), or null to forget it. */
async function saveDevice(db, raw) {
  const device = raw ? {
    port: String(raw.port ?? '').slice(0, 60),
    label: String(raw.label ?? '').slice(0, 120),
    baud: [1200, 2400, 4800, 9600, 19200].includes(raw.baud) ? raw.baud : 9600,
    bits: raw.bits === 7 ? 7 : 8,
    parity: ['none', 'even', 'odd'].includes(raw.parity) ? raw.parity : 'none',
    ask: typeof raw.ask === 'string' ? raw.ask.slice(0, 8) : '',
  } : null;
  if (device && !device.port) refuse('no-port', tr('Choisissez la balance'));
  await writeScale(db, { ...(await readScale(db)), device });
}

/** The number a product has on the scale, checked; undefined leaves it as it is. `db`: { get, run }. */
async function checkScaleCode({ get }, raw, productId = 0) {
  if (raw === undefined) return undefined;
  if (raw === null || String(raw).trim() === '') return null;
  const code = scaleCodeOf(raw);
  if (!code) throw new Error(tr('Le numéro sur la balance est un nombre de 6 chiffres au plus'));
  const other = await get('SELECT name FROM products WHERE scale_code = ? AND id <> ?', [code, productId]);
  if (other) throw new Error(tr('Le numéro {code} est déjà celui de « {name} » sur la balance', { code, name: other.name }));
  return code;
}

/** The product and quantity of a scanned label: null when it is not one. `products`: the till's rows. */
async function findByLabel(db, code, products, priceOf) {
  const label = readLabel(code, (await readScale(db)).labels);
  if (!label) return null;
  const row = await db.getRow('SELECT id FROM products WHERE scale_code = ?', [label.number]);
  const product = row && products.find((one) => one.id === String(row.id));
  const unit = measureOf(product?.unit)?.unit;
  const quantity = unit === 'kg' || unit === 'g' ? labelQuantity(label, unit, priceOf(product)) : null;
  return quantity > 0 ? { match: 'barcode', products: [product], quantity } : { match: 'label', products: [], number: label.number };
}

module.exports = { SCALE_SCHEMA, readLabel, learnLabel, labelQuantity, readScale, addLabel, removeLabel, saveDevice, checkScaleCode, findByLabel };
