import { describe, expect, it } from 'vitest';

import type { VisibilityRule } from '../contract/layoutDocument';
import { isVisible, type VisibilityContext } from './visibility';

/**
 * The visibility evaluator. Semantics in plain language:
 *
 *   - a widget with no rules is ALWAYS visible;
 *   - remaining widgets must satisfy EVERY rule kind that has rules
 *     (conjunction across kinds) and at least ONE rule of each such kind
 *     (disjunction within a kind);
 *   - `timeRange` is minutes-only, `[from, to)` (from inclusive, to
 *     exclusive), and a window whose `from` > `to` CROSSES MIDNIGHT;
 *   - an absent context value FAILS the matching kind — the conservative
 *     reading, since "unknown" must not expose a manager-only widget.
 */

type Pinned = Partial<Pick<VisibilityContext, 'timeOfDay'>> & {
  role?: string;
  orderType?: string;
  enabledModules?: Set<string>;
};

const ctx = (patch: Pinned = {}): VisibilityContext => ({
  enabledModules: new Set(['menu-management', 'tables']),
  ...patch,
} as VisibilityContext);

const gated = (visibility: VisibilityRule[]) => ({ visibility });

describe('isVisible — rules', () => {
  it('shows a widget with no rules everywhere', () => {
    expect(isVisible({}, ctx()).visible).toBe(true);
    expect(isVisible({}, ctx({ role: 'cashier' })).visible).toBe(true);
  });

  it('matches a role rule only when the context names that role', () => {
    const instance = gated([{ kind: 'role', values: ['manager'] }]);
    expect(isVisible(instance, ctx({ role: 'manager' })).visible).toBe(true);
    expect(isVisible(instance, ctx({ role: 'cashier' })).visible).toBe(false);
    // Unknown role is the safe failure: a manager-only widget must not leak.
    expect(isVisible(instance, ctx()).visible).toBe(false);
    expect(isVisible(instance, ctx({ role: 'unknown' })).visible).toBe(false);
  });

  it('accepts any of the listed roles (disjunction within a kind)', () => {
    const instance = gated([{ kind: 'role', values: ['admin', 'manager'] }]);
    expect(isVisible(instance, ctx({ role: 'admin' })).visible).toBe(true);
    expect(isVisible(instance, ctx({ role: 'manager' })).visible).toBe(true);
    expect(isVisible(instance, ctx({ role: 'cashier' })).visible).toBe(false);
  });

  it('matches an orderType rule against the current order', () => {
    const instance = gated([{ kind: 'orderType', values: ['takeaway'] }]);
    expect(isVisible(instance, ctx({ orderType: 'takeaway' })).visible).toBe(true);
    expect(isVisible(instance, ctx({ orderType: 'delivery' })).visible).toBe(false);
    expect(isVisible(instance, ctx()).visible).toBe(false);
  });

  it('matches a module rule against the enabled licence set', () => {
    const instance = gated([{ kind: 'module', module: 'tables' }]);
    expect(isVisible(instance, ctx()).visible).toBe(true);
    expect(isVisible(instance, ctx({ enabledModules: new Set(['menu-management']) })).visible).toBe(
      false,
    );
  });

  it('requires every rule kind to be satisfied (conjunction across kinds)', () => {
    const instance = gated([
      { kind: 'role', values: ['manager'] },
      { kind: 'module', module: 'tables' },
    ]);
    expect(isVisible(instance, ctx({ role: 'manager' })).visible).toBe(true);
    expect(isVisible(instance, ctx({ role: 'manager', enabledModules: new Set() })).visible).toBe(
      false,
    );
    expect(isVisible(instance, ctx({ role: 'cashier' })).visible).toBe(false);
  });
});

describe('isVisible — timeRange', () => {
  const minutes = (h: number, m: number) => h * 60 + m;
  const rule: VisibilityRule = { kind: 'timeRange', from: { h: 9, m: 0 }, to: { h: 18, m: 0 } };

  it('is [from, to): from inclusive, to exclusive', () => {
    expect(isVisible(gated([rule]), ctx({ timeOfDay: minutes(9, 0) })).visible).toBe(true);
    expect(isVisible(gated([rule]), ctx({ timeOfDay: minutes(17, 59) })).visible).toBe(true);
    expect(isVisible(gated([rule]), ctx({ timeOfDay: minutes(18, 0) })).visible).toBe(false);
    expect(isVisible(gated([rule]), ctx({ timeOfDay: minutes(8, 59) })).visible).toBe(false);
  });

  it('crosses midnight when from > to', () => {
    const night: VisibilityRule = { kind: 'timeRange', from: { h: 22, m: 0 }, to: { h: 6, m: 0 } };
    expect(isVisible(gated([night]), ctx({ timeOfDay: minutes(23, 30) })).visible).toBe(true);
    expect(isVisible(gated([night]), ctx({ timeOfDay: minutes(2, 0) })).visible).toBe(true);
    expect(isVisible(gated([night]), ctx({ timeOfDay: minutes(12, 0) })).visible).toBe(false);
  });

  it('fails when the context has no time (unknown)', () => {
    expect(isVisible(gated([rule]), ctx()).visible).toBe(false);
  });
});

describe('isVisible — reporting', () => {
  it('reports which kinds failed', () => {
    const instance = gated([
      { kind: 'role', values: ['manager'] },
      { kind: 'module', module: 'tables' },
    ]);
    const ok = isVisible(instance, ctx({ role: 'manager' }));
    expect(ok).toEqual({ visible: true, failedKinds: [] });
    const roleFail = isVisible(instance, ctx({ role: 'cashier' }));
    expect(roleFail.visible).toBe(false);
    expect(roleFail.failedKinds).toContain('role');
    expect(roleFail.failedKinds).not.toContain('module');
  });
});