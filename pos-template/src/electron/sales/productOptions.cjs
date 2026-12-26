/**
 * Supplements and set menus: the choices a product is sold with.
 *
 * One model covers both:
 *   - `option_groups`: a question asked at the till (« Suppléments », « Taille », « Boisson
 *     au choix »), with how many answers it takes (min_select / max_select);
 *   - `option_items`: its answers. An answer may add to the price, and may BE a product
 *     (`product_id`): that product's stock goes down and it goes to its own kitchen;
 *   - `product_option_groups`: the products that ask it.
 * A set menu is a product with a fixed price whose groups (kind 'menu', one per step) hold
 * products. Its own stock is not managed: what is sold are the products chosen.
 *
 * A ticket line is identified by its product AND its choices: « 12 » is product 12 alone,
 * « 12~3.7 » the same product with answers 3 and 7. Prices always come from SQLite.
 * Answers taken away by the owner are switched off, never deleted: a table's open order
 * that holds one can still be paid.
 */

const { tr } = require('../i18n/index.cjs');
const { roundQuantity } = require('../stock/units.cjs');
const { centsFromDb } = require('../money.cjs');

const MAX_CHOICES = 30;
const MAX_GROUPS_OPTIONS = 60;

/** A refusal the renderer shows as is; pricing.cjs's SaleRefusal has the same shape. */
class OptionRefusal extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

/** « 12~3.7 » (or 12) -> { productId: 12, optionIds: [3, 7] }; null when malformed. */
function parseLineId(raw) {
  const match = /^(\d{1,12})(?:~(\d{1,12}(?:\.\d{1,12})*))?$/.exec(String(raw ?? ''));
  if (!match || Number(match[1]) <= 0) return null;
  const optionIds = match[2] ? [...new Set(match[2].split('.').map(Number))].sort((a, b) => a - b) : [];
  return optionIds.length > MAX_CHOICES ? null : { productId: Number(match[1]), optionIds };
}

/** The line's id; a plain product keeps its number. */
const lineId = (productId, optionIds = []) => (optionIds.length > 0 ? `${productId}~${[...optionIds].sort((a, b) => a - b).join('.')}` : Number(productId));

const managed = (value) => !(value === 0 || value === false || value === '0');

/** productId -> its groups, in order, with their answers (switched-off ones marked `hidden`). */
async function loadGroups(db, productIds) {
  const only = productIds ? `WHERE l.product_id IN (${productIds.map(() => '?').join(',') || 'NULL'})` : '';
  const [links, items] = await Promise.all([
    db.getData(
      `SELECT l.product_id, g.id, g.name, g.kind, g.min_select, g.max_select
       FROM product_option_groups l JOIN option_groups g ON g.id = l.group_id ${only}
       ORDER BY l.product_id, g.kind DESC, g.position, g.id`, productIds || []),
    db.getData(
      `SELECT i.id, i.group_id, COALESCE(p.name, i.name) AS name, i.price, i.product_id, i.active,
              p.stock, p.manage_stock, p.requires_kitchen
       FROM option_items i LEFT JOIN products p ON p.id = i.product_id
       WHERE i.product_id IS NULL OR p.id IS NOT NULL ORDER BY i.position, i.id`),
  ]);
  const byGroup = new Map();
  for (const item of items || []) {
    if (!byGroup.has(item.group_id)) byGroup.set(item.group_id, []);
    byGroup.get(item.group_id).push({
      id: item.id,
      name: item.name,
      priceCents: centsFromDb(item.price),
      productId: item.product_id || null,
      hidden: Number(item.active) === 0,
      ...(Number(item.requires_kitchen) === 1 ? { cooked: true } : {}),
      soldOut: Boolean(item.product_id) && managed(item.manage_stock) && (Number(item.stock) || 0) <= 0,
    });
  }
  const groups = new Map();
  for (const link of links || []) {
    const options = byGroup.get(link.id) || [];
    if (options.length === 0) continue;
    if (!groups.has(link.product_id)) groups.set(link.product_id, []);
    groups.get(link.product_id).push({
      id: link.id, name: link.name, kind: link.kind, min: Number(link.min_select) || 0, max: Number(link.max_select) || 1, options,
    });
  }
  return groups;
}

