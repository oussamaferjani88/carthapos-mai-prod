/**
 * Recipes and production (licence module `production`; page src/pages/Production.jsx).
 *
 * An ingredient is a product: stock, deliveries and counts know it, and `is_ingredient` keeps
 * the ones nobody buys away from the till. A recipe says what `made` units of a product need.
 *
 *   mode `sale`: a dish made when it is ordered. It has no stock of its own; its ingredients
 *     leave when it is sold, down to those of a sauce made the same way.
 *   mode `batch`: bread, dough, a sauce made in advance. Producing it takes the ingredients and
 *     puts it in the stock; selling it takes only it.
 *
 * A missing ingredient never stops a sale: the customer is there, and the figures of a kitchen
 * are never exact. A production says what is missing and goes on if the owner insists.
 * The cost price of what has a recipe is worked out from the ingredients', and follows them.
 */
const { tr } = require('../i18n/index.cjs');
const { centsFromDb } = require('../money.cjs');
const { StockRefusal } = require('../stock/stockRefusal.cjs');
const { fitsUnit, measureOf, quantityText, roundQuantity } = require('../stock/units.cjs');
const { moveStock } = require('../stock/stockLevel.cjs');
const { addToBatch, readBatch, settleBatches, takeBack, takeForSale } = require('../stock/batches.cjs');
const { SHELF_SQL } = require('../stock/variants.cjs');

const RECIPE_SCHEMA = Object.freeze([
  'ALTER TABLE products ADD COLUMN is_ingredient INTEGER DEFAULT 0',
  `CREATE TABLE IF NOT EXISTS recipes (
    product_id INTEGER PRIMARY KEY,
    made DECIMAL(12,3) NOT NULL DEFAULT 1,
    mode TEXT NOT NULL DEFAULT 'sale',
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS recipe_items (
    product_id INTEGER NOT NULL,
    ingredient_id INTEGER NOT NULL,
    quantity DECIMAL(12,3) NOT NULL,
    position INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (product_id, ingredient_id)
  )`,
  `CREATE TABLE IF NOT EXISTS productions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id INTEGER NOT NULL,
    product_name TEXT NOT NULL,
    quantity DECIMAL(12,3) NOT NULL,
    cost DECIMAL(10,2) NOT NULL DEFAULT 0,
    used TEXT NOT NULL DEFAULT '[]',
    batch_id INTEGER DEFAULT NULL,
    user_name TEXT,
    status TEXT NOT NULL DEFAULT 'done',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`,
  'CREATE INDEX IF NOT EXISTS idx_recipe_items_ingredient ON recipe_items(ingredient_id)',
]);

/** The products nobody buys: `p` is the table's name in the query. */
const SOLD_SQL = (p) => `COALESCE(${p}.is_ingredient, 0) = 0`;
const MODES = ['sale', 'batch'];
const MAX_ITEMS = 60;
const FAMILY = 'Ingrédients';
const refuse = (code, message, details) => { throw Object.assign(new StockRefusal(code, message), details ? { details } : {}); };
const idOf = (value) => (Number.isInteger(Number(value)) && Number(value) > 0 ? Number(value) : null);
const isManaged = (value) => !(value === 0 || value === false || value === '0');
const text = (value, max) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, max) : '');

/** productId -> { made, mode, items: [{ id, quantity }] }, ingredients that no longer exist left out. */
async function readRecipes(all) {
  const [recipes, items] = [
    await all('SELECT r.* FROM recipes r JOIN products p ON p.id = r.product_id', []),
    await all('SELECT i.* FROM recipe_items i JOIN products p ON p.id = i.ingredient_id ORDER BY i.position', []),
  ];
  const map = new Map((recipes || []).map((row) => [row.product_id, { made: row.made, mode: row.mode, items: [] }]));
  for (const item of items || []) map.get(item.product_id)?.items.push({ id: item.ingredient_id, quantity: item.quantity });
  return map;
}

/** What `quantity` of a recipe takes off the shelf: a dish made on order inside it gives its own ingredients. */
function needsOf(recipes, productId, quantity, needs = new Map(), seen = []) {
  const recipe = recipes.get(productId);
  if (!recipe || seen.includes(productId)) return needs;
  for (const item of recipe.items) {
    const wanted = (item.quantity * quantity) / recipe.made;
    if (recipes.get(item.id)?.mode === 'sale') needsOf(recipes, item.id, wanted, needs, [...seen, productId]);
    else needs.set(item.id, (needs.get(item.id) || 0) + wanted);
  }
  return needs;
}

