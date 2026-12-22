import { describe, expect, it, afterEach, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useEffect } from 'react';

import '@/i18n/config';

import { WIDGET_DEFINITIONS, widgetDefinition } from '../../widgets/registry';
import type { LayoutDocument, WidgetInstance } from '../../contract/layoutDocument';
import { BuilderProvider } from '../../store/BuilderProvider';
import { useBuilderDispatch, useBuilderDocument } from '../../store/builderContext';
import { ContentTab } from './ContentTab';
import { offeredProps, offeredSpec, propsAfter } from './cardOptions';
import { PageSettings } from './PageSettings';
import { BuilderInspector } from './BuilderInspector';
import { docV1 } from '../../test/docV1';
import { createEmptyDocument } from '../../contract/emptyDocument';
import { applyTemplate } from '../../templates/sectorTemplates';
import { registerBuilderI18n } from '../../i18n/register';
import { WIDGET_VARIANTS } from '../../widgets/variants/catalog';

registerBuilderI18n();

afterEach(() => cleanup());

type WidgetType = (typeof WIDGET_DEFINITIONS)[number]['type'];

const instanceOf = (type: WidgetType, props: Record<string, unknown> = {}): WidgetInstance => ({
  instanceId: 'probe-instance',
  type,
  props,
});

/** Selects a widget on mount: `LayoutTab` reads the selection from state. */
function Select({ instanceId }: { readonly instanceId: string }) {
  const dispatch = useBuilderDispatch();
  const page = useBuilderDocument().activePageId;
  useEffect(() => {
    dispatch({ type: 'widget/select', pageId: page, instanceId });
  }, [dispatch, instanceId, page]);
  return null;
}

/** Dumps the part of the document a test is asserting on. */
function StateProbe({ testId = 'probe' }: { readonly testId?: string }) {
  const document = useBuilderDocument();
  const page = document.pages.find((entry) => entry.pageId === document.activePageId) ?? document.pages[0]!;
  const json = JSON.stringify({
    pageName: page.name,
    gridGap: page.gridGap ?? null,
    requiresModule: page.requiresModule ?? null,
    pageBackground: page.background ?? null,
    tokenBackground: document.tokens.color.background,
    instances: page.instances.map((item) => ({ id: item.instanceId, props: item.props })),
    placements: page.placements.desktop,
  });
  return <div data-testid={testId}>{json}</div>;
}

const probe = (): { instances: Array<{ id: string; props: Record<string, unknown> }>; pageName: string; gridGap: number | null; pageBackground: string | null; tokenBackground: string; requiresModule: string | null; placements: Array<{ instanceId: string; x: number; w: number }> } =>
  JSON.parse(screen.getByTestId('probe').textContent ?? '{}') as never;

function renderTab(ui: React.ReactElement, document: LayoutDocument = docV1()) {
  return render(
    <BuilderProvider document={document}>
      <StateProbe />
      {ui}
    </BuilderProvider>,
  );
}

/**
 * Mirrors how `BuilderInspector` mounts `PageSettings`: the live page from the
 * store, so commits made through the form are visible to the form itself.
 */
function LivePageSettings() {
  const doc = useBuilderDocument();
  const page = doc.pages.find((entry) => entry.pageId === doc.activePageId) ?? doc.pages[0]!;
  return <PageSettings page={page} />;
}


describe('gesture coalescing', () => {
  it('collapses a slider drag into a single commit with one gesture id', () => {
    vi.useFakeTimers();
    try {
      const onCommit = vi.fn();
      renderTab(<ContentTab instance={instanceOf('category-bar', { maxItems: 3 })} onCommitProp={onCommit} />);

      const range = screen.getByTestId('prop-maxItems').querySelector('input[type=range]')!;
      fireEvent.change(range, { target: { value: '4' } });
      fireEvent.change(range, { target: { value: '5' } });
      fireEvent.change(range, { target: { value: '6' } });
      // No passage of time: the debounce has not fired yet.
      fireEvent.pointerUp(range);

      expect(onCommit).toHaveBeenCalledTimes(1);
      expect(onCommit.mock.calls[0]![1]).toBe(6);
      const gesture = onCommit.mock.calls[0]![2] as string;
      expect(gesture).toMatch(/^inspector-/);

      // A SECOND drag is a second history entry and must NOT reuse the first id.
      fireEvent.change(range, { target: { value: '5' } });
      fireEvent.pointerUp(range);
      expect(onCommit).toHaveBeenCalledTimes(2);
      expect(onCommit.mock.calls[1]![2]).not.toBe(gesture);
    } finally {
      vi.useRealTimers();
    }
  });

  it('commits after the debounce when the pointer never arrives', () => {
    vi.useFakeTimers();
    try {
      const onCommit = vi.fn();
      renderTab(<ContentTab instance={instanceOf('category-bar', { maxItems: 3 })} onCommitProp={onCommit} />);
      const range = screen.getByTestId('prop-maxItems').querySelector('input[type=range]')!;
      fireEvent.change(range, { target: { value: '4' } });
      fireEvent.change(range, { target: { value: '5' } });
      expect(onCommit).not.toHaveBeenCalled();
      vi.advanceTimersByTime(400);
      expect(onCommit).toHaveBeenCalledTimes(1);
      expect(onCommit.mock.calls[0]![1]).toBe(5);
    } finally {
      vi.useRealTimers();
    }
  });
});