/** The answers behind `optionIds`, checked against what the product asks. */
function chooseOptions(productName, groups, optionIds) {
  const wanted = new Set(optionIds);
  const chosen = [];
  for (const group of groups || []) {
    const picked = group.options.filter((option) => wanted.has(option.id));
    if (picked.length < group.min) throw new OptionRefusal('options-missing', tr('« {productName} » : choisissez « {name} »', { productName, name: group.name }));
    if (picked.length > group.max) throw new OptionRefusal('options-invalid', tr('« {productName} » : {max} choix au plus pour « {name} »', { productName, max: group.max, name: group.name }));
    for (const option of picked) {
      wanted.delete(option.id);
      chosen.push({ id: option.id, group: group.name, name: option.name, priceCents: option.priceCents, productId: option.productId });
    }
  }
  if (wanted.size > 0) throw new OptionRefusal('options-invalid', tr('« {productName} » : un choix n\'est plus proposé, refaites la ligne', { productName }));
  return chosen;
}

/** « Chapati poulet, Citronnade »: what the ticket, the kitchen and the receipt show. */
const detailOf = (chosen) => chosen.map((option) => option.name).join(', ');

/** productId -> units leaving the shelf for these lines, chosen products included. */
function unitsOf(lines) {
  const units = new Map();
  const add = (id, quantity) => units.set(Number(id), roundQuantity((units.get(Number(id)) || 0) + quantity));
  for (const line of lines) {
    add(line.productId, line.quantity);
    for (const option of line.options || []) if (option.productId) add(option.productId, line.quantity);
  }
  return units;
}

