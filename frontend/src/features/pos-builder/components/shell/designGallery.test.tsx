import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useEffect, type ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import '@/i18n/config';

import { PosBuilderShell } from './PosBuilder';
import { BuilderProvider } from '../../store/BuilderProvider';
import { useBuilderDispatch, useBuilderState } from '../../store/builderContext';
import { currentDocument, type BuilderState } from '../../store/reducer';
import { createEmptyDocument } from '../../contract/emptyDocument';
import type { LayoutDocument } from '../../contract/layoutDocument';
import type { SidebarVariant } from '../../contract/shell';
import { posPages } from '../../templates/posPages';
import { resolveVariant } from '../../widgets/variants/catalog';
import { DESIGNS } from '../../designs/registry';
import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import i18n from 'i18next';
import { BuilderDeviceFrame } from '../device/BuilderDeviceFrame';
import { PreviewCanvas } from '../canvas/PreviewCanvas';
import { useActivePage } from '../../store/selectors';

// Heavy render tests. Alone each takes ~1.5s or less, but the first
// render in a worker pays the cold module transform, which on the full parallel
// builder run can pass the 5s default; the timeout covers that cold start.
vi.setConfig({ testTimeout: 20_000 });

let latest: BuilderState | null = null;
let dispatchRef: ReturnType<typeof useBuilderDispatch> | null = null;
function Probe() {
  latest = useBuilderState();
  const dispatch = useBuilderDispatch();
  useEffect(() => {
    dispatchRef = dispatch;
  }, [dispatch]);
  return null;
}
const state = () => latest!;
const doc = () => currentDocument(state());

function documentWithIdentity(): LayoutDocument {
  const document = { ...createEmptyDocument(), pages: [...posPages()], activePageId: 'sales' };
  document.tokens.business.name = 'Chez Nous';
  document.tokens.business.logo = 'data:image/png;base64,iVBORw0KGgo=';
  return document;
}

function stubWide() {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: true,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => true,
    onchange: null,
  })) as unknown as typeof window.matchMedia;
}

function renderShell(document = documentWithIdentity()) {
  render(
    <MemoryRouter>
      <BuilderProvider document={document} enabledModules={['inventory']}>
        <Probe />
        <PosBuilderShell onSave={() => undefined} />
      </BuilderProvider>
    </MemoryRouter>,
  );
  // The editor opens on « Modèle et thème ».
}

beforeEach(() => stubWide());
afterEach(() => {
  cleanup();
  latest = null;
});