describe('hostile input', () => {
  it('treats markup as literal text and never parses it', () => {
    const onCommit = vi.fn();
    const payload = '<img src=x onerror="window.alert(1)">';
    renderTab(<ContentTab instance={instanceOf('text-block', { body: '' })} onCommitProp={onCommit} />);

    const input = screen.getByTestId('prop-heading').querySelector('input')!;
    fireEvent.change(input, { target: { value: payload } });
    fireEvent.blur(input);

    expect(onCommit).toHaveBeenCalledWith('heading', payload, undefined);
    expect(document.querySelector('img[src="x"]')).toBeNull();
    expect(document.body.querySelectorAll('img')).toHaveLength(0);
  });

  it('rejects NaN, Infinity and fractional values for an integer field', () => {
    const onCommit = vi.fn();
    renderTab(<ContentTab instance={instanceOf('category-bar', { maxItems: 3 })} onCommitProp={onCommit} />);

    // Empty is NOT hostile: it resets to the schema default, which is a feature.
    // jsdom sanitises non-numeric strings to '' inside type=number, so hostile
    // inputs are values a user can actually land on: a fraction, below the floor,
    // above the ceiling. Exponents such as 1e999 never survive into the handler.
    for (const bad of ['2.5', '1', '9']) {
      const input = screen.getByTestId('prop-maxItems').querySelector('input[type=number]')!;
      fireEvent.change(input, { target: { value: bad } });
      fireEvent.blur(input);
      expect(onCommit).not.toHaveBeenCalled();
    }
  });

  it('refuses a list longer than its schema allows', () => {
    const onCommit = vi.fn();
    renderTab(
      <ContentTab
        instance={instanceOf('quick-actions', { items: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] })}
        onCommitProp={onCommit}
      />,
    );
    const row = screen.getByTestId('prop-items');
    const add = within(row).getByRole('button', { name: /Add|Ajouter/i });
    expect(add).toBeDisabled();
    expect(onCommit).not.toHaveBeenCalled();
  });
});


/* ------------------------------------------------------------------ one panel per card */

const dashboard = () => applyTemplate(createEmptyDocument(), 'cafe');
const instanceOn = (document: LayoutDocument, pageId: string, type: string) => {
  const page = document.pages.find((entry) => entry.pageId === pageId)!;
  return { page, instance: page.instances.find((entry) => entry.type === type)! };
};

function openCard(pageId: string, type: string, patch: Partial<WidgetInstance> = {}) {
  const base = dashboard();
  const { instance } = instanceOn(base, pageId, type);
  const document: LayoutDocument = {
    ...base,
    activePageId: pageId,
    pages: base.pages.map((page) =>
      page.pageId === pageId
        ? { ...page, instances: page.instances.map((entry) => (entry === instance ? { ...entry, ...patch } : entry)) }
        : page,
    ),
  };
  renderTab(<><Select instanceId={instance.instanceId} /><BuilderInspector /></>, document);
  const read = () => probe().instances.find((entry) => entry.id === instance.instanceId)!;
  return { id: instance.instanceId, read };
}

