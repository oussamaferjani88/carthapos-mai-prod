/**
 * Which cards a client's dashboard shows: those of the modules their till has.
 *
 * A master holds every section a shop of its type may need; a module's cards mean nothing to
 * a shop that did not choose it (no supplier purchases without the suppliers module). A card
 * needs the module whose data its SQL reads, so nothing has to be declared twice and a card
 * added by hand in Metabase follows the same rule. Provisioning calls `dashcardsForModules`
 * on each copy. Pure functions, no database or Metabase access.
 */
const { layoutSection } = require('./grid');

const MODULE_DATA = [
  ['suppliers', /\bfact_purchases\b|\bfact_purchase_items\b|\bfact_supplier_payments\b|\bsupplier\b/],
  ['variants', /\b(?:size|color)\b/],
  ['takeaway', /"orderType"/],
  ['promotions', /\bfact_sale_promotions\b/],
  ['serial-batch', /\bfact_batches\b/],
  ['production', /\bfact_productions\b/],
  ['kitchen', /\bfact_kitchen_\w+/],
  ['tables', /"tableNumber"/],
  ['loyalty', /"loyaltyPoints"/],
  ['customer-management', /\bdim_customers\b|"dimCustomerId"/],
  ['appointments', /\bfact_appointments\b/],
];

/** The modules a card's SQL needs. */
const modulesOfSql = (sql) => MODULE_DATA.filter(([, data]) => data.test(sql || '')).map(([id]) => id);

const nativeSql = (card) => {
  const query = card && card.dataset_query;
  return (query && query.type === 'native' && query.native && query.native.query) || '';
};
const isHeading = (dc) => dc.visualization_settings?.virtual_card?.display === 'heading';

/**
 * The dashcards to keep for these modules, laid out again without holes; a section whose
 * cards are all gone loses its heading. Returns { dashcards, dropped }; with nothing to drop,
 * the dashcards are returned untouched.
 */
function dashcardsForModules(dashcards, modules) {
  const has = new Set(modules);
  const wanted = (dc) => !dc.card || modulesOfSql(nativeSql(dc.card)).every((id) => has.has(id));
  const dropped = dashcards.filter((dc) => !wanted(dc));
  if (dropped.length === 0) return { dashcards, dropped };

  const kept = [];
  const tabs = new Map();
  for (const dc of [...dashcards].sort((a, b) => a.row - b.row || a.col - b.col)) {
    const key = dc.dashboard_tab_id ?? null;
    if (!tabs.has(key)) tabs.set(key, [{ heading: null, cards: [] }]);
    const sections = tabs.get(key);
    if (isHeading(dc)) sections.push({ heading: dc, cards: [] });
    else sections[sections.length - 1].cards.push(dc);
  }
  for (const sections of tabs.values()) {
    let row = 0;
    for (const { heading, cards } of sections) {
      const stay = cards.filter(wanted);
      if (stay.length === 0 && cards.length > 0) continue;
      if (heading) {
        kept.push({ ...heading, row });
        row += heading.size_y;
      }
      const { placed, height } = layoutSection(stay, (dc) => ({ width: dc.size_x, height: dc.size_y }));
      for (const spot of placed) kept.push({ ...spot.item, row: row + spot.row, col: spot.col });
      row += height;
    }
  }
  return { dashcards: kept, dropped };
}

module.exports = { MODULE_DATA, modulesOfSql, dashcardsForModules };
