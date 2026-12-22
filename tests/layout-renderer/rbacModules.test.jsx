// licence has (MODULES_AUDIT.md item 5): exact ids, no `features` flag, « Clients » needs
// its module, user management always offered.
import { describe, expect, it } from 'vitest';

import { licensedPermissionModules } from '../../pos-template/src/components/UserManagementAdvanced';

const ids = (appConfig) => licensedPermissionModules(appConfig).map((m) => m.id);

describe('licensedPermissionModules', () => {
  it('a minimal licence: the base permissions, no optional ones, no « Clients »', () => {
    const offered = ids({ modules: [{ name: 'pos-core' }, { name: 'reports' }] });
    expect(offered).toEqual(expect.arrayContaining(['sales', 'dashboard', 'products', 'inventory', 'reports', 'settings', 'user-management']));
    expect(offered).not.toContain('customers');
    expect(offered).not.toContain('barcode');
    expect(offered).not.toContain('kitchen');
  });

  it('a features flag no longer adds a permission the licence lacks (the old barcode default)', () => {
    expect(ids({ modules: [{ name: 'pos-core' }], features: { barcode: true, kitchen: true } })).not.toContain('barcode');
  });

  it('licensed modules add their permission; isEnabled: false does not', () => {
    const offered = ids({ modules: [{ name: 'kitchen' }, { name: 'appointments' }, { name: 'tables', isEnabled: false }, { name: 'customer-management' }] });
    expect(offered).toEqual(expect.arrayContaining(['kitchen', 'appointments', 'customers']));
    expect(offered).not.toContain('tables');
  });

  it('a module whose page is sample data (moduleRoutes.js DEMO_MODULES) offers no permission, even when licensed', () => {
    const offered = ids({ modules: [{ name: 'gift-cards' }, { name: 'prescription' }] });
    expect(offered).not.toContain('gift_cards');
    expect(offered).not.toContain('prescription');
  });

  it('« Production et recettes » is a real page now', () => {
    expect(ids({ modules: [{ name: 'production' }] })).toContain('production');
    expect(ids({ modules: [] })).not.toContain('production');
  });

  it('exact ids: a module name that only contains another one opens nothing', () => {
    expect(ids({ modules: [{ name: 'service' }, { name: 'kitchen-display-pro' }] })).not.toEqual(expect.arrayContaining(['services']));
    expect(ids({ modules: [{ name: 'kitchen-display-pro' }] })).not.toContain('kitchen');
  });

  it('old names in an older licence still count', () => {
    expect(ids({ modules: ['kitchen-printer', 'table-management'] })).toEqual(expect.arrayContaining(['kitchen', 'tables']));
  });
});
