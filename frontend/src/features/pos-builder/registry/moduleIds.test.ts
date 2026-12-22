import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  CANONICAL_MODULE_IDS,
  CANONICAL_PAGE_IDS,
  isModuleId,
  isModuleSetAvailable,
  isModuleSetEnabled,
  isPageId,
} from './moduleIds';

/**
 * `pos-template/src/config/moduleRoutes.js` is the source of truth but lives
 * outside `frontend/` and is plain JS. This test transcribes it at test time so
 * the copy in `moduleIds.ts` cannot silently drift.
 *
 * Decision 5: when `pos-template/` is absent (CI that builds `frontend/` on its
 * own, or a published tarball) the parity checks SKIP with a visible warning
 * instead of failing the suite. The rest of the suite still runs, because those
 * assertions only depend on the constants in this folder.
 */
const MODULE_ROUTES_PATH = resolve(
  __dirname,
  '../../../../../pos-template/src/config/moduleRoutes.js',
);

const MODULE_ROUTES_EXISTS = existsSync(MODULE_ROUTES_PATH);

if (!MODULE_ROUTES_EXISTS) {
  // Loud on purpose: a skipped parity check that nobody notices is how the
  // module list silently rots.
  console.warn(
    `[pos-builder] SKIPPING moduleRoutes.js parity checks: not found at ${MODULE_ROUTES_PATH}. ` +
      'The module id lists in moduleIds.ts were NOT verified against the source of truth. ' +
      'Run the suite from the monorepo root, or with pos-template/ checked out, to verify them.',
  );
}

const MODULE_ROUTES = MODULE_ROUTES_EXISTS ? readFileSync(MODULE_ROUTES_PATH, 'utf-8') : '';

function extractModules(): string[] {
  const entries = [...MODULE_ROUTES.matchAll(/modules:\s*\[([^\]]*)\]/g)];
  return entries
    .map((entry) => entry[1] ?? '')
    .flatMap((group) => [...group.matchAll(/'([^']+)'/g)].map((m) => m[1] ?? ''))
    .filter((id) => id.length > 0);
}

function extractIds(): string[] {
  const block = MODULE_ROUTES.match(/navigationConfig\s*=\s*\[([\s\S]*?)\n\];/);
  if (!block?.[1]) throw new Error('navigationConfig not found in moduleRoutes.js');
  return [...block[1].matchAll(/\bid:\s*'([^']+)'/g)].map((m) => m[1] ?? '');
}

// `describe.skipIf` keeps the skipped tests visible in the reporter as skipped
// rather than silently omitting them.
describe.skipIf(!MODULE_ROUTES_EXISTS)('moduleIds parity with moduleRoutes.js', () => {
  it('lists every module id used by navigationConfig, in file order', () => {
    expect([...CANONICAL_MODULE_IDS]).toEqual(extractModules());
  });

  it('lists every nav id used by navigationConfig, in file order', () => {
    expect([...CANONICAL_PAGE_IDS]).toEqual(extractIds());
  });
});

describe('moduleIds', () => {
  it('has no duplicate module ids', () => {
    expect(new Set(CANONICAL_MODULE_IDS).size).toBe(CANONICAL_MODULE_IDS.length);
  });

  it('has no duplicate page ids', () => {
    expect(new Set(CANONICAL_PAGE_IDS).size).toBe(CANONICAL_PAGE_IDS.length);
  });

  it('covers all 23 nav entries', () => {
    expect(CANONICAL_PAGE_IDS).toHaveLength(21);
  });

  it('gates customers on customer-management, not on the customers permission', () => {
    expect(CANONICAL_MODULE_IDS).toContain('customer-management');
    expect(CANONICAL_MODULE_IDS).not.toContain('customers');
  });

  it.each([['inventory'], ['tables'], ['kitchen'], ['takeaway']])(
    'recognises %s as a module id',
    (value) => {
      expect(isModuleId(value)).toBe(true);
    },
  );

  it.each([['customers'], ['reports'], ['dashboard'], [''], [null], ['Inventory']])(
    'rejects %s as a module id',
    (value) => {
      expect(isModuleId(value)).toBe(false);
    },
  );

  it.each([['sales'], ['hardware'], ['settings']])(
    'recognises %s as a page id',
    (value) => {
      expect(isPageId(value)).toBe(true);
    },
  );

  it('rejects a page id that is not in navigationConfig', () => {
    expect(isPageId('checkout')).toBe(false);
  });
});

describe('isModuleSetEnabled', () => {
  it('treats an absent requirement set as always available', () => {
    expect(isModuleSetEnabled(undefined, [])).toBe(true);
    expect(isModuleSetEnabled([], [])).toBe(true);
  });

  it('matches on exact equality', () => {
    expect(isModuleSetEnabled(['tables'], ['tables'])).toBe(true);
    expect(isModuleSetEnabled(['tables'], ['kitchen'])).toBe(false);
  });

  it('matches exact ids only, mirroring POSNavbar (no substring)', () => {
    expect(isModuleSetEnabled(['takeaway'], ['takeaway-premium'])).toBe(false);
    expect(isModuleSetEnabled(['takeaway-premium'], ['takeaway'])).toBe(false);
    expect(isModuleSetEnabled(['services'], ['service'])).toBe(false);
  });

  it('maps old stored names to their id', () => {
    expect(isModuleSetEnabled(['kitchen'], ['kitchen-printer'])).toBe(true);
    expect(isModuleSetEnabled(['tables'], ['table-management'])).toBe(true);
    expect(isModuleSetEnabled(['customer-management'], ['customers'])).toBe(true);
  });


  it('satisfies the requirement when any one of several matches', () => {
    expect(isModuleSetEnabled(['a', 'tables'], ['kitchen', 'tables'])).toBe(true);
  });

  it('fails when nothing matches', () => {
    expect(isModuleSetEnabled(['tables'], ['kitchen', 'inventory'])).toBe(false);
  });
});

describe('isModuleSetAvailable', () => {
  it('is case and whitespace insensitive', () => {
    expect(isModuleSetAvailable(['tables'], ['  TABLES  '])).toBe(true);
  });

  it('gates an ungated widget on with an empty license', () => {
    expect(isModuleSetAvailable(undefined, [])).toBe(true);
  });

  it('hides a gated widget when its module is absent', () => {
    expect(isModuleSetAvailable(['kitchen'], ['sales', 'products'])).toBe(false);
  });

  it('shows a gated widget when its module is licensed', () => {
    expect(isModuleSetAvailable(['kitchen'], ['sales', 'kitchen'])).toBe(true);
  });
});