/** Cost of one unit, in cents (not rounded): `costs` holds the price paid for what is bought. */
function unitCost(recipes, costs, productId, seen = []) {
  const recipe = recipes.get(productId);
  if (!recipe || recipe.items.length === 0 || seen.includes(productId)) return costs.get(productId) || 0;
  return recipe.items.reduce((sum, item) => sum + item.quantity * unitCost(recipes, costs, item.id, [...seen, productId]), 0) / recipe.made;
}
const costsOf = async (all) => new Map((await all('SELECT id, cost_price FROM products', [])).map((row) => [row.id, centsFromDb(row.cost_price)]));

/**
 * After anything that may change a cost or a product: the cost prices follow the ingredients',
 * and a dish made on order is not followed in stock.
 */
async function syncRecipes({ run, all }) {
  const recipes = await readRecipes(all);
  if (recipes.size === 0) return;
  const costs = await costsOf(all);
  for (const [id] of recipes) {
    const cents = Math.round(unitCost(recipes, costs, id));
    if (cents > 0 && cents !== costs.get(id)) await run('UPDATE products SET cost_price = ? WHERE id = ?', [cents / 100, id]);
  }
  await run("UPDATE products SET manage_stock = 0 WHERE COALESCE(manage_stock, 1) <> 0 AND id IN (SELECT product_id FROM recipes WHERE mode = 'sale')");
}

/** One ingredient leaves the shelf. `floor`: never below zero (a production); a sale may go under. */
async function takeIngredient(tx, { productId, quantity, reason, reference, userName, floor = false }) {
  const product = await tx.get('SELECT id, name, stock, unit, manage_stock FROM products WHERE id = ?', [productId]);
  const units = roundQuantity(quantity);
  if (!product || !isManaged(product.manage_stock) || !(units > 0)) return 0;
  const before = Number(product.stock) || 0;
  const taken = floor ? Math.min(units, Math.max(0, before)) : units;
  if (taken === 0) return 0;
  await takeForSale(tx, { productId, name: product.name, quantity: taken, stock: before, unit: product.unit, lenient: true });
  await tx.run('UPDATE products SET stock = ROUND(stock - ?, 3), updated_at = CURRENT_TIMESTAMP WHERE id = ?', [taken, productId]);
  await settleBatches(tx, productId);
  await tx.run(
    `INSERT INTO stock_movements (product_id, product_name, movement_type, quantity, stock_before, stock_after, reason, reference, user_name) VALUES (?, ?, 'out', ?, ?, ?, ?, ?, ?)`,
    [productId, product.name, taken, before, roundQuantity(before - taken), reason, reference, userName]);
  return taken;
}

/** The ingredients of what was just sold. `sold`: [{ id, quantity }]. */
async function takeSold(tx, sold, { saleId, userName }) {
  const recipes = await readRecipes(tx.all);
  const needs = new Map();
  for (const { id, quantity } of sold) if (recipes.get(Number(id))?.mode === 'sale') needsOf(recipes, Number(id), quantity, needs);
  for (const [productId, quantity] of needs) await takeIngredient(tx, { productId, quantity, reason: `Ingrédients de la vente #${saleId}`, reference: `SALE-${saleId}`, userName });
}