/** The choices stored with a sold line. */
function readOptions(json) {
  try {
    const parsed = JSON.parse(json || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

// ── What the owner sets up (page « Menus et suppléments ») ─────────────────

const text = (value, max, what) => {
  const clean = String(value ?? '').trim().slice(0, max);
  if (!clean) throw new OptionRefusal('invalid', tr('{what} est obligatoire', { what }));
  return clean;
};
const cents = (value, what) => {
  const number = Number(value ?? 0);
  if (!Number.isInteger(number) || number < 0 || number > 99999999) throw new OptionRefusal('invalid', tr('{what} : prix invalide', { what }));
  return number;
};

async function listSetup(db) {
  const [products, families, groups, links] = await Promise.all([
    db.getData('SELECT id, name, price, COALESCE(family, category, \'\') AS family, on_sale FROM products WHERE COALESCE(is_ingredient, 0) = 0 AND NOT (COALESCE(is_service, 0) = 1 AND COALESCE(on_sale, 1) = 0) AND NOT (parent_id IS NOT NULL AND COALESCE(on_sale, 1) = 0) AND id NOT IN (SELECT parent_id FROM products WHERE parent_id IS NOT NULL AND COALESCE(on_sale, 1) <> 0) ORDER BY name COLLATE NOCASE'),
    db.getData('SELECT name FROM categories ORDER BY id'),
    db.getData('SELECT id, name, kind, min_select, max_select FROM option_groups ORDER BY position, id'),
    db.getData('SELECT product_id, group_id FROM product_option_groups'),
  ]);
  const items = await db.getData(
    `SELECT i.id, i.group_id, COALESCE(p.name, i.name) AS name, i.price, i.product_id FROM option_items i LEFT JOIN products p ON p.id = i.product_id
     WHERE i.active = 1 AND (i.product_id IS NULL OR p.id IS NOT NULL) ORDER BY i.position, i.id`);
  const full = (groups || []).map((group) => ({
    id: group.id,
    kind: group.kind,
    name: group.name,
    min: Number(group.min_select) || 0,
    max: Number(group.max_select) || 1,
    options: (items || []).filter((item) => item.group_id === group.id)
      .map((item) => ({ id: item.id, name: item.name, priceCents: centsFromDb(item.price), productId: item.product_id || null })),
    productIds: (links || []).filter((link) => link.group_id === group.id).map((link) => link.product_id),
  }));
  const steps = full.filter((group) => group.kind === 'menu');
  const isMenu = new Set(steps.flatMap((step) => step.productIds));
  const view = (product) => ({ id: product.id, name: product.name, family: product.family, priceCents: centsFromDb(product.price) });
  const used = [...new Set((products || []).map((product) => product.family).filter(Boolean))];
  const named = (families || []).map((family) => family.name);
  return {
    groups: full.filter((group) => group.kind !== 'menu').map(({ kind, ...group }) => group),
    menus: (products || []).filter((product) => isMenu.has(product.id)).map((product) => ({
      ...view(product),
      onSale: managed(product.on_sale),
      steps: steps.filter((step) => step.productIds.includes(product.id)).map(({ id, name, options }) => ({ id, name, options })),
    })),
    products: (products || []).filter((product) => !isMenu.has(product.id)).map(view),
    families: [...named, ...used.filter((name) => !named.includes(name))],
  };
}

/** Writes a group and its answers, keeping the ids of those that stay; returns the group's id. */
async function writeGroup({ run, all }, group, options) {
  let id = Number(group.id) || 0;
  if (id) {
    const changed = await run('UPDATE option_groups SET name = ?, min_select = ?, max_select = ?, position = ? WHERE id = ? AND kind = ?',
      [group.name, group.min, group.max, group.position || 0, id, group.kind]);
    if (!changed.changes) throw new OptionRefusal('invalid', tr('Ce groupe de choix a été supprimé'));
  } else {
    id = (await run('INSERT INTO option_groups (name, kind, min_select, max_select, position) VALUES (?, ?, ?, ?, ?)',
      [group.name, group.kind, group.min, group.max, group.position || 0])).lastID;
  }
  const known = new Set((await all('SELECT id FROM option_items WHERE group_id = ?', [id])).map((row) => row.id));
  await run('UPDATE option_items SET active = 0 WHERE group_id = ?', [id]);
  for (const [position, option] of options.entries()) {
    const values = [option.name, option.priceCents / 100, option.productId, position];
    if (known.has(Number(option.id))) {
      await run('UPDATE option_items SET name = ?, price = ?, product_id = ?, position = ?, active = 1 WHERE id = ?', [...values, Number(option.id)]);
    } else {
      await run('INSERT INTO option_items (name, price, product_id, position, active, group_id) VALUES (?, ?, ?, ?, 1, ?)', [...values, id]);
    }
  }
  return id;
}

const deleteGroup = async (run, id) => {
  await run('DELETE FROM product_option_groups WHERE group_id = ?', [id]);
  await run('DELETE FROM option_items WHERE group_id = ?', [id]);
  await run('DELETE FROM option_groups WHERE id = ?', [id]);
};

/** A group of supplements: { id?, name, min, max, options: [{ id?, name, priceCents }], productIds }. */
async function saveGroup(databaseManager, asked) {
  const name = text(asked?.name, 60, tr('Le nom'));
  const options = (Array.isArray(asked?.options) ? asked.options : []).map((option) => ({
    id: option.id, name: text(option.name, 60, tr('Le nom de chaque choix')), priceCents: cents(option.priceCents, option.name), productId: null,
  }));
  if (options.length === 0 || options.length > MAX_GROUPS_OPTIONS) throw new OptionRefusal('invalid', tr('Ajoutez au moins un choix'));
  const min = Number(asked.min) === 1 ? 1 : 0;
  const max = Math.max(1, Math.min(options.length, Math.trunc(Number(asked.max)) || 1));
  const productIds = [...new Set((Array.isArray(asked.productIds) ? asked.productIds : []).map(Number))].filter((id) => Number.isInteger(id) && id > 0);
  return databaseManager.runTransaction(async (tx) => {
    const id = await writeGroup(tx, { id: asked.id, kind: 'extra', name, min, max }, options);
    await tx.run('DELETE FROM product_option_groups WHERE group_id = ?', [id]);
    for (const productId of productIds) {
      await tx.run('INSERT INTO product_option_groups (product_id, group_id) SELECT id, ? FROM products WHERE id = ?', [id, productId]);
    }
    return { id };
  });
}

async function removeGroup(databaseManager, rawId) {
  return databaseManager.runTransaction(async ({ run, get }) => {
    const group = await get("SELECT id FROM option_groups WHERE id = ? AND kind = 'extra'", [Number(rawId)]);
    if (!group) throw new OptionRefusal('invalid', tr('Ce groupe de choix a déjà été supprimé'));
    await deleteGroup(run, group.id);
    return { id: group.id };
  });
}

/**
 * A set menu: { productId?, name, priceCents, family, steps: [{ id?, name, options: [{ id?, productId, priceCents }] }] }.
 * Its cost is what its steps cost on average, so margins stay meaningful.
 */
async function saveMenu(databaseManager, asked, vatRateId) {
  const name = text(asked?.name, 80, tr('Le nom du menu'));
  const family = text(asked?.family, 60, tr('La famille'));
  const priceCents = cents(asked?.priceCents, name);
  if (priceCents === 0) throw new OptionRefusal('invalid', tr('Donnez un prix au menu'));
  const steps = (Array.isArray(asked?.steps) ? asked.steps : []).map((step) => ({
    id: step.id,
    name: text(step.name, 60, tr('Le nom de chaque étape')),
    options: (Array.isArray(step.options) ? step.options : []).map((option) => ({ id: option.id, productId: Number(option.productId), priceCents: cents(option.priceCents, step.name) })),
  }));
  if (steps.length === 0 || steps.length > 12) throw new OptionRefusal('invalid', tr('Ajoutez au moins une étape au menu'));
  const empty = steps.find((step) => step.options.length === 0);
  if (empty) throw new OptionRefusal('invalid', tr('Choisissez au moins un produit pour « {name} »', { name: empty.name }));

  return databaseManager.runTransaction(async (tx) => {
    const { run, get, all } = tx;
    let cost = 0;
    for (const step of steps) {
      let sum = 0;
      for (const option of step.options) {
        const product = await get('SELECT id, name, cost_price FROM products WHERE id = ?', [option.productId]);
        if (!product) throw new OptionRefusal('invalid', tr('« {name} » : un produit n\'existe plus', { name: step.name }));
        const menu = await get("SELECT 1 AS yes FROM product_option_groups l JOIN option_groups g ON g.id = l.group_id WHERE l.product_id = ? AND g.kind = 'menu'", [product.id]);
        if (menu) throw new OptionRefusal('invalid', tr('« {name} » est déjà un menu', { name: product.name }));
        option.name = product.name;
        sum += Number(product.cost_price) || 0;
      }
      cost += sum / step.options.length;
    }
    cost = Math.round(cost * 100) / 100;
    let productId = Number(asked.productId) || 0;
    const before = productId
      ? (await all("SELECT g.id FROM product_option_groups l JOIN option_groups g ON g.id = l.group_id WHERE l.product_id = ? AND g.kind = 'menu'", [productId])).map((row) => row.id)
      : [];
    if (productId) {
      if (before.length === 0) throw new OptionRefusal('invalid', tr('Ce menu a été supprimé'));
      await run('UPDATE products SET name = ?, price = ?, cost_price = ?, family = ?, category = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
        [name, priceCents / 100, cost, family, family, productId]);
    } else {
      productId = (await run(
        `INSERT INTO products (name, price, cost_price, category, family, stock, min_stock, unit, supplier, description, vat_rate_id, price_type, requires_kitchen, manage_stock)
         VALUES (?, ?, ?, ?, ?, 0, 0, 'pièce', '', '', ?, 'ttc', 0, 0)`,
        [name, priceCents / 100, cost, family, family, vatRateId])).lastID;
    }
    const kept = [];
    for (const [position, step] of steps.entries()) {
      const id = before.includes(Number(step.id)) ? Number(step.id) : 0;
      kept.push(await writeGroup(tx, { id, kind: 'menu', name: step.name, min: 1, max: 1, position }, step.options));
    }
    for (const id of before.filter((candidate) => !kept.includes(candidate))) await deleteGroup(run, id);
    for (const id of kept) await run('INSERT OR IGNORE INTO product_option_groups (product_id, group_id) VALUES (?, ?)', [productId, id]);
    return { productId };
  });
}

/** A menu off sale leaves the till; its past sales stay as they are. */
async function setMenuOnSale(db, rawId, onSale) {
  await db.runQuery(
    `UPDATE products SET on_sale = ? WHERE id = ? AND id IN (SELECT l.product_id FROM product_option_groups l JOIN option_groups g ON g.id = l.group_id WHERE g.kind = 'menu')`,
    [onSale ? 1 : 0, Number(rawId)]);
  return { productId: Number(rawId) };
}

module.exports = { OptionRefusal, parseLineId, lineId, managed, loadGroups, chooseOptions, detailOf, unitsOf, readOptions, listSetup, saveGroup, removeGroup, saveMenu, setMenuOnSale };
