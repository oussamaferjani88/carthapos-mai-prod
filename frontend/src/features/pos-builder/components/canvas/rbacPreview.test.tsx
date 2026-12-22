import '@/i18n/config';

import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import i18n from 'i18next';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { BuilderProvider } from '../../store/BuilderProvider';
import { useBuilderDispatch, useBuilderState } from '../../store/builderContext';
import { currentDocument, type BuilderState } from '../../store/reducer';
import { useActivePage } from '../../store/selectors';
import { createEmptyDocument } from '../../contract/emptyDocument';
import type { LayoutDocument } from '../../contract/layoutDocument';
import type { SidebarVariant } from '../../contract/shell';
import { applyDesign } from '../../designs/applyDesign';
import { posPages } from '../../templates/posPages';
import { designById } from '../../designs/registry';
import { BuilderTopbar } from '../topbar/BuilderTopbar';
import { BuilderToolbar } from '../topbar/BuilderToolbar';
import { BuilderDeviceFrame } from '../device/BuilderDeviceFrame';
import { BuilderPreviewDemo } from '../shell/BuilderPreviewDemo';
import { BuilderCanvas } from './BuilderCanvas';

vi.setConfig({ testTimeout: 20_000 });

/** The seeded cashier: Dashboard, Sales, the till (Caisse, on the sales permission), Produits and (licensed) Stocks. */
const CASHIER_ITEMS = ['dashboard', 'sales', 'caisse', 'products', 'inventory'];
afterEach(() => cleanup());

const t = (key: string, options?: Record<string, unknown>) => i18n.t(key, { ns: POS_BUILDER_NAMESPACE, ...options });

let latest: BuilderState | null = null;
let dispatchRef: ReturnType<typeof useBuilderDispatch> | null = null;
function Probe() {
  latest = useBuilderState();
  dispatchRef = useBuilderDispatch();
  return <span data-testid="active-page">{useActivePage().pageId}</span>;
}

function designDocument(designId: string, sidebar?: SidebarVariant): LayoutDocument {
  const base = { ...createEmptyDocument(), pages: [...posPages()], activePageId: 'dashboard' };
  const applied = applyDesign(base, designById(designId)!);
  return sidebar ? { ...applied, shell: { ...applied.shell, sidebar } } : applied;
}

function renderPreview(document: LayoutDocument) {
  render(
    <MemoryRouter>
      <BuilderProvider document={document} enabledModules={['inventory']}>
        <BuilderPreviewDemo>
          <Probe />
          <BuilderTopbar device="standard" onDeviceChange={() => undefined} onOpenPanel={() => undefined} onSave={() => undefined} saving={false} />
          <BuilderToolbar />
          <BuilderDeviceFrame preset="standard">
            <BuilderCanvas />
          </BuilderDeviceFrame>
        </BuilderPreviewDemo>
      </BuilderProvider>
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByTestId('topbar-try'));
}

function viewAs(userId: string) {
  fireEvent.click(screen.getByTestId('preview-as-trigger'));
  fireEvent.change(screen.getByTestId('preview-as-user'), { target: { value: userId } });
}

const sidebarItems = () =>
  within(screen.getByTestId('pos-sidebar'))
    .getAllByTestId(/^pos-sidebar-item-/)
    .map((item) => item.getAttribute('data-testid')!.replace('pos-sidebar-item-', ''));

describe.each(['classique', 'tuiles'])('Preview RBAC in %s', (designId) => {
  it('switches to the cashier: landing on Sales, only allowed pages, UI-only (no history, not dirty)', () => {
    renderPreview(designDocument(designId));
    expect(screen.getByTestId('active-page').textContent).toBe('dashboard');
    expect(sidebarItems()).toContain('users');
    viewAs('u3');

    expect(screen.getByTestId('active-page').textContent).toBe('sales');
    expect(sidebarItems()).toEqual(CASHIER_ITEMS);
    expect(screen.getByTestId('pos-sidebar-item-sales')).toHaveAttribute('data-pb-active', 'true');
    // The header shows who is signed in.
    expect(screen.getByText('Karim Ben Ali')).toBeInTheDocument();
    expect(latest!.history.past).toHaveLength(0);
    expect(latest!.ui.dirty).toBe(false);

    // Back to the super admin: every page again, landing on the Dashboard.
    fireEvent.change(screen.getByTestId('preview-as-user'), { target: { value: 'u1' } });
    expect(screen.getByTestId('active-page').textContent).toBe('dashboard');
    expect(sidebarItems()).toContain('reports');
  });

  it('shows "Accès refusé" on a page reached programmatically, with a way back to the landing page', () => {
    renderPreview(designDocument(designId));
    viewAs('u3');
    act(() => dispatchRef!({ type: 'ui/setCurrentPage', pageId: 'reports' }));
    const denied = screen.getByTestId('access-denied');
    expect(denied).toHaveTextContent(t('rbac.accessDenied.title'));
    expect(screen.queryByTestId('preview-grid')).toBeNull();
    fireEvent.click(screen.getByTestId('access-denied-back'));
    expect(screen.getByTestId('active-page').textContent).toBe('sales');
    expect(screen.queryByTestId('access-denied')).toBeNull();
  });

  it('locks a page the user may only read (Stock: Lecture without Écriture)', () => {
    renderPreview(designDocument(designId));
    viewAs('u3');
    fireEvent.click(screen.getByTestId('pos-sidebar-nav-inventory'));
    const grid = screen.getByTestId('preview-grid');
    expect(grid).toHaveAttribute('data-pb-readonly', 'true');
    expect(grid).toHaveAttribute('title', t('rbac.permissionRequired'));
    fireEvent.click(screen.getByTestId('pos-sidebar-nav-sales'));
    expect(screen.getByTestId('preview-grid')).not.toHaveAttribute('data-pb-readonly');
  });
});

describe.each<SidebarVariant>(['rail', 'labeled', 'top'])('the "%s" sidebar shows only allowed pages', (sidebar) => {
  it('filters for the cashier and the manager', () => {
    renderPreview(designDocument('tuiles', sidebar));
    expect(screen.getByTestId('pos-sidebar')).toHaveAttribute('data-pb-sidebar', sidebar);
    viewAs('u3');
    expect(sidebarItems()).toEqual(CASHIER_ITEMS);
    fireEvent.change(screen.getByTestId('preview-as-user'), { target: { value: 'u2' } });
    expect(sidebarItems()).not.toContain('users');
    expect(sidebarItems()).toContain('settings');
  });
});

describe('RBAC is Preview-only', () => {
  it('Edit mode shows every destination and never a refusal; the document is unchanged', () => {
    const document = designDocument('classique');
    render(
      <MemoryRouter>
        <BuilderProvider document={document}>
          <BuilderPreviewDemo>
            <Probe />
            <BuilderDeviceFrame preset="standard">
              <BuilderCanvas />
            </BuilderDeviceFrame>
          </BuilderPreviewDemo>
        </BuilderProvider>
      </MemoryRouter>,
    );
    expect(sidebarItems()).toContain('users');
    act(() => dispatchRef!({ type: 'ui/setCurrentPage', pageId: 'reports' }));
    expect(screen.queryByTestId('access-denied')).toBeNull();
    expect(currentDocument(latest!)).toEqual(document);
  });
});