/** Everything the page shows. */
async function listProduction(db) {
  const all = (sql, params) => db.getData(sql, params);
  const [recipes, rows, made, lost] = await Promise.all([
    readRecipes(all),
    all(`SELECT id, name, unit, stock, min_stock, price, cost_price, manage_stock, is_ingredient, COALESCE(NULLIF(family, ''), category, '') AS family, barcode FROM products WHERE ${SHELF_SQL('products')} AND NOT (COALESCE(is_service, 0) = 1 AND COALESCE(on_sale, 1) = 0) ORDER BY name COLLATE NOCASE`, []),
    all("SELECT *, DATE(created_at, 'localtime') = DATE('now', 'localtime') AS today FROM productions ORDER BY id DESC LIMIT 200", []),
    all(`SELECT m.id, m.product_name, m.quantity, m.reason, m.created_at, m.user_name, p.unit, p.cost_price, DATE(m.created_at, 'localtime') = DATE('now', 'localtime') AS today
      FROM stock_movements m LEFT JOIN products p ON p.id = m.product_id WHERE m.movement_type = 'waste' ORDER BY m.id DESC LIMIT 200`, []),
  ]);
  const costs = new Map(rows.map((row) => [row.id, centsFromDb(row.cost_price)]));
  const stock = new Map(rows.map((row) => [row.id, isManaged(row.manage_stock) ? Number(row.stock) || 0 : Infinity]));
  const unitOf = (value) => (measureOf(value) ? { unit: measureOf(value).unit } : {});
  /** How many the ingredients in stock are enough for; null: nothing limits it. */
  const possible = (id) => {
    const limits = [...needsOf(recipes, id, 1)].filter(([, need]) => need > 0).map(([one, need]) => Math.max(0, stock.get(one) ?? 0) / need);
    const least = Math.min(...limits);
    return Number.isFinite(least) ? least : null;
  };
  return {
    products: rows.map((row) => {
      const recipe = recipes.get(row.id);
      const measured = measureOf(row.unit);
      const can = recipe ? possible(row.id) : null;
      return {
        id: row.id, name: row.name, family: row.family, barcode: row.barcode || '', ...unitOf(row.unit), stock: Number(row.stock) || 0, threshold: Number(row.min_stock) || 0, priceCents: centsFromDb(row.price), costCents: costs.get(row.id),
        managed: isManaged(row.manage_stock), ingredient: Number(row.is_ingredient) === 1,
        ...(recipe ? { recipe: { made: recipe.made, mode: recipe.mode, items: recipe.items.map((item) => ({ productId: item.id, quantity: item.quantity })), possible: can === null ? null : measured ? roundQuantity(can) : Math.floor(can + 1e-9) } } : {}),
      };
    }),
    productions: made.map((row) => ({ id: row.id, name: row.product_name, quantity: row.quantity, costCents: centsFromDb(row.cost), by: row.user_name || '', at: row.created_at, today: row.today === 1, cancelled: row.status === 'cancelled', ...unitOf(rows.find((product) => product.id === row.product_id)?.unit) })),
    losses: lost.map((row) => ({ id: row.id, name: row.product_name, quantity: row.quantity, reason: row.reason || '', by: row.user_name || '', at: row.created_at, today: row.today === 1, costCents: Math.round(centsFromDb(row.cost_price) * row.quantity), ...unitOf(row.unit) })),
  };
}

/** A recipe, whole: { productId, made, mode, items: [{ productId, quantity }] }. */
async function saveRecipe(db, sent) {
  const mode = MODES.includes(sent?.mode) ? sent.mode : refuse('invalid-mode', tr('Dites quand ce produit est préparé'));
  const items = (Array.isArray(sent.items) ? sent.items : []).map((item) => ({ id: idOf(item?.productId), quantity: Number(item?.quantity) }));
  if (items.length === 0) refuse('empty', tr('Ajoutez au moins un ingrédient'));
  if (items.length > MAX_ITEMS) refuse('too-many', tr('{MAX_ITEMS} ingrédients au plus', { MAX_ITEMS }));
  if (new Set(items.map((item) => item.id)).size !== items.length) refuse('duplicate', tr('Un ingrédient est présent deux fois'));
  return db.runTransaction(async (tx) => {
    const product = await tx.get(`SELECT id, name, unit FROM products WHERE id = ? AND ${SHELF_SQL('products')}`, [idOf(sent.productId)]) ?? refuse('unknown-product', tr('Choisissez un produit'));
    const made = Number(sent.made);
    if (!(made > 0) || made > 100000 || !fitsUnit(made, product.unit)) refuse('invalid-quantity', tr('Indiquez combien cette recette donne'));
    for (const item of items) {
      const ingredient = await tx.get('SELECT name FROM products WHERE id = ?', [item.id]) ?? refuse('unknown-product', tr('Ingrédient introuvable'));
      // An egg in twelve biscuits is a part of an egg: three decimals, whatever the unit.
      if (!(item.quantity > 0) || item.quantity > 100000 || !fitsUnit(item.quantity, 'kg')) refuse('invalid-quantity', tr('Indiquez la quantité de « {name} »', { name: ingredient.name }));
    }
    const recipes = await readRecipes(tx.all);
    recipes.set(product.id, { made, mode, items });
    const leadsBack = (id, seen) => id === product.id || (!seen.has(id) && (recipes.get(id)?.items ?? []).some((item) => leadsBack(item.id, new Set([...seen, id]))));
    if (items.some((item) => leadsBack(item.id, new Set()))) refuse('loop', tr('« {name} » ne peut pas être son propre ingrédient', { name: product.name }));
    const before = await tx.get('SELECT mode FROM recipes WHERE product_id = ?', [product.id]);
    await tx.run('INSERT INTO recipes (product_id, made, mode) VALUES (?, ?, ?) ON CONFLICT(product_id) DO UPDATE SET made = excluded.made, mode = excluded.mode, updated_at = CURRENT_TIMESTAMP', [product.id, made, mode]);
    await tx.run('DELETE FROM recipe_items WHERE product_id = ?', [product.id]);
    for (const [position, item] of items.entries()) await tx.run('INSERT INTO recipe_items (product_id, ingredient_id, quantity, position) VALUES (?, ?, ?, ?)', [product.id, item.id, item.quantity, position]);
    if (mode === 'batch' && before?.mode !== 'batch') await tx.run('UPDATE products SET manage_stock = 1 WHERE id = ?', [product.id]);
    await syncRecipes(tx);
    return { productId: product.id };
  });
}

