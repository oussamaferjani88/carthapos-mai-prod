/**
 * The menu button of the generated POS opens and closes the menu in every design
 * (DesignShell, both sides, every colour) and in the old layout of an app without a design.
 */
import fs from 'node:fs';
import path from 'node:path';
import { act, createContext } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

const { config } = vi.hoisted(() => ({ config: { current: { theme: {}, modules: [] } } }));
vi.mock('../../pos-template/src/contexts/AuthContext.jsx', () => ({
  useAuth: () => ({ user: { id: 1, role: 'admin', username: 'boss', fullName: 'Le Patron' }, logout() {}, lock() {} }),
}));
vi.mock('../../pos-template/src/contexts/PermissionsContext.jsx', () => ({
  usePermissions: () => ({ canUpdate: true }),
  default: createContext({ get: () => ({ read: true }), loaded: true }),
}));
vi.mock('../../pos-template/src/hooks/useAppConfig.js', () => ({ useAppConfig: () => ({ config: config.current, loading: false }) }));

const { default: DesignShell } = await import('../../pos-template/src/layout-renderer/DesignShell.jsx');
const { default: Layout } = await import('../../pos-template/src/components/Layout.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const FIXTURES = path.resolve(__dirname, '..', 'fixtures');
const DESIGNS = ['tuiles', 'epure', 'service', 'analytique', 'classique'];
const documentOf = (design) => JSON.parse(fs.readFileSync(path.join(FIXTURES, `publish-payload-${design}.json`), 'utf8')).layoutDocument;

let root;
let host;
async function mount(element) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(<MemoryRouter>{element}</MemoryRouter>));
}
async function unmount() {
  if (root) await act(async () => root.unmount());
  host?.remove();
  root = null;
}
afterEach(async () => { await unmount(); localStorage.clear(); });

const access = { userId: 1, role: 'admin', isAdmin: true, modules: {} };
const shellOf = (layoutDocument) => (
  <DesignShell config={{ theme: {} }} document={layoutDocument} routeEnabled={() => true} access={access} enabledModules={['sales']}><p>page</p></DesignShell>
);
const q = (id) => host.querySelector(`[data-testid="${id}"]`);
const press = (element) => act(async () => element.click());
/** Section names readable on screen (not only for a screen reader). */
const named = () => Boolean(q('pos-sidebar-item-sales').querySelector('span.truncate'));

async function expectToggles() {
  const button = () => q('pos-sidebar-toggle');
  expect(button()).toBeTruthy();
  const first = named();
  expect(button().getAttribute('aria-expanded')).toBe(String(first));
  await press(button());
  expect(named()).toBe(!first);
  expect(button().getAttribute('aria-expanded')).toBe(String(!first));
  await press(button());
  expect(named()).toBe(first);
}

describe('the designs', () => {
  for (const design of DESIGNS) {
    it(`${design}: the menu button works, or there is none (menu along the top)`, async () => {
      const layoutDocument = documentOf(design);
      await mount(shellOf(layoutDocument));
      if (layoutDocument.shell?.sidebar === 'top') expect(q('pos-sidebar').querySelector('.lucide-menu')).toBeNull();
      else await expectToggles();
    });
  }

  it('works in both menu styles, on both sides, in every colour', async () => {
    for (const sidebar of ['rail', 'labeled']) for (const side of ['left', 'right']) for (const tone of ['brand', 'light', 'ink']) {
      await mount(shellOf({ ...documentOf('classique'), shell: { sidebar, side, tone } }));
      await expectToggles();
      await unmount();
    }
  });

  it('a menu with names closes to its icons, still navigates, and stays closed next time', async () => {
    const layoutDocument = { ...documentOf('classique'), shell: { sidebar: 'labeled' } };
    await mount(shellOf(layoutDocument));
    expect(q('pos-sidebar').style.width).toBe('184px');
    await press(q('pos-sidebar-toggle'));
    expect(q('pos-sidebar').style.width).toBe('64px');
    await press(q('pos-sidebar-nav-sales'));
    expect(q('pos-sidebar-item-sales').getAttribute('data-pb-active')).toBe('true');
    expect(named()).toBe(false);
    await unmount();
    await mount(shellOf(layoutDocument));
    expect(q('pos-sidebar').style.width).toBe('64px');
  });
});

describe('an app without a design', () => {
  for (const navbarPosition of ['left', 'right', 'top']) {
    it(`menu ${navbarPosition}: every menu button opens it, and it closes`, async () => {
      config.current = { theme: { navbarPosition, businessName: 'Café' }, modules: [{ name: 'sales', isEnabled: true }] };
      await mount(<Layout config={config.current}><p>page</p></Layout>);
      const buttons = () => [...host.querySelectorAll('button')].filter((b) => b.querySelector('.lucide-menu'));
      const panel = () => host.querySelector('.fixed.w-64');
      expect(buttons().length).toBe(navbarPosition === 'top' ? 1 : 2);
      for (let i = 0; i < buttons().length; i += 1) {
        await press(buttons()[i]);
        expect(panel()?.querySelectorAll('a').length).toBeGreaterThan(0);
        expect(panel().className).toContain(navbarPosition === 'right' ? 'right-0' : 'left-0');
        await press(panel().querySelector('[title="Fermer"]'));
        expect(panel()).toBeNull();
      }
    });
  }
});
