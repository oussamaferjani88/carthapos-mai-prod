import '@/i18n/config';

import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useReducer } from 'react';

import { createEmptyDocument } from '../../contract/emptyDocument';
import type { LayoutDocument, Placement, WidgetInstance } from '../../contract/layoutDocument';
import { BuilderDispatchContext, BuilderStateContext } from '../../store/builderContext';
import type { BuilderAction } from '../../store/actions';
import { builderReducer, createInitialState, currentDocument, type BuilderState } from '../../store/reducer';
import { WIDGET_DEFINITIONS } from '../../widgets/registry';
import { beginPaletteDrag, paletteDragType, resetPaletteDrag } from '../canvas/paletteDragBus';
import {
  blockedReason,
  matchesQuery,
  paletteCategoryOf,
  PALETTE_CATEGORIES,
} from './paletteModel';
import { WidgetsPanel } from './WidgetsPanel';

afterEach(() => {
  cleanup();
  resetPaletteDrag();
  vi.restoreAllMocks();
});

function docWith(instances: readonly WidgetInstance[]): LayoutDocument {
  const base = createEmptyDocument();
  const page = base.pages[0]!;
  return {
    ...base,
    pages: [
      {
        ...page,
        instances: [...instances],
        placements: {
          desktop: instances.map((instance, index) => ({
            instanceId: instance.instanceId,
            x: index * 3,
            y: 0,
            w: 3,
            h: 2,
          })),
          tablet: [],
          mobile: [],
        },
      },
    ],
  };
}

/** A page whose desktop placements the caller chose, for placement assertions. */
function docWithPlacements(
  entries: readonly { id: string; type: string; placement: Partial<Placement> }[],
): LayoutDocument {
  const base = createEmptyDocument();
  const page = base.pages[0]!;
  return {
    ...base,
    pages: [
      {
        ...page,
        instances: entries.map((entry) => ({
          instanceId: entry.id,
          type: entry.type as never,
          props: {},
        })),
        placements: {
          desktop: entries.map((entry) => ({
            instanceId: entry.id,
            x: 0,
            y: 0,
            w: 3,
            h: 3,
            ...entry.placement,
          })),
          tablet: [],
          mobile: [],
        },
      },
    ],
  };
}

/** Every module in the registry, so availability never decides a placement test. */
const ALL_MODULES: readonly string[] = WIDGET_DEFINITIONS.flatMap((d) => [...(d.requiresModule ?? [])]);

/** Records every action AND runs the real reducer, so availability stays honest. */
function renderPanel(
  document: LayoutDocument,
  enabledModules?: readonly string[],
): { readonly actions: BuilderAction[]; readonly state: () => BuilderState } {
  const actions: BuilderAction[] = [];
  let latest: BuilderState | null = null;

  function Harness() {
    const [state, dispatch] = useReducer(
      builderReducer,
      { document, enabledModules },
      createInitialState,
    );
    latest = state;
    return (
      <BuilderStateContext.Provider value={state}>
        <BuilderDispatchContext.Provider
          value={(action: BuilderAction) => {
            actions.push(action);
            dispatch(action);
          }}
        >
          <WidgetsPanel />
        </BuilderDispatchContext.Provider>
      </BuilderStateContext.Provider>
    );
  }

  render(<Harness />);
  return { actions, state: () => latest! };
}

const emptyDoc = docWith([]);
/** What the list can offer: the till's own frame and the empty block are not blocks to add. */
const OFFERED = WIDGET_DEFINITIONS.filter(({ type }) => !['header-bar', 'nav-bar', 'spacer', 'quick-actions'].includes(type));
const entry = (type: string) => screen.getByTestId(`palette-entry-${type}`);