describe('Designs gallery', () => {
  it('is step 1 of « Model & theme », above the themes, the colours and the fresh start from a trade', () => {
    renderShell();
    const gallery = screen.getByTestId('design-gallery');
    expect(within(gallery).getByTestId('design-card-comptoir')).toBeInTheDocument();
    expect(within(gallery).getByTestId('design-card-tuiles')).toBeInTheDocument();
    expect(screen.getByTestId('model-theme-model').contains(gallery)).toBe(true);
    for (const after of ['model-theme-theme', 'model-theme-colors', 'model-theme-trade']) {
      expect(gallery.compareDocumentPosition(screen.getByTestId(after)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });

  it('previews on hover as UI-only state, cleared on leave, blur and Escape', () => {
    renderShell();
    const card = screen.getByTestId('design-card-tuiles');
    fireEvent.mouseEnter(card);
    const overlay = screen.getByTestId('design-preview-overlay');
    expect(overlay).toHaveAttribute('data-design', 'tuiles');
    // The preview renders the design (labelled sidebar) without touching the store.
    expect(within(overlay).getByTestId('device-frame')).toHaveAttribute('data-pb-sidebar', 'labeled');
    expect(state().history.past).toHaveLength(0);
    expect(state().ui.dirty).toBe(false);
    expect(doc().shell).toBeUndefined();
    fireEvent.mouseLeave(card);
    expect(screen.queryByTestId('design-preview-overlay')).toBeNull();

    fireEvent.focus(card);
    expect(screen.getByTestId('design-preview-overlay')).toBeInTheDocument();
    fireEvent.keyDown(card, { key: 'Escape' });
    expect(screen.queryByTestId('design-preview-overlay')).toBeNull();
    fireEvent.focus(card);
    fireEvent.blur(card);
    expect(screen.queryByTestId('design-preview-overlay')).toBeNull();
  });

  it('asks for confirmation, then applies as ONE undo entry keeping name, logo and modules', () => {
    renderShell();
    fireEvent.click(screen.getByTestId('design-card-tuiles'));
    const dialog = screen.getByRole('alertdialog');
    expect(dialog.textContent).toContain('Your name, logo and modules are kept.');
    expect(state().history.past).toHaveLength(0);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Apply the design' }));

    expect(state().history.past).toHaveLength(1);
    expect(doc().shell?.sidebar).toBe('labeled');
    expect(doc().tokens.business.name).toBe('Chez Nous');
    expect(doc().tokens.business.logo).toContain('data:image/png');
    expect(state().ui.enabledModules).toEqual(['inventory']);
    expect(screen.getByTestId('design-check-tuiles')).toBeInTheDocument();
    expect(screen.getAllByTestId('device-frame')[0]).toHaveAttribute('data-pb-sidebar', 'labeled');

    act(() => dispatchRef!({ type: 'history/undo' }));
    expect(doc().shell).toBeUndefined();
    expect(screen.queryByTestId('design-check-tuiles')).toBeNull();
  });

  it('cancelling the confirmation changes nothing', () => {
    renderShell();
    fireEvent.click(screen.getByTestId('design-card-tuiles'));
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancel' }));
    expect(state().history.past).toHaveLength(0);
    expect(doc().shell).toBeUndefined();
  });

  it('shows "Customised" once the structure diverges', () => {
    renderShell();
    fireEvent.click(screen.getByTestId('design-card-tuiles'));
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Apply the design' }));
    const sales = doc().pages.find((page) => page.pageId === 'sales')!;
    act(() =>
      dispatchRef!({
        type: 'widget/remove',
        pageId: 'sales',
        instanceId: sales.instances.find((instance) => instance.type === 'category-bar')!.instanceId,
      }),
    );
    expect(screen.getByTestId('design-customised-tuiles')).toBeInTheDocument();
  });

  it('keeps the design when a colour theme is applied afterwards', () => {
    renderShell();
    fireEvent.click(screen.getByTestId('design-card-tuiles'));
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Apply the design' }));
    fireEvent.click(screen.getByTestId('theme-card-ocean-blue'));

    expect(doc().tokens.color.primary).toBe('#1D4ED8');
    expect(doc().shell?.sidebar).toBe('labeled');
    const grid = doc().pages.find((page) => page.pageId === 'sales')!.instances.find((entry) => entry.type === 'product-grid')!;
    expect(resolveVariant(grid.type, grid.props)).toBe('tiles');
    expect(screen.getByTestId('design-check-tuiles')).toBeInTheDocument();
  });
});

function ActivePage() {
  return <span data-testid="active-page">{useActivePage().pageId}</span>;
}

function AsPreview({ children }: { readonly children: ReactNode }) {
  const dispatch = useBuilderDispatch();
  useEffect(() => {
    dispatch({ type: 'ui/setMode', mode: 'preview' });
  }, [dispatch]);
  return <>{children}</>;
}

describe.each<SidebarVariant>(['rail', 'labeled', 'top', 'bottom'])('shell sidebar "%s"', (sidebar) => {
  function renderFrame(preview: boolean) {
    const document: LayoutDocument = { ...documentWithIdentity(), activePageId: 'dashboard', shell: { sidebar } };
    const frame = (
      <BuilderDeviceFrame preset="standard">
        <PreviewCanvas />
        <ActivePage />
      </BuilderDeviceFrame>
    );
    render(
      <BuilderProvider document={document}>{preview ? <AsPreview>{frame}</AsPreview> : frame}</BuilderProvider>,
    );
  }

  it('draws the navigation in that style', () => {
    renderFrame(false);
    expect(screen.getByTestId('device-frame')).toHaveAttribute('data-pb-sidebar', sidebar);
    expect(screen.getByTestId('pos-sidebar')).toHaveAttribute('data-pb-sidebar', sidebar);
    // The top bar sits under the header, inside the content column.
    const header = screen.getByTestId('pos-header');
    const nav = screen.getByTestId('pos-sidebar');
    const sameColumn = header.parentElement === nav.parentElement;
    expect(sameColumn).toBe(sidebar === 'top' || sidebar === 'bottom');
  });

  it('navigates in preview', () => {
    renderFrame(true);
    fireEvent.click(screen.getByTestId('pos-sidebar-nav-sales'));
    expect(screen.getByTestId('active-page').textContent).toBe('sales');
    expect(screen.getByTestId('pos-sidebar-item-sales')).toHaveAttribute('data-pb-active', 'true');
  });
});

describe('the five designs in the gallery', () => {
  const tr = (key: string) => i18n.t(key, { ns: POS_BUILDER_NAMESPACE });

  it('lists all nineteen models, each with its name, its one-line description and a miniature of its own', () => {
    renderShell();
    const gallery = screen.getByTestId('design-gallery');
    expect(DESIGNS.map((design) => design.id)).toEqual(['mosaique', 'vitrine', 'rayon', 'nocturne', 'rendezvous', 'minute', 'initiales', 'studio', 'officine', 'comptoir', 'bistrot', 'express', 'galerie', 'nuit', 'tuiles', 'service', 'epure', 'analytique', 'classique']);
    const minis = DESIGNS.map((design) => {
      const card = within(gallery).getByTestId(`design-card-${design.id}`);
      expect(card.textContent).toContain(tr(design.nameKey));
      expect(card.textContent).toContain(tr(design.descriptionKey));
      return card.querySelector('.pbe-design-mini')!.outerHTML;
    });
    expect(new Set(minis).size).toBe(DESIGNS.length);
  });
});

describe('a model and the colours', () => {
  const open = (id: string) => {
    fireEvent.click(screen.getByTestId(`design-card-${id}`));
    return within(screen.getByRole('alertdialog'));
  };

  it('takes the model\'s colours, and offers to keep the client\'s own', () => {
    renderShell();
    fireEvent.click(screen.getByTestId('theme-card-ocean-blue'));
    fireEvent.click(open('bistrot').getByRole('button', { name: 'Keep my colours' }));
    expect(doc().design).toEqual({ id: 'bistrot' });
    expect(doc().tokens.color.primary).toBe('#1D4ED8');
    fireEvent.click(open('galerie').getByRole('button', { name: 'Apply the design' }));
    expect(doc().tokens.color.primary).toBe(DESIGNS.find((design) => design.id === 'galerie')!.tokens.color!.primary);
    // Those are the model's colours, not the client's: nothing to keep any more.
    expect(open('nuit').queryByRole('button', { name: 'Keep my colours' })).toBeNull();
  });

  it('previews the page being edited', () => {
    renderShell();
    act(() => dispatchRef!({ type: 'ui/setCurrentPage', pageId: 'sales' }));
    fireEvent.mouseEnter(screen.getByTestId('design-card-bistrot'));
    expect(within(screen.getByTestId('design-preview-overlay')).getByTestId('product-grid')).toHaveAttribute('data-pb-variant', 'menu');
  });
});

describe.each(DESIGNS.map((design) => [design.id, design] as const))('design %s from the gallery', (id, design) => {
  it('previews on hover without touching the document', () => {
    renderShell();
    fireEvent.mouseEnter(screen.getByTestId(`design-card-${id}`));
    const overlay = screen.getByTestId('design-preview-overlay');
    expect(overlay).toHaveAttribute('data-design', id);
    expect(within(overlay).getByTestId('device-frame')).toHaveAttribute('data-pb-sidebar', design.shell.sidebar);
    expect(state().history.past).toHaveLength(0);
    expect(state().ui.dirty).toBe(false);
    expect(doc().shell).toBeUndefined();
    expect(doc().design).toBeUndefined();
  });

  it('applies as ONE undo entry, keeps name, logo and modules, and survives a colour theme', () => {
    renderShell();
    fireEvent.click(screen.getByTestId(`design-card-${id}`));
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Apply the design' }));
    expect(state().history.past).toHaveLength(1);
    expect(doc().shell).toEqual(design.shell);
    expect(doc().design).toEqual({ id });
    expect(doc().tokens.business.name).toBe('Chez Nous');
    expect(doc().tokens.business.logo).toContain('data:image/png');
    expect(state().ui.enabledModules).toEqual(['inventory']);
    expect(screen.getByTestId(`design-check-${id}`)).toBeInTheDocument();

    // A colour theme afterwards changes colours only: shell, variants and badge stay.
    fireEvent.click(screen.getByTestId('theme-card-ocean-blue'));
    expect(doc().tokens.color.primary).toBe('#1D4ED8');
    expect(doc().shell).toEqual(design.shell);
    for (const page of doc().pages) {
      for (const instance of page.instances) {
        const variant = design.widgetVariants[instance.type];
        if (variant && design.pages().some((built) => built.pageId === page.pageId)) {
          expect(resolveVariant(instance.type, instance.props), `${page.pageId}/${instance.type}`).toBe(variant);
        }
      }
    }
    expect(screen.getByTestId(`design-check-${id}`)).toBeInTheDocument();

    act(() => dispatchRef!({ type: 'history/undo' }));
    act(() => dispatchRef!({ type: 'history/undo' }));
    expect(doc().shell).toBeUndefined();
    expect(doc().design).toBeUndefined();
  });
});
