/**
 * The master BI dashboards as code (backend/bi-masters, services/bi-masters-sync.js).
 * Runs without Metabase: the definitions, the grid layout and the tenant filter that
 * provisioning applies to every card. The live sync was checked against Metabase v0.52.4.
 */
const { describe, it, expect } = require('@jest/globals');
const fs = require('fs');
const path = require('path');

const BACKEND = path.join(__dirname, '..', '..', 'backend');
const { DASHBOARDS } = require(path.join(BACKEND, 'bi-masters', 'dashboards.js'));
const sync = require(path.join(BACKEND, 'services', 'bi-masters-sync.js'));
const { filterNativeSql } = require(path.join(BACKEND, 'utils', 'sql-tenant-filter.js'));
const { BUSINESS_COLLECTIONS } = require(path.join(BACKEND, 'services', 'bi-provisioning.js'));
const { SECTORS } = require(path.join(BACKEND, 'utils', 'moduleCatalog.js'));
const { TEMPLATES } = require(path.join(BACKEND, 'utils', 'biTemplateCatalog.js'));

// Warehouse tables from the schema: a table with a tenantId column is a tenant table.
const schema = fs.readFileSync(path.join(BACKEND, 'prisma-warehouse', 'schema.prisma'), 'utf8');
const tables = {};
for (const m of schema.matchAll(/model \w+ \{([\s\S]*?)\n\}/g)) {
  const name = (m[1].match(/@@map\("(\w+)"\)/) || [])[1];
  const columns = m[1].split('\n').map((l) => l.trim().split(/\s+/)[0]).filter((c) => /^[a-z]\w*$/.test(c));
  if (name) tables[name] = new Set(columns);
}
const ctx = {
  tenantTables: new Set(Object.keys(tables).filter((t) => tables[t].has('tenantId'))),
  sharedTables: new Set(['dim_time']),
};

const allCards = [];
for (const [type, d] of Object.entries(DASHBOARDS)) for (const s of d.sections) for (const c of s.cards) allCards.push({ type, c });

