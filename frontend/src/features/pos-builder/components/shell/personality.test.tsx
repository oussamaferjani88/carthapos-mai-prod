import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { useEffect, type ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import i18next from 'i18next';

import '@/i18n/config';

import { PosBuilderShell } from './PosBuilder';
import { PANEL_DRAWER_BREAKPOINT_PX } from './useIsWideViewport';
import { welcomeStorageKey } from './welcomeStorage';
import { BuilderProvider } from '../../store/BuilderProvider';
import { useBuilderDispatch, useBuilderDocument, useBuilderState } from '../../store/builderContext';
import { currentDocument, type BuilderState } from '../../store/reducer';
import { usePreviewMode } from '../../store/selectors';
import { useCanvasShortcuts } from '../canvas/useCanvasShortcuts';
import { MIN_ZOOM } from '../../store/actions';
import { computeFitZoom } from '../../hooks/fitCalc';
import { PRESET_SIZES } from '../device/presets';
import { docV1 } from '../../test/docV1';
import { THEME_PRESETS, applyPreset } from '../../templates/themePresets';
import { ThemeGallery } from '../panels/ThemeGallery';
import { ModelThemePanel } from '../panels/ModelThemePanel';
import { ColorSwatches } from '../panels/ColorSwatches';
import { LogoColorButton } from '../panels/LogoColorButton';
import { StyleControls } from '../panels/StyleControls';
import { WidgetsPanel } from '../panels/WidgetsPanel';
import { SelectionToolbar } from '../canvas/SelectionToolbar';
import { placeToolbar } from '../canvas/selectionToolbarPlacement';
import { WIDGET_DEFINITIONS } from '../../widgets/registry';

// Heavy render tests. Alone each takes ~1.5s or less, but the first
// render in a worker pays the cold module transform, which on the full parallel
// builder run can pass the 5s default; the timeout covers that cold start.
vi.setConfig({ testTimeout: 20_000 });

/**
 * The personality pass: themes, logo colour, swatches, style segments, the
 * floating selection toolbar, the tile palette, the command palette, the zoom
 * floor and the welcome card.
 */

const tr = (key: string, options?: Record<string, unknown>) => i18next.t(`posBuilder:${key}`, options);

let latest: BuilderState | null = null;
let dispatchRef: ((action: Parameters<ReturnType<typeof useBuilderDispatch>>[0]) => void) | null = null;
function Probe() {
  latest = useBuilderState();
  const dispatch = useBuilderDispatch();
  const pageId = useBuilderDocument().activePageId;
  useEffect(() => {
    dispatchRef = dispatch;
  }, [dispatch, pageId]);
  return null;
}
const state = () => latest!;

function Shortcuts() {
  useCanvasShortcuts();
  return null;
}

function withProvider(children: ReactNode, document = docV1(), enabledModules?: readonly string[]) {
  return render(
    <MemoryRouter>
      <BuilderProvider document={document} enabledModules={enabledModules}>
        <Probe />
        {children}
      </BuilderProvider>
    </MemoryRouter>,
  );
}

const pageId = () => docV1().activePageId;
const select = (instanceId: string | null) =>
  act(() => dispatchRef!({ type: 'widget/select', pageId: pageId(), instanceId }));

function stubMatchMedia(matches: boolean | ((query: string) => boolean)) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: typeof matches === 'function' ? matches(query) : matches,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => true,
    onchange: null,
  })) as unknown as typeof window.matchMedia;
}

beforeAll(() => {
  // cmdk scrolls the active item into view; jsdom has no layout.
  Element.prototype.scrollIntoView = Element.prototype.scrollIntoView ?? (() => undefined);
});
beforeEach(() => {
  stubMatchMedia(true);
  window.localStorage.clear();
});
afterEach(() => {
  cleanup();
  latest = null;
});

