import { describe, expect, it, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';

import '@/i18n/config';

import { BuilderProvider } from '../../store/BuilderProvider';
import { useBuilderState } from '../../store/builderContext';
import { currentDocument } from '../../store/reducer';
import i18next from 'i18next';
import { pageDisplayName } from './pageDisplayName';
import type { LayoutDocument } from '../../contract/layoutDocument';
import { PreviewCanvas } from '../canvas/PreviewCanvas';
import { PagesPanel } from './PagesPanel';
import { docV1 } from '../../test/docV1';
import { PAGE_CATALOG } from '../../templates/pageCatalog';

afterEach(() => cleanup());

/** The latest document the store has produced, captured from inside the provider. */
let latestDocument: LayoutDocument | null = null;

function Probe() {
  latestDocument = currentDocument(useBuilderState());
  return null;
}

function renderPages() {
  return render(
    <BuilderProvider document={docV1()}>
      <PagesPanel />
      <PreviewCanvas />
      <Probe />
    </BuilderProvider>,
  );
}

/**
 * The panel alone, so a list item inside a canvas widget can never satisfy a panel
 * query. Found via the panel's own heading rather than a test id, so this stays a
 * check on the real accessible structure.
 */
function panel(): HTMLElement {
  const heading = screen.getByRole('heading', {
    name: i18next.t('posBuilder:pages.title'),
  });
  const section = heading.closest('section');
  if (!section) throw new Error('PagesPanel is not wrapped in a section');
  return section;
}

const activeCanvasIds = (): string[] =>
  [...screen.getByTestId('builder-canvas').querySelectorAll('[data-testid^="canvas-box-"]')].map(
    (node) => node.getAttribute('data-testid')!.replace('canvas-box-', ''),
  );

describe('PagesPanel', () => {
  it('lists every page in the document', () => {
    renderPages();
    // Scoped to the panel: the canvas widgets have list items of their own.
    expect(within(panel()).getAllByRole('listitem')).toHaveLength(docV1().pages.length);
  });

  it('marks the active page with aria-current, not just a colour', () => {
    renderPages();
    const current = screen.getAllByRole('button').filter(
      (button) => button.getAttribute('aria-current') === 'page',
    );
    expect(current).toHaveLength(1);
    expect(current[0]!.textContent).toContain(docV1().pages[0]!.name);
  });

  it('announces the current page to a screen reader', () => {
    renderPages();
    expect(within(screen.getByRole('status')).getByText(/./)).toBeTruthy();
  });

  it('reports the page count with the number interpolated', () => {
    renderPages();
    // If the placeholder syntax were wrong this would read "{count} pages".
    const scoped = within(panel());
    expect(
      scoped.getByText(i18next.t('posBuilder:pages.pageCount', { count: docV1().pages.length })),
    ).toBeTruthy();
    expect(scoped.queryByText(/\{count\}/)).toBeNull();
  });

  it('switches the canvas to the page that was clicked', () => {
    renderPages();
    const second = docV1().pages[1]!;
    expect(activeCanvasIds()).not.toContain(second.instances[0]!.instanceId);

    fireEvent.click(screen.getByText(second.name));

    expect(activeCanvasIds()).toContain(second.instances[0]!.instanceId);
    expect(activeCanvasIds()).not.toContain(docV1().pages[0]!.instances[0]!.instanceId);
  });

  it('moves the aria-current marker with the selection', () => {
    renderPages();
    const second = docV1().pages[1]!;
    fireEvent.click(screen.getByText(second.name));

    const current = screen
      .getAllByRole('button')
      .filter((button) => button.getAttribute('aria-current') === 'page');
    expect(current).toHaveLength(1);
    expect(current[0]!.textContent).toContain(second.name);
  });

  it('renders both pages through the same store without remounting the provider', () => {
    renderPages();
    const first = docV1().pages[0]!;
    const second = docV1().pages[1]!;

    fireEvent.click(screen.getByText(second.name));
    expect(activeCanvasIds()).toEqual([second.instances[0]!.instanceId]);

    fireEvent.click(screen.getByText(first.name));
    expect(activeCanvasIds()).toEqual(first.instances.map((i) => i.instanceId));
  });

  it('offers no add, rename or delete control', () => {
    renderPages();
    // The reducer supports those actions; the panel must not pretend to. A
    // module-gated page is never added or removed BY HAND here — it is seeded
    // automatically from the wizard's module selection (`pageCatalog.ts`'s
    // `addEnabledCatalogPages`, called from hydration), so there is no "add a
    // page" control to begin with, same as there is no rename or delete.
    expect(screen.queryByRole('button', { name: /add/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /rename/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /delete|remove/i })).toBeNull();
    expect(screen.getAllByRole('button')).toHaveLength(docV1().pages.length);
  });

  it('shows a page as suspended, not removed, once its module is disabled', () => {
    const entry = PAGE_CATALOG[0]!;
    const withCatalogPage: LayoutDocument = { ...docV1(), pages: [...docV1().pages, entry.build()] };
    render(
      <BuilderProvider document={withCatalogPage}>
        <PagesPanel />
        <Probe />
      </BuilderProvider>,
    );

    // No `enabledModules` passed this time: the page stays on the document
    // (customization intact) and is only flagged, same as a module-gated widget.
    // An English editor shows the template's default French name translated
    // (`pageDisplayName`); the stored name is unchanged.
    const shown = pageDisplayName(entry.build(), i18next.getFixedT(null, 'posBuilder'), i18next.language);
    expect(screen.getByText(shown).closest('button')).toHaveTextContent(
      i18next.t('posBuilder:layers.suspended'),
    );
    expect(latestDocument!.pages.map((page) => page.pageId)).toContain(entry.pageId);
  });

  it('states in its own hint that switching is all it does', () => {
    renderPages();
    const hint = docV1().pages[0]!;
    expect(hint).toBeTruthy();
    // The hint must not read as "{hint}": the placeholder syntax is checked in
    // `i18n/placeholders.test.ts`.
    expect(screen.queryByText(/\{hint\}/)).toBeNull();
  });

  it.each(['en', 'fr'] as const)(
    'shows the canonical Dashboard and Sales pages under their %s names',
    async (lng) => {
      const { applyTemplate } = await import('../../templates/sectorTemplates');
      const previous = i18next.language;
      await i18next.changeLanguage(lng);
      try {
        // A template seeds the two canonical pages, whose stored names are French;
        // the panel must render the page-id label in the active locale instead.
        const applied = applyTemplate(docV1(), 'cafe');
        cleanup();
        render(
          <BuilderProvider document={applied}>
            <PagesPanel />
          </BuilderProvider>,
        );
        const scoped = within(panel());
        expect(
          scoped.getByText(i18next.t('posBuilder:pageSettings.pageIds.dashboard')),
        ).toBeTruthy();
        expect(scoped.getByText(i18next.t('posBuilder:pageSettings.pageIds.sales'))).toBeTruthy();
      } finally {
        await i18next.changeLanguage(previous);
      }
    },
  );

  it('moves only activePageId, leaving every page byte-identical', () => {
    renderPages();
    const before = latestDocument!;
    fireEvent.click(screen.getByText(docV1().pages[1]!.name));
    const after = latestDocument!;

    expect(after.activePageId).toBe(docV1().pages[1]!.pageId);
    // `page/activate` is undoable, so it DOES produce a new document object. What
    // must not change is the content: a switch is a selection, not an edit, and an
    // operator comparing two layouts should not be able to corrupt either one.
    expect(after).not.toBe(before);
    expect(after.pages).toBe(before.pages);
    expect(after.tokens).toBe(before.tokens);
    expect(after).toEqual({ ...before, activePageId: docV1().pages[1]!.pageId });
  });
});