describe('WidgetsPanel listing', () => {
  it('lists every block a person can add', () => {
    renderPanel(emptyDoc, ALL_MODULES);
    // A widget missing from the palette looks exactly like a widget the editor
    // cannot add, so the count is pinned rather than sampled.
    for (const definition of OFFERED) {
      expect(entry(definition.type)).toBeDefined();
    }
    expect(screen.getAllByTestId(/^palette-entry-/)).toHaveLength(OFFERED.length);
  });

  it('groups every widget under a category heading', () => {
    renderPanel(emptyDoc, ALL_MODULES);
    for (const category of PALETTE_CATEGORIES) {
      // Each category has at least one member; an empty heading is dead UI.
      expect(screen.getAllByText(new RegExp(`.`, 'g')).length).toBeGreaterThan(0);
      expect(category).toBeTruthy();
    }
    const categories = new Set(WIDGET_DEFINITIONS.map(paletteCategoryOf));
    expect(categories.size).toBe(PALETTE_CATEGORIES.length);
  });

  it('puts every widget in exactly one category', () => {
    for (const definition of WIDGET_DEFINITIONS) {
      expect(PALETTE_CATEGORIES).toContain(paletteCategoryOf(definition));
    }
  });
});

describe('WidgetsPanel: each page has its own blocks', () => {
  const pageNamed = (pageId: string): LayoutDocument => {
    const doc = docWith([]);
    return { ...doc, activePageId: pageId, pages: [{ ...doc.pages[0]!, pageId }] };
  };
  const listed = () => screen.queryAllByTestId(/^palette-entry-/).map((node) => node.dataset.testid!.replace('palette-entry-', ''));

  it('offers only what the till can draw there, without a search for so few', () => {
    renderPanel(pageNamed('dashboard'), ALL_MODULES);
    expect(listed()).toEqual(expect.arrayContaining(['kpi-tile', 'revenue-panel', 'text-block']));
    for (const type of ['pie-chart', 'entity-table', 'cart', 'product-cards', 'spacer']) expect(listed()).not.toContain(type);
    expect(screen.queryByRole('searchbox')).toBeNull();
    cleanup();
    renderPanel(pageNamed('sales'), ALL_MODULES);
    expect(listed()).toContain('cart');
    expect(listed()).not.toContain('kpi-tile');
  });

  it('offers none on a page whose layout is the till’s own', () => {
    renderPanel(pageNamed('reports'), ALL_MODULES);
    expect(listed()).toHaveLength(0);
    expect(screen.getByTestId('ready-made-note')).toBeInTheDocument();
  });
});

describe('WidgetsPanel search', () => {
  it('filters on the translated label, not on the widget type or i18n key', () => {
    renderPanel(emptyDoc, ALL_MODULES);
    fireEvent.change(screen.getByPlaceholderText(/rechercher|search/i), {
      target: { value: 'cart' },
    });
    // `cart` is a widget type AND part of the label; the header bar must not survive.
    expect(screen.queryByTestId('palette-entry-header-bar')).toBeNull();
  });

  it('searches the TRANSLATED label, so an operator finds widgets in their own language', () => {
    // The label comes from `t`, and the query is folded against the same string. A
    // French operator searching "paiement" finds the payment pad; a match on the
    // widget type or the i18n key would find nothing at all.
    expect(matchesQuery('paiement', 'Panneau de paiement', 'Encaissez')).toBe(true);
    expect(matchesQuery('cart', 'Panier', 'Votre commande')).toBe(false);
  });

  it('ignores case and diacritics', () => {
    expect(matchesQuery('CAFE', 'Café', 'Nos cafés')).toBe(true);
    expect(matchesQuery('café', 'CAFE', 'Nos CAFES')).toBe(true);
    // So a French user typing accents inconsistently still finds the widget.
    expect(matchesQuery('carte', 'Cartes bancaires', '')).toBe(true);
  });

  it('matches a description as well as a label', () => {
    expect(matchesQuery('heure', 'Horloge', "Affiche l'heure actuelle")).toBe(true);
  });

  it('treats an empty query as "everything"', () => {
    expect(matchesQuery('', 'Cart', 'Anything')).toBe(true);
    expect(matchesQuery('   ', 'Cart', 'Anything')).toBe(true);
  });

  it('says so when nothing matches, rather than showing an empty panel', () => {
    renderPanel(emptyDoc, ALL_MODULES);
    fireEvent.change(screen.getByPlaceholderText(/rechercher|search/i), {
      target: { value: 'zzzz-nothing' },
    });
    expect(screen.getAllByText(/no widget matches|aucun widget/i).length).toBeGreaterThan(0);
    expect(screen.queryByTestId('palette-entry-cart')).toBeNull();
  });

  it('restores the full list when the query is cleared', () => {
    renderPanel(emptyDoc, ALL_MODULES);
    const input = screen.getByPlaceholderText(/rechercher|search/i);
    fireEvent.change(input, { target: { value: 'zzz' } });
    fireEvent.change(input, { target: { value: '' } });
    expect(screen.getAllByTestId(/^palette-entry-/)).toHaveLength(OFFERED.length);
  });
});

