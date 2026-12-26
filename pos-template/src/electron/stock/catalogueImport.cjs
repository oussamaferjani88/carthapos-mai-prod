/**
 * A product list read from a file (lib/sheetFile.js reads it, lib/catalogueColumns.js names
 * its columns) and written to the catalogue, all in one transaction.
 *
 * `preview` runs exactly the same work and undoes it, so what the owner is told before
 * confirming is what will happen. A line that cannot be read is left out and said why; it
 * never stops the others.
 *
 * A product already there is recognised by its barcode, else by its name (and its size and
 * colour). It gets the file's figures only when the owner asks; an empty cell never erases
 * what is already known, and its stock changes only when asked too.
 */

const { tr } = require('../i18n/index.cjs');
const { vatRateIdForNewProduct } = require('../sales/defaultVat.cjs');
const { moveStock } = require('./stockLevel.cjs');
const { StockRefusal } = require('./stockRefusal.cjs');
const { fitsUnit, measureOf, roundQuantity } = require('./units.cjs');
const { keyOf, variantLabel, writeVariants } = require('./variants.cjs');
const { listFamilies } = require('../sales/kitchenFamilies.cjs');

const MAX_ROWS = 5000;
const MAX_CENTS = 99999999;
const MAX_QUANTITY = 100000;

const refuse = (message) => { throw new StockRefusal('invalid', message); };
const text = (value, max) => String(value ?? '').trim().replace(/\s+/g, ' ').slice(0, max);
const fold = (value) => text(value, 200).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const whole = (value, max, what) => {
  if (value === null || value === undefined) return null;
  const number = Number(value);
  if (!Number.isInteger(number) || number < 0 || number > max) refuse(`${what} illisible`);
  return number;
};

/** A stock figure: decimals for what is sold by weight only. */
const amount = (value, unit, what) => {
  if (value === null || value === undefined) return null;
  const number = Number(value);
  if (!(number >= 0) || number > MAX_QUANTITY || !fitsUnit(number, unit)) refuse(measureOf(unit) ? `${what} illisible` : tr('{what} : un nombre entier, ou l\'unité « kg »', { what }));
  return number;
};

const checkStock = (row, unit) => {
  row.stock = amount(row.stock, row.unit || unit, tr('Stock'));
  row.minStock = amount(row.minStock, row.unit || unit, tr('Stock minimum'));
};

function readRow(raw) {
  if (raw?.problem) refuse(text(raw.problem, 120));
  const row = {
    line: Number(raw?.line) || 0,
    name: text(raw?.name, 120),
    family: text(raw?.family, 60),
    barcode: text(raw?.barcode, 60),
    supplier: text(raw?.supplier, 120),
    unit: text(raw?.unit, 20),
    description: String(raw?.description ?? '').trim().slice(0, 1000),
    size: text(raw?.size, 40),
    color: text(raw?.color, 40),
    priceCents: whole(raw?.priceCents, MAX_CENTS, tr('Prix')),
    costCents: whole(raw?.costCents, MAX_CENTS, tr('Prix d\'achat')),
  };
  if (!row.name) refuse(tr('Pas de nom'));
  // Checked with the product (`checkStock`): one already known may be sold by weight.
  row.stock = raw?.stock ?? null;
  row.minStock = raw?.minStock ?? null;
  // « oui », « non », or nothing: then the product does as its family.
  const cooked = fold(raw?.kitchen);
  row.kitchen = cooked === '' ? null : /^(oui|o|yes|y|1|x|vrai|true|cuisine)$/.test(cooked);
  return row;
}

const UNDO = Symbol('undo');

/**
 * @param {{ rows: object[], updateExisting?: boolean, updateStock?: boolean, preview?: boolean }} asked
 * @returns {{ created: number, updated: number, skipped: number, families: string[], problems: { line: number, name: string, reason: string }[] }}
 */
