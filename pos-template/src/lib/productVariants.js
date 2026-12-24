/**
 * Sizes and colours on screen. Each is a product whose parent names its item
 * (electron/stock/variants.cjs): a list shows the item once, a label or a scan is for one size.
 */

const offSale = (row) => Number(row.on_sale ?? 1) === 0;

/** An ingredient is in the stock, but nobody buys it (electron/production/recipes.cjs). */
export const soldRows = (rows) => rows.filter((row) => Number(row.is_ingredient ?? 0) === 0);

/** What has a shelf: a service is sold, and managed on its own page (electron/sales/services.cjs). */
export const goodsRows = (rows) => rows.filter((row) => Number(row.is_service ?? 0) === 0);

/** Rows of the products table -> one per item, with its sizes in `variants` and their stock added up. */
export function groupRows(rows) {
  const sizes = new Map();
  for (const row of rows) {
    if (!row.parent_id || offSale(row)) continue;
    if (!sizes.has(row.parent_id)) sizes.set(row.parent_id, []);
    sizes.get(row.parent_id).push(row);
  }
  return rows.filter((row) => !row.parent_id).map((row) => {
    const variants = sizes.get(row.id)?.sort((a, b) => (a.variant_position || 0) - (b.variant_position || 0));
    return variants ? { ...row, variants, manage_stock: 1, stock: variants.reduce((sum, variant) => sum + (variant.stock || 0), 0) } : row;
  });
}

/** Rows of the products table -> what can be sold, counted or labelled: the sizes, not their item. */
export function shelfRows(rows) {
  const items = new Set(rows.filter((row) => row.parent_id && !offSale(row)).map((row) => row.parent_id));
  return rows.filter((row) => !items.has(row.id) && !(row.parent_id && offSale(row)));
}

/**
 * The till's catalogue: `all` finds any line of a ticket, `shown` is what the cashier sees,
 * an item once with the stock of its sizes.
 */
export function groupCatalogue(products) {
  const sizes = new Map();
  for (const product of products) {
    if (!product.parentId) continue;
    if (!sizes.has(product.parentId)) sizes.set(product.parentId, []);
    sizes.get(product.parentId).push(product);
  }
  const names = new Map(products.map((product) => [product.id, product.name]));
  const all = products.map((product) => {
    if (product.parentId) return { ...product, itemName: names.get(product.parentId) };
    const variants = sizes.get(product.id);
    if (!variants) return product;
    const stock = variants.reduce((sum, variant) => sum + Math.max(0, variant.stock), 0);
    return { ...product, variants, stock, manageStock: true };
  });
  return { all, shown: all.filter((product) => !product.parentId) };
}

/** A size has its item's photo. */
export function withItemPhotos(images, products) {
  if (!images) return images;
  const missing = products.filter((product) => product.parentId && !images[product.id] && images[product.parentId]);
  return missing.length > 0 ? { ...images, ...Object.fromEntries(missing.map((product) => [product.id, images[product.parentId]])) } : images;
}

/** The sizes by colour, in the order the owner gave; one unnamed group without colours. */
export function byColor(variants) {
  const groups = new Map();
  for (const variant of variants) {
    const color = variant.color || '';
    if (!groups.has(color)) groups.set(color, []);
    groups.get(color).push(variant);
  }
  return [...groups.entries()].map(([color, items]) => ({ color, items }));
}

export const same = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();

/** An EAN-13 of the « in-store » range (it starts with 2), which no bought product carries. */
export function newBarcode(random = Math.random) {
  const digits = `2${Array.from({ length: 11 }, () => Math.floor(random() * 10)).join('')}`;
  const sum = [...digits].reduce((total, digit, i) => total + Number(digit) * (i % 2 === 0 ? 1 : 3), 0);
  return digits + ((10 - (sum % 10)) % 10);
}

/** Every size in every colour: the lines already there keep their figures, the new ones start empty. */
export function crossRows(rows, sizes, colors, price) {
  return (colors.length > 0 ? colors : ['']).flatMap((color) => (sizes.length > 0 ? sizes : ['']).map((size) => (
    rows.find((row) => same(row.size, size) && same(row.color, color)) ?? { size, color, price, stock: '0', barcode: '' }
  ))).filter((row) => row.size || row.color);
}