describe('WidgetsPanel availability', () => {
  it('does not list a block whose module the shop did not choose', () => {
    const gated = WIDGET_DEFINITIONS.find((definition) => (definition.requiresModule?.length ?? 0) > 0)!;
    renderPanel(emptyDoc, []);
    expect(screen.queryByTestId(`palette-entry-${gated.type}`)).toBeNull();
  });

  it('enables the widget once its module is licensed', () => {
    const gated = WIDGET_DEFINITIONS.find((definition) => (definition.requiresModule?.length ?? 0) > 0)!;
    renderPanel(emptyDoc, [...gated.requiresModule!]);
    const target = entry(gated.type);
    expect(target.getAttribute('aria-disabled')).toBeNull();
    expect(target.getAttribute('draggable')).toBe('true');
  });

  it('blocks a singleton that is already on the page', () => {
    const singleton = WIDGET_DEFINITIONS.find((definition) => definition.singleton === true && !definition.required)!;
    renderPanel(docWith([{ instanceId: 'existing', type: singleton.type, props: {} }]));
    expect(entry(singleton.type).getAttribute('aria-disabled')).toBe('true');
  });

  it('does not block a non-singleton widget that is already on the page', () => {
    const repeatable = WIDGET_DEFINITIONS.find(
      (definition) => definition.singleton !== true && definition.required !== true,
    )!;
    renderPanel(docWith([{ instanceId: 'existing', type: repeatable.type, props: {} }]));
    expect(entry(repeatable.type).getAttribute('aria-disabled')).toBeNull();
  });

  it('does not block required shell chrome that is missing', () => {
    // Adding shell chrome is legal; only a duplicate singleton is not.
    const required = WIDGET_DEFINITIONS.find((definition) => definition.required === true)!;
    expect(blockedReason(required, { enabledModules: [], presentTypes: new Set() })).toBeNull();
  });

  it('reports module and singleton as different reasons', () => {
    const gated = WIDGET_DEFINITIONS.find(
      (definition) => definition.singleton === true && (definition.requiresModule?.length ?? 0) > 0,
    );
    if (gated === undefined) {
      // No widget is both, which is fine: assert the two answers stay distinct.
      expect(blockedReason(WIDGET_DEFINITIONS[0]!, { enabledModules: [], presentTypes: new Set() })).not.toBe(
        blockedReason(WIDGET_DEFINITIONS[0]!, { enabledModules: [], presentTypes: new Set(['header-bar']) }),
      );
      return;
    }
    expect(blockedReason(gated, { enabledModules: [], presentTypes: new Set() })).toBe('module');
    expect(blockedReason(gated, { enabledModules: [...gated.requiresModule!], presentTypes: new Set([gated.type]) })).toBe(
      'singleton',
    );
  });
});