describe('master dashboards', () => {
  it('one per business type the platform sells, each with a catalogue entry and a Metabase collection', () => {
    expect(Object.keys(DASHBOARDS).sort()).toEqual(SECTORS.map((s) => s.id).sort());
    for (const type of Object.keys(DASHBOARDS)) {
      expect(BUSINESS_COLLECTIONS[type]).toBeTruthy();
      expect(TEMPLATES.find((t) => t.businessType === type)).toBeTruthy();
    }
  });

  it('every card passes the tenant filter provisioning applies (no unknown table, one SELECT)', () => {
    for (const { type, c } of allCards) {
      let out;
      expect(() => { out = filterNativeSql(c.sql, 'cmtenant123', ctx, { withVariable: true }); }).not.toThrow();
      expect(out).toContain('"tenantId" = \'cmtenant123\'');
      expect(`${type}/${c.key}: ${out}`).toContain('{{tenant}}');
    }
  });

  it('every quoted column a card reads exists in the warehouse', () => {
    const known = new Set(Object.values(tables).flatMap((cols) => [...cols]));
    for (const { c } of allCards) {
      // Aliases (AS "…") are output names, not columns; the rest must be warehouse columns.
      const aliases = new Set([...c.sql.matchAll(/AS "([^"]+)"/g)].map((m) => m[1]));
      for (const [, col] of c.sql.matchAll(/"([A-Za-z]\w*)"/g)) {
        if (!aliases.has(col)) expect(`${c.key}: ${col} ${known.has(col)}`).toBe(`${c.key}: ${col} true`);
      }
    }
  });

  it('a chart names its axes among the columns its query returns', () => {
    for (const { c } of allCards) {
      if (!c.dimensions) continue;
      const outputs = new Set([...c.sql.matchAll(/AS "([^"]+)"/g)].map((m) => m[1]));
      for (const col of [...c.dimensions, ...c.metrics]) expect(`${c.key}: ${col} ${outputs.has(col)}`).toBe(`${c.key}: ${col} true`);
    }
  });

  it('a card key means one query everywhere it is used', () => {
    const byKey = new Map();
    for (const { c } of allCards) {
      if (byKey.has(c.key)) expect(byKey.get(c.key)).toBe(c.sql);
      byKey.set(c.key, c.sql);
    }
  });
});

describe('layout on the 24-column grid', () => {
  for (const [type, spec] of Object.entries(DASHBOARDS)) {
    it(`${type}: inside the grid, no overlap, a heading before each section`, () => {
      const items = sync.layout(spec);
      const cells = new Set();
      for (const it of items) {
        expect(it.col + it.width).toBeLessThanOrEqual(24);
        for (let r = it.row; r < it.row + it.height; r++) {
          for (let k = it.col; k < it.col + it.width; k++) {
            const cell = `${r}:${k}`;
            expect(cells.has(cell)).toBe(false);
            cells.add(cell);
          }
        }
      }
      expect(items.filter((i) => i.heading).map((i) => i.heading)).toEqual(spec.sections.map((s) => s.title));
    });
  }
});

describe('sync bookkeeping', () => {
  it('a change to a definition changes its version; the same definition keeps it', () => {
    const spec = DASHBOARDS.restaurant;
    expect(sync.specHash(spec)).toBe(sync.specHash(JSON.parse(JSON.stringify(spec))));
    const changed = JSON.parse(JSON.stringify(spec));
    changed.sections[0].cards[0].name = 'Autre titre';
    expect(sync.specHash(changed)).not.toBe(sync.specHash(spec));
  });

  it('a card the tenant filter refuses stops the sync before anything is written', () => {
    const bad = { sections: [{ title: 'x', cards: [{ key: 'leak', sql: 'SELECT * FROM bi_requests' }] }] };
    expect(() => sync.assertCardsFilterable(bad, ctx)).toThrow(/leak/);
  });

  it('charts get their axes; money columns two decimals', () => {
    const { SALES } = require(path.join(BACKEND, 'bi-masters', 'cards.js'));
    expect(sync.visualizationSettings(SALES.revenueByDay)).toMatchObject({
      'graph.dimensions': ['Jour'], 'graph.metrics': ['Chiffre d’affaires'],
      column_settings: { '["name","Chiffre d’affaires"]': { decimals: 2 } },
    });
    expect(sync.visualizationSettings(SALES.paymentMethods)).toMatchObject({ 'pie.dimension': 'Moyen de paiement', 'pie.metric': 'Chiffre d’affaires' });
  });

  it('rates show a % sign; every "(%)" column is declared a percent', () => {
    const cards = require(path.join(BACKEND, 'bi-masters', 'cards.js'));
    expect(sync.visualizationSettings(cards.MARGIN.marginRate).column_settings).toEqual({ '["name","Taux de marge (%)"]': { suffix: ' %', decimals: 1 } });
    const all = Object.values(cards).filter((g) => g && typeof g === 'object').flatMap((g) => Object.values(g)).filter((c) => c && c.sql);
    for (const c of all) {
      for (const [, col] of c.sql.matchAll(/AS "([^"]*\(%\))"/g)) expect({ card: c.key, percent: (c.percent || []).includes(col) }).toEqual({ card: c.key, percent: true });
    }
  });

  it('the rush-hour chart has two lines (weekdays, weekend), not one per day', () => {
    const { KITCHEN } = require(path.join(BACKEND, 'bi-masters', 'cards.js'));
    expect(sync.visualizationSettings(KITCHEN.peakHours)).toMatchObject({ 'graph.dimensions': ['Heure'], 'graph.metrics': ['En semaine', 'Week-end'] });
  });

  it('French number and date formats are part of the sync', () => {
    expect(sync.FRENCH_FORMATTING['type/Number'].number_separators).toBe(', ');
    expect(sync.FRENCH_FORMATTING['type/Temporal'].date_style).toBe('D/M/YYYY');
  });
});

describe('what the client sees of its dashboard', () => {
  it('the embed hides the internal Metabase title (the portal shows its own)', () => {
    process.env.METABASE_EMBEDDING_SECRET_KEY = 'k'.repeat(64);
    const { signDashboardEmbed } = require(path.join(BACKEND, 'services', 'bi-embed.js'));
    const { iframeUrl } = signDashboardEmbed({ metabaseDashboardId: 36, tenantId: 'cl_test' });
    expect(iframeUrl).toMatch(/#bordered=true&titled=false$/);
  });

  it('dashboard rows get a client-facing name, never the Metabase copy name', () => {
    const route = fs.readFileSync(path.join(BACKEND, 'routes', 'bi-dashboards.js'), 'utf8');
    expect(route).not.toMatch(/name:\s*result\.dashboardName/);
    expect(route).toContain('Tableau de bord — ${template ? template.name : businessType}');
  });
});
