/**
 * M6: the design's chrome and navigation in the generated POS
 * (pos-template/src/layout-renderer/{designNavigation.js, DesignShell.jsx, DesignApp.jsx}).
 * The navigation rules are pure; DesignApp is mounted with the template's auth and
 * permission contexts mocked (their real providers talk to IPC) and a fake electronAPI.
 */
import fs from 'node:fs';
import path from 'node:path';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const auth = { current: null };
const perms = { current: {} };
vi.mock('../../pos-template/src/contexts/AuthContext.jsx', () => ({
  useAuth: () => auth.current,
  AuthProvider: ({ children }) => children,
}));
vi.mock('../../pos-template/src/contexts/PermissionsContext.jsx', () => ({
  usePermissions: (module) => {
    const p = perms.current[module] ?? { read: false, create: false };
    return { loaded: true, canRead: p.read, canCreate: p.create, readOnly: p.read && !p.create };
  },
  default: {},
}));

const { DESTINATIONS, activeIdFor, landingFor, navigationFor, unsupportedWidgets } = await import('../../pos-template/src/layout-renderer/designNavigation.js');
const { default: DesignApp } = await import('../../pos-template/src/layout-renderer/DesignApp.jsx');
const { SIDEBAR_NAV_ITEMS } = await import('../../pos-template/src/vendor/pos-ui/index.ts');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver = class { observe() {} disconnect() {} };
Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get() { return 1254; } });

const FIXTURES = path.resolve(__dirname, '..', 'fixtures');
const DESIGNS = ['tuiles', 'epure', 'service', 'analytique', 'classique'];
const documentOf = (design) => JSON.parse(fs.readFileSync(path.join(FIXTURES, `publish-payload-${design}.json`), 'utf8')).layoutDocument;
const configFor = (design, extra = {}) => ({ theme: { language: 'fr', businessName: 'Café Réel' }, appVersion: '3.4.5', layout: { schemaVersion: 1, document: documentOf(design) }, ...extra });

const MODULES = ['dashboard', 'sales', 'inventory', 'customers', 'reports', 'settings', 'user-management', 'kitchen', 'tables'];
const accessFor = (role, readable) => ({
  userId: 2, role, isAdmin: role === 'admin' || role === 'superadmin',
  modules: Object.fromEntries(MODULES.map((m) => [m, { read: readable.includes(m), create: readable.includes(m), update: false, delete: false }])),
});
const ALL_ROUTES = () => true;

describe('navigationFor (page list by role and licence, landing page)', () => {
  it('an admin sees every destination and lands on the Dashboard', () => {
    const nav = navigationFor({ items: SIDEBAR_NAV_ITEMS, access: accessFor('admin', []), routeEnabled: ALL_ROUTES });
    expect(nav.allowed).toEqual([
      'dashboard', 'sales', 'tables', 'kitchen', 'takeaway', 'appointments', 'services', 'caisse',
      'products', 'menu', 'production', 'inventory', 'suppliers', 'customers', 'loyalty', 'promotions', 'reports', 'settings', 'users',
    ]);
    expect(nav.landing).toBe('dashboard');
  });

  it('a cashier (sales + reports Lecture) sees the till screens and Reports, lands on Sales', () => {
    const nav = navigationFor({ items: SIDEBAR_NAV_ITEMS, access: accessFor('cashier', ['sales', 'reports']), routeEnabled: ALL_ROUTES });
    expect(nav.allowed).toEqual(['sales', 'takeaway', 'caisse', 'reports']);
    expect(nav.landing).toBe('sales');
  });
});