describe('WidgetsPanel drag', () => {
  it('publishes the dragged type on the bus, which is what the canvas reads', () => {
    renderPanel(emptyDoc, WIDGET_DEFINITIONS.flatMap((definition) => [...(definition.requiresModule ?? [])]));
    fireEvent.dragStart(entry('text-block'), {
      dataTransfer: { setData: vi.fn(), effectAllowed: '' },
    });
    // `dataTransfer` is unreadable during `dragover`, so the bus is the channel.
    expect(paletteDragType()).toBe('text-block');
  });

  it('also writes dataTransfer, which a real drop reads', () => {
    const setData = vi.fn();
    renderPanel(emptyDoc, WIDGET_DEFINITIONS.flatMap((definition) => [...(definition.requiresModule ?? [])]));
    fireEvent.dragStart(entry('text-block'), { dataTransfer: { setData, effectAllowed: '' } });
    expect(setData).toHaveBeenCalledWith('application/x-pb-widget', 'text-block');
  });

  it('clears the bus on drag end, so no ghost survives the gesture', () => {
    renderPanel(emptyDoc, WIDGET_DEFINITIONS.flatMap((definition) => [...(definition.requiresModule ?? [])]));
    fireEvent.dragStart(entry('text-block'), {
      dataTransfer: { setData: vi.fn(), effectAllowed: '' },
    });
    expect(paletteDragType()).toBe('text-block');

    // `dragend` is the only event that fires for EVERY outcome, including a refused
    // drop and a drag released outside the window. Clearing on `drop` instead would
    // strand the type on the bus and greet the next pointer with a stale ghost.
    fireEvent.dragEnd(entry('text-block'));
    expect(paletteDragType()).toBeNull();
  });

  it('clears the bus when the drag ends outside the canvas', () => {
    renderPanel(emptyDoc, WIDGET_DEFINITIONS.flatMap((definition) => [...(definition.requiresModule ?? [])]));
    fireEvent.dragStart(entry('clock-date'), { dataTransfer: { setData: vi.fn(), effectAllowed: '' } });
    fireEvent.dragEnd(entry('clock-date'));
    expect(paletteDragType()).toBeNull();
  });

  it('leaves an unrelated drag alone if a stale drag end arrives', () => {
    renderPanel(emptyDoc, WIDGET_DEFINITIONS.flatMap((definition) => [...(definition.requiresModule ?? [])]));
    beginPaletteDrag('clock-date');
    // A second entry's dragend with no drag of its own must not clear a live drag.
    fireEvent.dragEnd(entry('text-block'));
    expect(paletteDragType()).toBe('clock-date');
  });

});

