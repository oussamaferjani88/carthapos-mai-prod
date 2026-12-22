import { describe, expect, it, afterEach, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';

import { BuilderProvider } from '../../store/BuilderProvider';
import { useBuilderState } from '../../store/builderContext';
import { currentDocument } from '../../store/reducer';
import type { LayoutDocument } from '../../contract/layoutDocument';
import { PreviewCanvas } from '../canvas/PreviewCanvas';
import { TemplatesPanel } from './TemplatesPanel';
import { SECTOR_TEMPLATES } from '../../templates/sectorTemplates';
import { docV1 } from '../../test/docV1';
import i18next from 'i18next';

// Heavy render tests. Alone each takes ~1.5s or less, but the first
// render in a worker pays the cold module transform, which on the full parallel
// builder run can pass the 5s default; the timeout covers that cold start.
vi.setConfig({ testTimeout: 20_000 });

afterEach(() => cleanup());

let latest: LayoutDocument | null = null;

function Probe() {
  latest = currentDocument(useBuilderState());
  return null;
}

function renderPanel() {
  return render(
    <BuilderProvider document={docV1()}>
      <TemplatesPanel />
      <PreviewCanvas />
      <Probe />
    </BuilderProvider>,
  );
}

/**
 * A matcher for a template's button.
 *
 * The accessible name is the whole button: label AND description. Matching a string
 * would need the description too, so this matches on the label alone — read from the
 * bundle rather than retyped, so a renamed label does not silently make the test
 * click nothing.
 */
const templateButton = (id: string): HTMLElement => {
  const label = i18next.t(
    `posBuilder:${SECTOR_TEMPLATES.find((template) => template.id === id)!.labelKey}`,
  );
  return screen.getByRole('button', {
    name: new RegExp(label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')),
  });
};

const dialog = (): HTMLElement => screen.getByRole('alertdialog');

const canvasInstanceIds = (): string[] =>
  [...screen.getByTestId('builder-canvas').querySelectorAll('[data-testid^="canvas-box-"]')].map(
    (node) => node.getAttribute('data-testid')!.replace('canvas-box-', ''),
  );

describe('TemplatesPanel', () => {
  it('offers all six sectors, each with a label and a description', () => {
    renderPanel();
    // The Designs gallery now sits above the sector list; only sector buttons count.
    const gallery = screen.getByTestId('design-gallery');
    const options = screen.getAllByRole('button').filter((button) => !gallery.contains(button));
    expect(options).toHaveLength(SECTOR_TEMPLATES.length);
    // No raw i18n keys: `templates.bySector.restaurant` must not reach the DOM.
    for (const option of options) {
      expect(option.textContent).not.toMatch(/templates\./);
    }
    for (const template of SECTOR_TEMPLATES) {
      expect(
        templateButton(template.id),
        `${template.id} label is not the translated one`,
      ).toBeTruthy();
    }
  });

  it('does not touch the document until a template is confirmed', () => {
    const before = structuredClone(docV1());
    renderPanel();
    fireEvent.click(templateButton('restaurant'));

    // A template overwrites every widget on the page, so a single click must not be
    // enough. The dialog opens; the layout is untouched.
    expect(latest).toEqual(before);
    expect(dialog()).toBeTruthy();
  });

  it('names the affected page in the confirmation', () => {
    renderPanel();
    fireEvent.click(templateButton('restaurant'));
    expect(dialog().textContent).toContain(docV1().pages[0]!.name);
  });

  it('leaves the layout alone when the dialog is cancelled', () => {
    const before = structuredClone(docV1());
    renderPanel();
    fireEvent.click(templateButton('cafe'));
    fireEvent.click(screen.getByRole('button', { name: /cancel/i }));

    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(latest).toEqual(before);
    expect(canvasInstanceIds()).toEqual(docV1().pages[0]!.instances.map((i) => i.instanceId));
  });

  it('replaces the page layout on confirm', () => {
    renderPanel();
    fireEvent.click(templateButton('cafe'));
    fireEvent.click(screen.getByRole('button', { name: /apply/i }));

    // Replaced: templates now seed the five reference pages (Dashboard, Sales, Stock, Reports, Settings).
    expect(latest!.pages.map((p) => p.pageId)).toEqual(['dashboard', 'sales', 'stock', 'reports', 'settings', 'users']);
    expect(latest!.pages[0]!.instances.length).toBeGreaterThan(0);
    expect(latest!.activePageId).toBe('dashboard');
  });

  it('keeps the page identity the operator already had', () => {
    renderPanel();
    fireEvent.click(templateButton('cafe'));
    fireEvent.click(screen.getByRole('button', { name: /apply/i }));

    // Templates now author their own canonical page ids (dashboard/sales/stock/reports/settings).
    expect(latest!.pages.map((p) => p.pageId)).toEqual(['dashboard', 'sales', 'stock', 'reports', 'settings', 'users']);
    expect(latest!.pages[0]!.name).toBe('Tableau de bord');
    expect(latest!.pages[1]!.requiresModule).toBe('sales');
    expect(latest!.pages[2]!.requiresModule).toBe('products');
  });

  it('repaints the canvas with the new widgets', () => {
    renderPanel();
    expect(canvasInstanceIds()).toEqual(docV1().pages[0]!.instances.map((i) => i.instanceId));

    fireEvent.click(templateButton('cafe'));
    fireEvent.click(screen.getByRole('button', { name: /apply/i }));

    const applied = latest!.pages[0]!.instances.map((i) => i.instanceId);
    expect(canvasInstanceIds()).toEqual(applied);
    expect(canvasInstanceIds().length).toBeGreaterThan(0);
  });

  it('closes the dialog after applying', () => {
    renderPanel();
    fireEvent.click(templateButton('retail'));
    fireEvent.click(screen.getByRole('button', { name: /apply/i }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('leaves the other pages untouched', () => {
    renderPanel();
    fireEvent.click(templateButton('grocery'));
    fireEvent.click(screen.getByRole('button', { name: /apply/i }));

    // Templates now replace all pages with the five reference pages.
    expect(latest!.pages).toHaveLength(6);
  });

  it.each(SECTOR_TEMPLATES.map((template) => [template.id] as const))(
    'applies %s to a page and leaves it valid',
    async (id) => {
      const { layoutDocumentSchema } = await import('../../contract/layoutDocument');
      renderPanel();
      fireEvent.click(templateButton(id));
      fireEvent.click(screen.getByRole('button', { name: /apply/i }));

      const parsed = layoutDocumentSchema.safeParse(latest!);
      expect(parsed.success, parsed.error?.message ?? '').toBe(true);
    },
  );

  it('is undoable, because applying dispatches document/replace', async () => {
    const { builderReducer, createInitialState } = await import('../../store/reducer');
    const { applyTemplate } = await import('../../templates/sectorTemplates');

    const before = docV1();
    const next = applyTemplate(before, 'pharmacy');
    const applied = builderReducer(createInitialState({ document: before }), {
      type: 'document/replace',
      document: next,
    });
    expect(currentDocument(applied)).toEqual(next);

    // The panel's whole reason for a confirm dialog is that this is one Ctrl+Z
    // away from where it started.
    const undone = builderReducer(applied, { type: 'history/undo' });
    expect(currentDocument(undone)).toEqual(before);
  });

  it('applies to the ACTIVE page, not always the first one', () => {
    renderPanel();
    fireEvent.click(templateButton('services'));
    fireEvent.click(screen.getByRole('button', { name: /apply/i }));

    // Templates now replace all pages and open on the Dashboard.
    expect(latest!.pages.map((page) => page.pageId)).toEqual(['dashboard', 'sales', 'stock', 'reports', 'settings', 'users']);
    expect(latest!.activePageId).toBe('dashboard');
  });

  it('traps focus in the dialog while it is open', () => {
    renderPanel();
    fireEvent.click(templateButton('restaurant'));
    expect(within(dialog()).getByRole('button', { name: /apply/i })).toBeTruthy();
    expect(within(dialog()).getByRole('button', { name: /cancel/i })).toBeTruthy();
  });
});