describe('Themes gallery', () => {
  it('draws twelve themes', () => {
    withProvider(<ThemeGallery />);
    expect(THEME_PRESETS).toHaveLength(12);
    expect(screen.getAllByRole('option')).toHaveLength(12);
  });

  it('previews on hover as UI-only state: not dirty, no history, cleared on leave', () => {
    withProvider(<ThemeGallery />);
    const preset = THEME_PRESETS[3]!;
    fireEvent.mouseEnter(screen.getByTestId(`theme-card-${preset.id}`));
    expect(state().ui.previewTokens?.color.primary).toBe(applyPreset(docV1().tokens, preset).color.primary);
    expect(state().ui.dirty).toBe(false);
    expect(state().history.past).toHaveLength(0);
    fireEvent.mouseLeave(screen.getByTestId(`theme-card-${preset.id}`));
    expect(state().ui.previewTokens).toBeNull();
  });

  it('clears the preview on blur and on Escape', () => {
    withProvider(<ThemeGallery />);
    const card = screen.getByTestId(`theme-card-${THEME_PRESETS[1]!.id}`);
    fireEvent.focus(card);
    expect(state().ui.previewTokens).not.toBeNull();
    fireEvent.keyDown(card, { key: 'Escape' });
    expect(state().ui.previewTokens).toBeNull();
    fireEvent.focus(card);
    fireEvent.blur(card);
    expect(state().ui.previewTokens).toBeNull();
  });

  it('applies on click as exactly one undo entry, and checks the applied card', () => {
    withProvider(<ThemeGallery />);
    const preset = THEME_PRESETS[7]!;
    fireEvent.click(screen.getByTestId(`theme-card-${preset.id}`));
    expect(state().history.past).toHaveLength(1);
    expect(state().ui.previewTokens).toBeNull();
    expect(screen.getByTestId(`theme-check-${preset.id}`)).toBeInTheDocument();
    expect(screen.getByTestId(`theme-card-${preset.id}`)).toHaveAttribute('aria-selected', 'true');
    act(() => dispatchRef!({ type: 'history/undo' }));
    expect(state().history.past).toHaveLength(0);
  });

  it('moves with the arrow keys and applies with Enter', () => {
    withProvider(<ThemeGallery />);
    const first = screen.getByTestId(`theme-card-${THEME_PRESETS[0]!.id}`);
    first.focus();
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(screen.getByTestId(`theme-card-${THEME_PRESETS[1]!.id}`));
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(screen.getByTestId(`theme-card-${THEME_PRESETS[3]!.id}`));
    // Native buttons turn Enter into a click.
    fireEvent.click(document.activeElement!);
    expect(state().history.past).toHaveLength(1);
  });
});

describe('Colour swatches', () => {
  it('previews live while open and applies ONE undo entry on close', async () => {
    withProvider(<ColorSwatches />);
    fireEvent.click(screen.getByTestId('swatch-primary'));
    const popover = await screen.findByTestId('swatch-popover-primary');
    fireEvent.click(within(popover).getByTestId('swatch-preset-primary-0F766E'));
    expect(state().ui.previewTokens?.color.primary).toBe('#0F766E');
    fireEvent.change(within(popover).getByTestId('swatch-hex-primary'), { target: { value: '#B91C1C' } });
    expect(state().ui.previewTokens?.color.primary).toBe('#B91C1C');
    expect(state().history.past).toHaveLength(0);

    fireEvent.keyDown(within(popover).getByTestId('swatch-hex-primary'), { key: 'Enter' });
    expect(state().history.past).toHaveLength(1);
    expect(state().ui.previewTokens).toBeNull();
    expect(screen.getByTestId('swatch-primary').textContent).toContain('#B91C1C');
  });

  it('cancels on Escape: no entry, preview cleared', async () => {
    withProvider(<ColorSwatches />);
    fireEvent.click(screen.getByTestId('swatch-accent'));
    const popover = await screen.findByTestId('swatch-popover-accent');
    fireEvent.click(within(popover).getByTestId('swatch-preset-accent-4338CA'));
    fireEvent.keyDown(within(popover).getByTestId('swatch-hex-accent'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByTestId('swatch-popover-accent')).toBeNull());
    expect(state().history.past).toHaveLength(0);
    expect(state().ui.previewTokens).toBeNull();
  });
});