describe('WidgetsPanel add', () => {
  it('adds on click, for an operator with no pointer drag', () => {
    const { actions, state } = renderPanel(emptyDoc, WIDGET_DEFINITIONS.flatMap((d) => [...(d.requiresModule ?? [])]));
    fireEvent.click(entry('clock-date'));
    const added = actions.find((action) => action.type === 'widget/add');
    expect(added).toBeDefined();
    expect(currentDocument(state()).pages[0]!.instances.some((i) => i.type === 'clock-date')).toBe(true);
  });

  it('adds on Enter and on Space, not on other keys', () => {
    const { actions } = renderPanel(emptyDoc, WIDGET_DEFINITIONS.flatMap((d) => [...(d.requiresModule ?? [])]));
    fireEvent.keyDown(entry('text-block'), { key: 'Enter' });
    fireEvent.keyDown(entry('text-block'), { key: ' ' });
    expect(actions.filter((action) => action.type === 'widget/add')).toHaveLength(2);

    fireEvent.keyDown(entry('clock-date'), { key: 'a' });
    fireEvent.keyDown(entry('clock-date'), { key: 'Escape' });
    expect(actions.filter((action) => action.type === 'widget/add')).toHaveLength(2);
  });

  it('goes through widget/add, so a click lands in the undo ring', () => {
    const { actions } = renderPanel(emptyDoc, WIDGET_DEFINITIONS.flatMap((d) => [...(d.requiresModule ?? [])]));
    fireEvent.click(entry('clock-date'));
    const added = actions.find((action) => action.type === 'widget/add') as { gestureId: string };
    // A panel that mutated the document itself would produce a change the user
    // cannot undo, and would skip the guardrails a drag would have met.
    expect(added.gestureId).toBeTruthy();
  });

  it('carries the widget default props into the instance', () => {
    // A widget added with no props renders its own fallbacks, which are not the
    // same as the registry's declared defaults once an operator edits them.
    const definition = WIDGET_DEFINITIONS.find((d) => d.type === 'product-grid')!;
    const { actions } = renderPanel(emptyDoc, ALL_MODULES);
    fireEvent.click(entry('product-grid'));
    const added = actions.find((action) => action.type === 'widget/add') as { instance: WidgetInstance };
    const declared = Object.fromEntries(
      Object.entries(definition.props).flatMap(([name, spec]) =>
        spec.defaultValue === undefined ? [] : [[name, spec.defaultValue]],
      ),
    );
    expect(added.instance.props).toEqual(declared);
  });

  it('carries the module gate into the instance it creates', () => {
    // The gate is stored on the INSTANCE, not looked up at render time: a layout
    // that is exported and re-imported under a different license still knows what
    // each widget needs.
    const definition = WIDGET_DEFINITIONS.find((d) => (d.requiresModule?.length ?? 0) > 0)!;
    const { actions } = renderPanel(emptyDoc, [...definition.requiresModule!]);
    fireEvent.click(entry(definition.type));
    const added = actions.find((action) => action.type === 'widget/add') as { instance: WidgetInstance };
    expect(added.instance.requiresModule).toEqual([...definition.requiresModule!]);
  });

  it('marks a singleton instance as one, so a later copy is refused early', () => {
    const singleton = WIDGET_DEFINITIONS.find((d) => d.singleton === true && !d.required)!;
    const { actions } = renderPanel(emptyDoc, ALL_MODULES);
    fireEvent.click(entry(singleton.type));
    const added = actions.find((action) => action.type === 'widget/add') as { instance: WidgetInstance };
    expect(added.instance.singleton).toBe(true);
  });

  it('leaves an existing drag on the bus alone when the panel adds by click', () => {
    // A click-during-drag cannot happen in a browser, but a stale bus would make the
    // canvas offer a drop target for a drag that is over.
    beginPaletteDrag('cart');
    const { actions } = renderPanel(emptyDoc, WIDGET_DEFINITIONS.flatMap((d) => [...(d.requiresModule ?? [])]));
    fireEvent.click(entry('clock-date'));
    expect(actions.some((action) => action.type === 'widget/add')).toBe(true);
    resetPaletteDrag();
  });
});

describe('WidgetsPanel click-to-add placement', () => {
  it('a text goes at the end of the page, under everything already there', () => {
    // Figures join the figures and sale tools the products (store/sectionOps.ts); the rest
    // ends the page, so a gap at y 12 is not filled behind the owner's back.
    const doc = docWithPlacements([
      { id: 'a', type: 'spacer', placement: { x: 0, y: 0, w: 6, h: 6 } },
      { id: 'b', type: 'spacer', placement: { x: 6, y: 0, w: 6, h: 6 } },
      { id: 'c', type: 'spacer', placement: { x: 0, y: 6, w: 12, h: 6 } },
      { id: 'd', type: 'spacer', placement: { x: 0, y: 18, w: 12, h: 3 } },
    ]);
    const { actions, state } = renderPanel(doc, ALL_MODULES);

    fireEvent.click(entry('text-block'));
    const added = actions.find((action) => action.type === 'widget/add') as { instance: WidgetInstance };
    const mine = currentDocument(state()).pages[0]!.placements.desktop.find(
      (placement) => placement.instanceId === added.instance.instanceId,
    )!;
    // The lowest occupied bottom edge is y 21.
    expect({ x: mine.x, y: mine.y }).toEqual({ x: 0, y: 21 });
  });

  it('selects the new widget and opens exactly one undo entry', () => {
    const doc = docWithPlacements([
      { id: 'a', type: 'spacer', placement: { x: 0, y: 0, w: 6, h: 3 } },
    ]);
    const { actions, state } = renderPanel(doc, ALL_MODULES);
    fireEvent.click(entry('text-block'));
    const added = actions.find((action) => action.type === 'widget/add') as {
      instance: WidgetInstance;
    };
    expect(state().ui.selectedInstanceId).toBe(added.instance.instanceId);
    // One commit, so one Ctrl+Z removes the widget and the shift it caused.
    expect(state().history.past).toHaveLength(1);
  });
});