async function importCatalogue(databaseManager, asked, author, { kitchen = false } = {}) {
  const rows = Array.isArray(asked?.rows) ? asked.rows : [];
  if (rows.length === 0) refuse(tr('Le fichier ne contient aucun produit'));
  if (rows.length > MAX_ROWS) refuse(`${MAX_ROWS} lignes au plus par fichier`);
  const userName = author?.name || '';
  const report = { created: 0, updated: 0, skipped: 0, families: [], problems: [] };

  const work = async (tx) => {
    const { run, get, all } = tx;
    const vatRateId = await vatRateIdForNewProduct({ get }, undefined);
    const byCode = new Map();
    const byName = new Map();
    const byVariant = new Map();
    const remember = (product) => {
      if (product.barcode) byCode.set(String(product.barcode), product);
      if (product.parent_id) byVariant.set(`${product.parent_id}|${keyOf(product.size, product.color)}`, product);
      else if (!byName.has(fold(product.name))) byName.set(fold(product.name), product);
    };
    const families = new Map();
    for (const product of await all('SELECT * FROM products WHERE COALESCE(is_service, 0) = 0 ORDER BY id')) {
      remember(product);
      if (product.family) families.set(fold(product.family), product.family);
    }
    const kitchenOf = new Map(kitchen ? (await listFamilies({ get, all })).map((family) => [fold(family.name), family]) : []);
    /** In a shop with a kitchen: the file's answer, else the family's. */
    const cookedAs = (row, family) => {
      if (!kitchen) return { cooked: 0, department: null };
      const known = kitchenOf.get(fold(family));
      const cooked = row.kitchen ?? known?.cooked === true;
      return { cooked: cooked ? 1 : 0, department: cooked ? known?.department || null : null };
    };
    // What the line being read wrote: known to the next ones only once it went through.
    let written = [];
    let newFamilies = [];
    for (const { name } of await all('SELECT name FROM product_families')) families.set(fold(name), name);
    for (const { name } of await all('SELECT name FROM categories')) if (!families.has(fold(name))) families.set(fold(name), name);

    /** The family as the shop already writes it; a new one is created once. */
    const familyOf = async (name) => {
      if (!name) return '';
      if (!families.has(fold(name))) {
        await run('INSERT OR IGNORE INTO product_families (name) VALUES (?)', [name]);
        families.set(fold(name), name);
        newFamilies.push(name);
      }
      return families.get(fold(name));
    };
    const insert = async (row, { family, priceCents, barcode }) => {
      const { lastID } = await run(
        `INSERT INTO products (name, price, cost_price, category, family, barcode, stock, min_stock, unit, supplier, description, vat_rate_id, price_type, manage_stock, requires_kitchen, preparation_department)
         VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, 'ttc', 1, ?, ?)`,
        [row.name, priceCents / 100, (row.costCents ?? 0) / 100, family, family, barcode || null, row.minStock ?? 0, row.unit || 'pièce', row.supplier, row.description, vatRateId, cookedAs(row, family).cooked, cookedAs(row, family).department]);
      const product = await get('SELECT * FROM products WHERE id = ?', [lastID]);
      written.push(product);
      return product;
    };
    /** Units put on the shelf, or the file's figure when it replaces the till's. */
    const stockTo = async (product, stock) => {
      if (stock === null) return;
      const { stock: now } = await get('SELECT stock FROM products WHERE id = ?', [product.id]);
      const delta = roundQuantity(stock - (Number(now) || 0));
      if (delta !== 0) await moveStock(tx, { productId: product.id, delta, type: delta > 0 ? 'in' : 'out', reason: 'Import de la liste de produits', reference: 'IMPORT', userName });
    };

    const update = async (product, row) => {
      const family = await familyOf(row.family);
      const changes = {
        ...(row.priceCents ? { price: row.priceCents / 100 } : {}),
        ...(row.costCents !== null ? { cost_price: row.costCents / 100 } : {}),
        ...(row.minStock !== null ? { min_stock: row.minStock } : {}),
        ...(family ? { family, category: family } : {}),
        ...(row.supplier ? { supplier: row.supplier } : {}),
        ...(row.unit ? { unit: row.unit } : {}),
        ...(row.description ? { description: row.description } : {}),
        ...(row.barcode ? { barcode: row.barcode } : {}),
        ...(kitchen && row.kitchen !== null ? { requires_kitchen: row.kitchen ? 1 : 0 } : {}),
      };
      const columns = Object.keys(changes);
      if (columns.length > 0) {
        await run(`UPDATE products SET ${columns.map((column) => `${column} = ?`).join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [...Object.values(changes), product.id]);
      }
      const stocked = !(product.manage_stock === 0 || product.manage_stock === false);
      if (asked.updateStock && stocked) await stockTo(product, row.stock);
      written.push({ ...product, ...changes });
    };

    /** One size or colour; its item is created by the first of its lines. */
    const importVariant = async (row) => {
      let item = byName.get(fold(row.name));
      const known = (row.barcode && byCode.get(row.barcode)) || (item && byVariant.get(`${item.id}|${keyOf(row.size, row.color)}`));
      checkStock(row, 'pièce');
      if (known && Number(known.on_sale ?? 1) !== 0) {
        if (!known.parent_id || keyOf(known.size, known.color) !== keyOf(row.size, row.color)) refuse(tr('Le code-barres {barcode} est déjà celui de « {name} »', { barcode: row.barcode, name: known.name }));
        if (!asked.updateExisting) return 'skipped';
        await update(known, row);
        return 'updated';
      }
      const priceCents = row.priceCents || Math.round((Number(item?.price) || 0) * 100);
      if (!priceCents) refuse(tr('Pas de prix'));
      if (!item) item = await insert({ ...row, stock: null, minStock: 0 }, { family: await familyOf(row.family), priceCents, barcode: null });
      const { n } = await get('SELECT COUNT(*) AS n FROM products WHERE parent_id = ?', [item.id]);
      await writeVariants(tx, item, [{
        size: row.size, color: row.color, priceCents, costCents: row.costCents ?? Math.round((Number(item.cost_price) || 0) * 100),
        minStock: row.minStock ?? 0, barcode: row.barcode, stock: row.stock ?? 0,
      }], userName, { keep: true });
      const child = (await all('SELECT * FROM products WHERE parent_id = ?', [item.id])).find((candidate) => keyOf(candidate.size, candidate.color) === keyOf(row.size, row.color));
      await run('UPDATE products SET variant_position = ? WHERE id = ?', [n, child.id]);
      written.push(child);
      return 'created';
    };

    const importProduct = async (row) => {
      const known = (row.barcode && byCode.get(row.barcode)) || byName.get(fold(row.name));
      checkStock(row, known?.unit);
      if (known) {
        if (!asked.updateExisting) return 'skipped';
        await update(known, row);
        return 'updated';
      }
      if (!row.priceCents) refuse(tr('Pas de prix'));
      const product = await insert(row, { family: await familyOf(row.family), priceCents: row.priceCents, barcode: row.barcode });
      await stockTo(product, row.stock);
      return 'created';
    };

    const seen = new Set();
    for (const raw of rows) {
      await run('SAVEPOINT line');
      written = [];
      newFamilies = [];
      try {
        const row = readRow(raw);
        const label = variantLabel(row.size, row.color);
        const key = `${fold(row.name)}|${keyOf(row.size, row.color)}`;
        if (seen.has(key)) refuse(tr('Deux fois dans le fichier'));
        seen.add(key);
        report[label ? await importVariant(row) : await importProduct(row)] += 1;
        written.forEach(remember);
        report.families.push(...newFamilies);
      } catch (error) {
        if (!(error instanceof StockRefusal)) throw error;
        // Nothing of a refused line stays: not its item without sizes, nor its family.
        await run('ROLLBACK TO line');
        newFamilies.forEach((name) => families.delete(fold(name)));
        report.problems.push({ line: Number(raw?.line) || 0, name: text(raw?.name, 120), reason: error.message });
      }
      await run('RELEASE line');
    }
    if (asked.preview) throw UNDO;
  };

  await databaseManager.runTransaction(work).catch((error) => { if (error !== UNDO) throw error; });
  return report;
}

module.exports = { importCatalogue, MAX_ROWS };