describe('Logo colour button', () => {
  const withLogo = () => {
    const document = docV1();
    document.tokens.business.logo = 'data:image/png;base64,iVBORw0KGgo=';
    return document;
  };

  it('sets the primary colour found in the logo as one undo entry and shows it', async () => {
    const red = new Uint8ClampedArray([...Array(50)].flatMap(() => [200, 30, 40, 255]));
    withProvider(<LogoColorButton sample={async () => red} />, withLogo());
    fireEvent.click(screen.getByTestId('logo-color-button'));
    await screen.findByTestId('logo-color-swatch');
    expect(state().history.past).toHaveLength(1);
    expect(screen.getByRole('status').textContent).toContain('#C81E28');
  });

  it('says so kindly when the logo has no clear colour', async () => {
    const grey = new Uint8ClampedArray([...Array(50)].flatMap(() => [120, 120, 120, 255]));
    withProvider(<LogoColorButton sample={async () => grey} />, withLogo());
    fireEvent.click(screen.getByTestId('logo-color-button'));
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe(tr('appearance.logoColorNone')));
    expect(state().history.past).toHaveLength(0);
  });

  it('is disabled until there is a logo', () => {
    withProvider(<LogoColorButton sample={async () => null} />);
    expect(screen.getByTestId('logo-color-button')).toBeDisabled();
  });
});

describe('Style segments', () => {
  it('maps corners onto the radius token, one undo entry per change', () => {
    withProvider(<StyleControls />);
    fireEvent.click(screen.getByTestId('style-corners-veryRounded'));
    expect(state().history.past).toHaveLength(1);
    expect(screen.getByTestId('style-corners-veryRounded')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByTestId('style-density-compact'));
    expect(state().history.past).toHaveLength(2);
  });

  it('Clair / Sombre / Auto is saved with the design (the POS reads it) and previewed at once', () => {
    const Shown = () => <span data-testid="shown-mode">{usePreviewMode()}</span>;
    withProvider(<><ModelThemePanel /><Shown /></>);
    const shown = () => screen.getByTestId('shown-mode').textContent;
    fireEvent.click(screen.getByTestId('appearance-dark'));
    expect(currentDocument(state()).appearance).toBe('dark');
    expect(shown()).toBe('dark');
    expect(state().history.past).toHaveLength(1);
    expect(screen.getByTestId('appearance-dark')).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(screen.getByTestId('appearance-auto'));
    expect(currentDocument(state()).appearance).toBe('auto');
    // The editor previews auto in light: the client's computer decides in the POS.
    expect(shown()).toBe('light');
    fireEvent.click(screen.getByTestId('appearance-auto'));
    expect(state().history.past).toHaveLength(2); // the same choice again is no new entry
  });
});