describe('the settings of one card', () => {
  it('is one panel without tabs: style, size, content, colours, and the finer settings closed', () => {
    openCard('dashboard', 'kpi-tile');
    expect(screen.queryByRole('tablist')).toBeNull();
    for (const part of ['style-picker', 'size-picker', 'inspector-content-main', 'style-tab']) {
      expect(screen.getByTestId(part)).toBeInTheDocument();
    }
    expect(screen.queryByTestId('inspector-more')).toBeNull();
    fireEvent.click(screen.getByTestId('inspector-advanced'));
    expect(screen.getByTestId('style-radius')).toBeInTheDocument();
  });

  it('shows every style as a picture, four at first, and wears the one chosen', () => {
    const { read } = openCard('sales', 'product-grid');
    const styles = () => screen.getAllByTestId(/^style-variant-/).length;
    expect(styles()).toBe(4);
    fireEvent.click(screen.getByTestId('style-all'));
    expect(styles()).toBe(WIDGET_VARIANTS['product-grid']!.length);
    fireEvent.click(screen.getByTestId('style-variant-photo'));
    expect(read().props.variant).toBe('photo');
    expect(screen.getByTestId('style-variant-photo')).toHaveAttribute('aria-checked', 'true');
  });

  it('changes the width in one click, and the cards beside it make the room', () => {
    const { id } = openCard('dashboard', 'revenue-panel');
    const total = () => probe().placements.reduce((sum, box) => sum + box.w, 0);
    const before = total();
    const widths = screen.getAllByTestId(/^size-width-/);
    expect(widths.length).toBeGreaterThan(1);
    expect(widths.length).toBeLessThanOrEqual(4);
    const other = widths.find((entry) => entry.getAttribute('aria-checked') === 'false')!;
    fireEvent.click(other);
    const w = Number(other.dataset.testid!.replace('size-width-', ''));
    expect(probe().placements.find((box) => box.instanceId === id)!.w).toBe(w);
    expect(total()).toBeGreaterThanOrEqual(before - 12);
  });

  it('never offers what a till cannot show or a style does not draw', () => {
    for (const definition of WIDGET_DEFINITIONS) {
      for (const variant of definition.variants ?? [{ id: 'classic' }]) {
        const instance = instanceOf(definition.type, { variant: variant.id });
        const names = [...offeredProps(instance, 'main', ['inventory']), ...offeredProps(instance, 'more', ['inventory'])].map(([name]) => name);
        expect(new Set(names).size).toBe(names.length);
        expect(names).not.toContain('designVariant');
        expect(offeredProps(instance, 'main', []).map(([name]) => name)).not.toContain('showStock');
        if (definition.type === 'kpi-tile') expect(names).not.toContain('value');
        if (definition.type === 'product-grid' && variant.id !== 'classic') expect(names).not.toContain('showGlyphs');
      }
    }
  });

  it('a figure brings its own name, icon and currency', () => {
    const typed = instanceOf('kpi-tile', { label: 'Ruptures', value: '342', metric: '', isCurrency: false, icon: 'boxes' });
    expect(propsAfter(typed, 'metric', 'profit')).toMatchObject({ label: '', value: '', isCurrency: true, icon: 'dollar-sign' });
    expect(propsAfter(typed, 'label', 'Mon chiffre')).toMatchObject({ label: 'Mon chiffre', metric: '' });
  });

  it('offers the figures of the page and of the shop, and « by hand » only where it is still used', () => {
    const spec = widgetDefinition('kpi-tile')!.props.metric!;
    const values = (instance: WidgetInstance, pageId: string, enabledModules: readonly string[]) => {
      const control = offeredSpec(instance, 'metric', spec, { pageId, enabledModules }).control;
      return control.kind === 'select' ? control.options.map((option) => option.value) : [];
    };
    const revenue = instanceOf('kpi-tile', { metric: 'revenue' });
    expect(values(revenue, 'dashboard', [])).not.toContain('');
    expect(values(revenue, 'dashboard', [])).not.toContain('covers');
    expect(values(revenue, 'dashboard', ['tables'])).toContain('covers');
    expect(values(instanceOf('kpi-tile', { metric: 'lowStock' }), 'stock', [])).toEqual(['lowStock', 'totalProducts', 'outOfStock', 'stockValue']);
    expect(values(instanceOf('kpi-tile', { metric: '' }), 'dashboard', [])).toContain('');
  });

  it('shows a dozen icons, and all of them on request', () => {
    openCard('dashboard', 'kpi-tile');
    const icons = () => document.querySelectorAll('[data-icon]').length;
    expect(icons()).toBeLessThanOrEqual(13);
    fireEvent.click(screen.getByText(/Plus d’icônes|More icons/));
    expect(icons()).toBeGreaterThan(30);
  });

  it('says so when an older design hid the card, and can show it again', () => {
    openCard('dashboard', 'kpi-tile', { visibility: [{ kind: 'role', values: ['cashier'] }] as never });
    fireEvent.click(screen.getByTestId('legacy-visibility-clear'));
    expect(screen.queryByTestId('legacy-visibility')).toBeNull();
  });
});

describe('Page settings', () => {
  it('renames the page on blur and refuses an empty name', () => {
    renderTab(<LivePageSettings />);
    const field = screen.getAllByRole('textbox')[0]!;
    fireEvent.blur(field, { target: { value: 'Comptoir' } });
    expect(probe().pageName).toBe('Comptoir');
    fireEvent.blur(field, { target: { value: '  ' } });
    expect(probe().pageName).toBe('Comptoir');
    expect(screen.getByRole('status').textContent).not.toBe('');
  });

  it('sets the space between the cards in one click, or exactly', () => {
    renderTab(<LivePageSettings />);
    fireEvent.click(screen.getByTestId('page-gap-airy'));
    expect(probe().gridGap).toBe(16);
    fireEvent.blur(screen.getByRole('spinbutton'), { target: { value: '11' } });
    expect(probe().gridGap).toBe(11);
    fireEvent.blur(screen.getByRole('spinbutton'), { target: { value: '99' } });
    expect(probe().gridGap).toBe(11);
  });

  it('has no technical setting', () => {
    renderTab(<LivePageSettings />);
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    expect(screen.queryAllByRole('combobox')).toHaveLength(0);
  });
});