const removeRecipe = (db, sentId) => db.runTransaction(async ({ run }) => {
  await run('DELETE FROM recipe_items WHERE product_id = ?', [idOf(sentId)]);
  await run('DELETE FROM recipes WHERE product_id = ?', [idOf(sentId)]);
  return {};
});

/** What is used and never sold as it is: flour, a dough. { id?, name, unit, costCents, threshold, stock (new only) } */
async function saveIngredient(db, author, sent) {
  const name = text(sent?.name, 120) || refuse('no-name', tr('Donnez un nom à l\'ingrédient'));
  const unit = text(sent.unit, 20) || 'pièce';
  const costCents = Number(sent.costCents ?? 0);
  if (!Number.isInteger(costCents) || costCents < 0 || costCents > 100000000) refuse('invalid-amount', tr('Prix d\'achat invalide'));
  const threshold = Number(sent.threshold ?? 0);
  const stock = Number(sent.stock ?? 0);
  for (const quantity of [threshold, stock]) if (!(quantity >= 0) || quantity > 100000 || !fitsUnit(quantity, unit)) refuse('invalid-quantity', tr('Quantité invalide'));
  return db.runTransaction(async (tx) => {
    const twin = await tx.get('SELECT id FROM products WHERE name = ? COLLATE NOCASE AND id <> ?', [name, idOf(sent.id) ?? 0]);
    if (twin) refuse('duplicate', tr('« {name} » existe déjà', { name }));
    let id = idOf(sent.id);
    if (id) {
      const row = await tx.get('SELECT unit FROM products WHERE id = ? AND is_ingredient = 1', [id]) ?? refuse('unknown-product', tr('Ingrédient introuvable'));
      const used = row.unit !== unit && await tx.get('SELECT 1 AS n FROM recipe_items WHERE ingredient_id = ?', [id]);
      if (used) refuse('unit-used', tr('L\'unité ne change plus : des recettes l\'utilisent'));
      await tx.run('UPDATE products SET name = ?, unit = ?, cost_price = ?, min_stock = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [name, unit, costCents / 100, threshold, id]);
    } else {
      id = (await tx.run('INSERT INTO products (name, price, cost_price, family, category, stock, min_stock, unit, manage_stock, is_ingredient) VALUES (?, 0, ?, ?, ?, 0, ?, ?, 1, 1)', [name, costCents / 100, FAMILY, FAMILY, threshold, unit])).lastID;
      if (stock > 0) await moveStock(tx, { productId: id, delta: stock, type: 'initial', reason: 'Stock de départ', reference: 'PRODUCTION', userName: author.name });
    }
    await syncRecipes(tx);
    return { id };
  });
}

/** Makes `quantity` of a product in advance. `force`: with what there is, when something is missing. */
async function produce(db, author, sent, { batches = false } = {}) {
  const batch = batches ? readBatch(sent) : null;
  return db.runTransaction(async (tx) => {
    const product = await tx.get('SELECT id, name, unit FROM products WHERE id = ?', [idOf(sent?.productId)]) ?? refuse('unknown-product', tr('Choisissez un produit'));
    const recipes = await readRecipes(tx.all);
    if (recipes.get(product.id)?.mode !== 'batch') refuse('no-recipe', tr('« {name} » n\'a pas de recette préparée à l\'avance', { name: product.name }));
    const quantity = Number(sent.quantity);
    if (!(quantity > 0) || quantity > 100000 || !fitsUnit(quantity, product.unit)) refuse('invalid-quantity', tr('Quantité invalide'));
    const needs = [...needsOf(recipes, product.id, quantity)];
    const short = [];
    for (const [id, need] of needs) {
      const row = await tx.get('SELECT name, unit, stock, manage_stock FROM products WHERE id = ?', [id]);
      if (isManaged(row.manage_stock) && (Number(row.stock) || 0) < roundQuantity(need)) short.push(`${row.name} : il faut ${quantityText(roundQuantity(need), row.unit)}, il reste ${quantityText(Math.max(0, Number(row.stock) || 0), row.unit)}`);
    }
    if (short.length > 0 && sent.force !== true) refuse('short', tr('Il manque des ingrédients'), { short });
    const costCents = Math.round(unitCost(recipes, await costsOf(tx.all), product.id) * quantity);
    const { lastID: id } = await tx.run('INSERT INTO productions (product_id, product_name, quantity, cost, user_name) VALUES (?, ?, ?, ?, ?)', [product.id, product.name, quantity, costCents / 100, author.name]);
    const reference = `PROD-${id}`;
    const used = [];
    for (const [productId, need] of needs) {
      const taken = await takeIngredient(tx, { productId, quantity: need, reason: `Production : ${product.name}`, reference, userName: author.name, floor: true });
      if (taken > 0) used.push({ productId, quantity: taken });
    }
    const batchId = batch ? await addToBatch(tx, { productId: product.id, ...batch, quantity, userName: author.name }) : null;
    // A stock below zero is what was sold before it was written down: the units made pay for it first.
    await moveStock(tx, { productId: product.id, delta: quantity, type: 'in', reason: 'Production', reference, userName: author.name });
    await settleBatches(tx, product.id);
    await tx.run('UPDATE productions SET used = ?, batch_id = ? WHERE id = ?', [JSON.stringify(used), batchId, id]);
    return { id, costCents };
  });
}

/** A production entered by mistake: the units leave, the ingredients come back. */
async function cancelProduction(db, author, sentId) {
  return db.runTransaction(async (tx) => {
    const made = await tx.get('SELECT * FROM productions WHERE id = ?', [idOf(sentId)]) ?? refuse('not-found', tr('Production introuvable'));
    if (made.status === 'cancelled') refuse('cancelled', tr('Cette production est déjà annulée'));
    const product = await tx.get('SELECT stock, unit FROM products WHERE id = ?', [made.product_id]) ?? refuse('unknown-product', tr('Ce produit n\'existe plus'));
    if ((product.stock || 0) < made.quantity) refuse('already-sold', tr('Une partie est déjà partie : il en reste {v} sur {quantity}', { v: quantityText(Math.max(0, product.stock || 0), product.unit), quantity: quantityText(made.quantity, product.unit) }));
    const move = { reason: `Production annulée : ${made.product_name}`, reference: `PROD-${made.id}`, type: 'correction', userName: author.name };
    if (made.batch_id) await takeBack(tx, made.batch_id, made.quantity);
    await moveStock(tx, { ...move, productId: made.product_id, delta: -made.quantity });
    for (const { productId, quantity } of JSON.parse(made.used)) if (await tx.get('SELECT 1 AS n FROM products WHERE id = ?', [productId])) await moveStock(tx, { ...move, productId, delta: quantity });
    await tx.run("UPDATE productions SET status = 'cancelled' WHERE id = ?", [made.id]);
    return { id: made.id };
  });
}

/** Thrown away: unsold bread, a spoiled ingredient. */
async function recordLoss(db, author, sent) {
  return db.runTransaction(async (tx) => {
    const product = await tx.get('SELECT id, name, stock, unit, manage_stock FROM products WHERE id = ?', [idOf(sent?.productId)]) ?? refuse('unknown-product', tr('Choisissez un produit'));
    if (!isManaged(product.manage_stock)) refuse('not-managed', tr('Le stock de « {name} » n\'est pas suivi', { name: product.name }));
    const quantity = Number(sent.quantity);
    if (!(quantity > 0) || !fitsUnit(quantity, product.unit)) refuse('invalid-quantity', tr('Quantité invalide'));
    if (quantity > (product.stock || 0)) refuse('too-many', tr('Il n\'y a que {v} de « {name} » en stock', { v: quantityText(Math.max(0, product.stock || 0), product.unit), name: product.name }));
    await moveStock(tx, { productId: product.id, delta: -quantity, type: 'waste', reason: text(sent.reason, 100) || 'Perte', reference: 'PRODUCTION', userName: author.name });
    return {};
  });
}

/** The recipes a product is an ingredient of. */
const recipesUsing = (all, ids) => all(`SELECT DISTINCT p.name FROM recipe_items i JOIN products p ON p.id = i.product_id WHERE i.ingredient_id IN (${ids.map(() => '?').join(',') || 'NULL'})`, ids);

module.exports = { RECIPE_SCHEMA, SOLD_SQL, syncRecipes, takeSold, listProduction, saveRecipe, removeRecipe, saveIngredient, produce, cancelProduction, recordLoss, recipesUsing };