describe('Floating selection toolbar', () => {
  function renderWithBoxes() {
    return withProvider(
      <>
        <div data-pb-canvas="edit">
          {docV1().pages[0]!.instances.map((instance) => (
            <div key={instance.instanceId} data-testid={`canvas-box-${instance.instanceId}`} />
          ))}
        </div>
        <SelectionToolbar />
        <Shortcuts />
      </>,
    );
  }

  it('is hidden with nothing selected, in preview and while a pointer drags a box', () => {
    renderWithBoxes();
    expect(screen.queryByTestId('selection-toolbar')).toBeNull();
    select('w-grid');
    expect(screen.getByTestId('selection-toolbar')).toBeInTheDocument();

    fireEvent.pointerDown(screen.getByTestId('canvas-box-w-grid'));
    expect(screen.queryByTestId('selection-toolbar')).toBeNull();
    fireEvent.pointerUp(window);
    expect(screen.getByTestId('selection-toolbar')).toBeInTheDocument();

    act(() => dispatchRef!({ type: 'ui/setMode', mode: 'preview' }));
    expect(screen.queryByTestId('selection-toolbar')).toBeNull();
  });

  it('names the widget type', () => {
    renderWithBoxes();
    select('w-grid');
    const definition = WIDGET_DEFINITIONS.find((entry) => entry.type === 'product-grid')!;
    expect(screen.getByTestId('selection-toolbar-label').textContent).toBe(screen.queryByTestId('right-panel-title')?.textContent ?? tr(`palette.${definition.labelKey}`));
  });

  it('duplicates and deletes exactly like Ctrl+D and Delete', () => {
    renderWithBoxes();
    const count = () => currentDocument(state()).pages[0]!.instances.length;
    const before = count();
    select('w-grid');
    fireEvent.click(screen.getByTestId('selection-duplicate'));
    expect(count()).toBe(before + 1);
    expect(state().history.past).toHaveLength(1);
    // The reducer selects the new copy, so the selection names it.
    const byButtonId = state().ui.selectedInstanceIds[0]!;
    const byButton = currentDocument(state()).pages[0]!.instances.find((i) => i.instanceId === byButtonId)!;

    select('w-grid');
    fireEvent.keyDown(window, { key: 'd', ctrlKey: true });
    expect(count()).toBe(before + 2);
    expect(state().history.past).toHaveLength(2);
    const byKeyId = state().ui.selectedInstanceIds[0]!;
    const byKey = currentDocument(state()).pages[0]!.instances.find((i) => i.instanceId === byKeyId)!;
    // Same action, same result: a copy of the same type with the same props.
    expect({ type: byKey.type, props: byKey.props }).toEqual({ type: byButton.type, props: byButton.props });

    select(byKey.instanceId);
    fireEvent.click(screen.getByTestId('selection-delete'));
    expect(count()).toBe(before + 1);
    select(byButton.instanceId);
    fireEvent.keyDown(window, { key: 'Delete' });
    expect(count()).toBe(before);
    expect(state().history.past).toHaveLength(4);
  });

  it('offers to unlock a locked card, and nothing about locks otherwise', () => {
    renderWithBoxes();
    select('w-grid');
    expect(screen.queryByTestId('selection-unlock')).toBeNull();
    act(() => dispatchRef!({ type: 'widget/setLocked', pageId: pageId(), instanceId: 'w-grid', locked: true }));
    fireEvent.click(screen.getByTestId('selection-unlock'));
    expect(currentDocument(state()).pages[0]!.instances.find((i) => i.instanceId === 'w-grid')!.locked).toBe(false);
  });

  it('sits above the selection, below it when there is no room, clamped to the viewport', () => {
    const container = { left: 0, top: 0, right: 800, bottom: 600 };
    expect(placeToolbar({ left: 300, top: 200, right: 500, bottom: 300 }, container, 200)).toEqual({
      left: 300,
      top: 156,
      side: 'above',
    });
    expect(placeToolbar({ left: 300, top: 10, right: 500, bottom: 100 }, container, 200).side).toBe('below');
    expect(placeToolbar({ left: 760, top: 200, right: 820, bottom: 300 }, container, 200).left).toBe(592);
    expect(placeToolbar({ left: -50, top: 200, right: 10, bottom: 300 }, container, 200).left).toBe(8);
  });
});

describe('Elements panel tiles', () => {
  it('filters by search and by category chip', () => {
    withProvider(<WidgetsPanel />);
    const all = screen.getAllByTestId(/^palette-entry-/).length;
    fireEvent.click(screen.getByTestId('palette-chip-sales'));
    const sales = screen.getAllByTestId(/^palette-entry-/);
    expect(sales.length).toBeGreaterThan(0);
    expect(sales.length).toBeLessThan(all);
    expect(screen.getByTestId('palette-chip-sales')).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByTestId('palette-chip-all'));
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'zzzz-nothing' } });
    expect(screen.queryAllByTestId(/^palette-entry-/)).toHaveLength(0);
  });

  it('lists no block of a module the shop did not choose', () => {
    const gated = WIDGET_DEFINITIONS.find((definition) => (definition.requiresModule?.length ?? 0) > 0)!;
    withProvider(<WidgetsPanel />, docV1(), []);
    expect(screen.queryByTestId(`palette-entry-${gated.type}`)).toBeNull();
  });
});

describe('Command palette', () => {
  // cmdk measures its list with ResizeObserver, which jsdom lacks. Scoped to these
  // tests: elsewhere it would make the viewport hook measure a 0px root.
  beforeEach(() => {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
  });
  afterEach(() => {
    delete (globalThis as { ResizeObserver?: unknown }).ResizeObserver;
  });

  const renderShell = (document = docV1()) =>
    withProvider(<PosBuilderShell onSave={() => undefined} />, document);

  it('opens with Ctrl+K and runs an action', async () => {
    renderShell();
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    const palette = await screen.findByTestId('command-palette');
    expect(within(palette).getByText(tr('command.groupActions'))).toBeInTheDocument();
    expect(within(palette).getByText(tr('command.groupNavigation'))).toBeInTheDocument();

    fireEvent.click(within(palette).getByTestId('command-try'));
    expect(state().ui.mode).toBe('preview');
    await waitFor(() => expect(screen.queryByTestId('command-palette')).toBeNull());
  });

  it('adds an element through the same action as the panel', async () => {
    renderShell();
    const before = currentDocument(state()).pages[0]!.instances.length;
    fireEvent.keyDown(window, { key: 'k', metaKey: true });
    const palette = await screen.findByTestId('command-palette');
    fireEvent.click(within(palette).getByTestId('command-add-text-block'));
    expect(currentDocument(state()).pages[0]!.instances.length).toBe(before + 1);
    expect(state().history.past).toHaveLength(1);
  });
});

