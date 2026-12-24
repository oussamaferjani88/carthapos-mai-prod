/**
 * What goes to the kitchen, family by family (licence module `kitchen`).
 *
 * A dish nobody marked « cuisine » is sold and never cooked, and nothing on screen says so.
 * So each family is asked about once: its products go to the kitchen or they do not. The
 * answer is the `kitchenFamilies` setting ({ « Pizzas »: { cooked: true, department: 'Four' } });
 * a family without an answer follows its own products (one cooked dish is an answer).
 * The products keep the last word: the product form can make one an exception.
 *
 * Set menus are left out: their dishes are cooked, the menu itself is not.
 */

const KEY = 'kitchenFamilies';
const FAMILY = "COALESCE(NULLIF(family, ''), category, '')";
const NOT_MENU = `id NOT IN (SELECT l.product_id FROM product_option_groups l JOIN option_groups g ON g.id = l.group_id WHERE g.kind = 'menu')`;
const isYes = (value) => value === 1 || value === true;

/** `getRow(sql, params)`: the manager's, or a transaction's `get`. */
async function readRules(getRow) {
  const row = await getRow('SELECT value FROM settings WHERE key = ?', [KEY]);
  try {
    return new Map(Object.entries(JSON.parse(row?.value || '{}') || {}));
  } catch {
    return new Map();
  }
}
const writeRules = (run, rules) => run('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [KEY, JSON.stringify(Object.fromEntries(rules))]);

/** Every family with products: how many, how many are cooked, where, and `cooked` (null: nobody said). */
async function listFamilies({ get, all }) {
  const rules = await readRules(get);
  const rows = await all(`SELECT ${FAMILY} AS family, requires_kitchen, preparation_department FROM products WHERE parent_id IS NULL AND COALESCE(is_ingredient, 0) = 0 AND COALESCE(is_service, 0) = 0 AND COALESCE(on_sale, 1) <> 0 AND ${NOT_MENU}`, []);
  const families = new Map();
  for (const row of rows || []) {
    const entry = families.get(row.family) ?? { name: row.family, products: 0, inKitchen: 0, department: '' };
    entry.products += 1;
    if (isYes(row.requires_kitchen)) {
      entry.inKitchen += 1;
      entry.department = entry.department || row.preparation_department || '';
    }
    families.set(row.family, entry);
  }
  return [...families.values()].map((entry) => {
    const rule = rules.get(entry.name);
    return { ...entry, department: rule?.cooked ? rule.department || entry.department : entry.department, cooked: rule ? rule.cooked === true : entry.inKitchen > 0 ? true : null };
  }).sort((a, b) => a.name.localeCompare(b.name));
}

/** The owner's answers [{ name, cooked, department }], applied to every product of those families. */
async function saveFamilies(databaseManager, answers) {
  await databaseManager.runTransaction(async ({ run, get }) => {
    const rules = await readRules(get);
    for (const answer of Array.isArray(answers) ? answers.slice(0, 500) : []) {
      if (typeof answer?.name !== 'string' || typeof answer.cooked !== 'boolean') continue;
      // No department given: each product keeps its own.
      const chosen = answer.cooked && typeof answer.department === 'string';
      const department = chosen ? answer.department.trim().slice(0, 60) : answer.cooked ? rules.get(answer.name)?.department || '' : '';
      rules.set(answer.name, { cooked: answer.cooked, ...(department ? { department } : {}) });
      await run(
        `UPDATE products SET requires_kitchen = ?, preparation_department = CASE WHEN ? THEN ? ELSE preparation_department END, updated_at = CURRENT_TIMESTAMP
         WHERE ${FAMILY} = ? AND ${NOT_MENU}`, [answer.cooked ? 1 : 0, chosen || !answer.cooked ? 1 : 0, department || null, answer.name]);
    }
    await writeRules(run, rules);
  });
  return listFamilies({ get: (...args) => databaseManager.getRow(...args), all: (...args) => databaseManager.getData(...args) });
}

/** A renamed family keeps its answer. */
async function renameFamily({ get, run }, from, to) {
  const rules = await readRules(get);
  if (!rules.has(from) || rules.has(to)) return;
  rules.set(to, rules.get(from));
  rules.delete(from);
  await writeRules(run, rules);
}

module.exports = { listFamilies, saveFamilies, renameFamily };