describe('Zoom floor', () => {
  it('lets Fit go below 50%, down to the 25% floor', () => {
    expect(MIN_ZOOM).toBe(25);
    const { width, height } = PRESET_SIZES.wide;
    // A 682px canvas (1366 minus both panels) fitting a 1920px terminal.
    const zoom = computeFitZoom(682, 600, width, height, 48, 112);
    expect(zoom).toBeLessThan(50);
    expect(zoom).toBeGreaterThanOrEqual(MIN_ZOOM);
    expect(computeFitZoom(100, 100, width, height)).toBe(MIN_ZOOM);
  });

  it('clamps a manual zoom to the new floor', () => {
    withProvider(null);
    act(() => dispatchRef!({ type: 'ui/setZoom', zoom: 5 }));
    expect(state().ui.zoom).toBe(MIN_ZOOM);
  });

  it('below 1440px the side panels take turns: the inspector never covers the canvas', () => {
    stubMatchMedia((query) => !query.includes('1440'));
    const view = withProvider(<PosBuilderShell onSave={() => undefined} />);
    expect(screen.getByTestId('builder-left-panel')).toHaveAttribute('data-state', 'open');
    select('w-grid');
    // Docked, never floating; the left panel steps aside for it.
    expect(screen.getByTestId('builder-inspector-panel')).toHaveAttribute('data-state', 'open');
    expect(screen.getByTestId('builder-inspector-panel')).not.toHaveAttribute('data-overlay');
    expect(screen.getByTestId('builder-left-panel')).toHaveAttribute('data-state', 'closed');
    // Clearing the selection brings the left panel back.
    select(null);
    expect(screen.getByTestId('builder-left-panel')).toHaveAttribute('data-state', 'open');
    view.unmount();

    stubMatchMedia(true);
    withProvider(<PosBuilderShell onSave={() => undefined} />);
    select('w-grid');
    // From 1440px both stay open.
    expect(screen.getByTestId('builder-inspector-panel')).toHaveAttribute('data-state', 'open');
    expect(screen.getByTestId('builder-left-panel')).toHaveAttribute('data-state', 'open');
    expect(PANEL_DRAWER_BREAKPOINT_PX).toBe(1280);
  });
});

describe('Welcome card', () => {
  const firstRun = () =>
    withProvider(<PosBuilderShell onSave={() => undefined} firstRun projectKey="p1" />);

  it('shows only on a first run, and its buttons open Themes, Brand and Try', () => {
    firstRun();
    expect(screen.getByTestId('welcome-card').textContent).toContain(tr('welcome.title'));
    fireEvent.click(screen.getByTestId('welcome-themes'));
    expect(screen.getByTestId('model-theme-theme')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('welcome-brand'));
    expect(screen.getByTestId('appearance-brand')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('welcome-try'));
    expect(state().ui.mode).toBe('preview');
    cleanup();

    withProvider(<PosBuilderShell onSave={() => undefined} />);
    expect(screen.queryByTestId('welcome-card')).toBeNull();
  });

  it('remembers a dismissal per project in localStorage', () => {
    firstRun();
    fireEvent.click(screen.getByTestId('welcome-dismiss'));
    expect(screen.queryByTestId('welcome-card')).toBeNull();
    expect(window.localStorage.getItem(welcomeStorageKey('p1'))).toBe('1');
    cleanup();
    firstRun();
    expect(screen.queryByTestId('welcome-card')).toBeNull();
  });

  it('survives a storage that throws', () => {
    const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    firstRun();
    expect(screen.getByTestId('welcome-card')).toBeInTheDocument();
    spy.mockRestore();
  });
});
