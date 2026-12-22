import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useEffect } from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import i18next from 'i18next';

import '@/i18n/config';

import { PosBuilderShell } from './PosBuilder';
import { PANEL_DRAWER_BREAKPOINT_PX } from './useIsWideViewport';
import { EDITOR_ROOT_CLASS, EDITOR_STYLESHEET, EDITOR_STYLE_MARKER } from './editorStyles';
import { BuilderProvider } from '../../store/BuilderProvider';
import { useBuilderDispatch, useBuilderDocument } from '../../store/builderContext';
import { docV1 } from '../../test/docV1';
import { layoutCheck, minFrameRatioFor } from '../../utils/devDiag';

// Heavy render tests. Alone each takes ~1.5s or less, but the first
// render in a worker pays the cold module transform, which on the full parallel
// builder run can pass the 5s default; the timeout covers that cold start.
vi.setConfig({ testTimeout: 20_000 });

/**
 * The redesigned shell: the canvas is the hero, the inspector only exists while
 * something is selected, Look is where the editor opens, and `\` gets every
 * panel out of the way.
 */

const tr = (key: string) => i18next.t(`posBuilder:${key}`);

function stubMatchMedia(matches: boolean) {
  window.matchMedia = vi.fn().mockReturnValue({
    matches,
    media: `(min-width: ${PANEL_DRAWER_BREAKPOINT_PX}px)`,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => true,
    onchange: null,
  }) as unknown as typeof window.matchMedia;
}

/** Selects (or clears) a widget from inside the provider, the way the canvas does. */
let selectWidget: (instanceId: string | null) => void = () => undefined;
function SelectionDriver() {
  const dispatch = useBuilderDispatch();
  const pageId = useBuilderDocument().activePageId;
  useEffect(() => {
    selectWidget = (instanceId) => dispatch({ type: 'widget/select', pageId, instanceId });
  }, [dispatch, pageId]);
  return null;
}

function renderShell() {
  return render(
    <MemoryRouter>
      <BuilderProvider document={docV1()}>
        <SelectionDriver />
        <PosBuilderShell onSave={() => undefined} />
      </BuilderProvider>
    </MemoryRouter>,
  );
}

/** Splits a selector list on its top-level commas (not those inside `:where(...)`). */
function splitTopLevel(selectorText: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (const char of selectorText) {
    if (char === '(') depth += 1;
    if (char === ')') depth -= 1;
    if (char === ',' && depth === 0) {
      parts.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  parts.push(current);
  return parts;
}

/** One of the "…" menu's panels (Radix opens on the keyboard in jsdom). */
async function openMore(tab: 'history' | 'shop') {
  // Radix's menu measures itself; only while it is open (the shell reads its absence).
  const g = globalThis as unknown as { ResizeObserver?: unknown };
  const before = g.ResizeObserver;
  g.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  try {
    const trigger = screen.getByTestId('topbar-more');
    trigger.focus();
    fireEvent.keyDown(trigger, { key: 'Enter' });
    fireEvent.click(await screen.findByTestId(`more-${tab}`));
  } finally {
    if (before === undefined) delete g.ResizeObserver;
    else g.ResizeObserver = before;
  }
}

const leftPanel = () => screen.getByTestId('builder-left-panel');
const inspectorPanel = () => screen.getByTestId('builder-inspector-panel');

beforeEach(() => stubMatchMedia(true));
afterEach(() => cleanup());

describe('editor shell: inspector', () => {
  it('offers the page\'s parts with nothing selected, then the settings of the one picked', () => {
    renderShell();
    expect(inspectorPanel()).toHaveAttribute('data-state', 'open');
    expect(screen.queryByTestId('builder-inspector')).toBeNull();
    fireEvent.click(screen.getByTestId('pick-block-w-grid'));
    expect(screen.getByTestId('builder-inspector')).toBeInTheDocument();
    act(() => selectWidget(null));
    expect(screen.getByTestId('pick-block')).toBeInTheDocument();
  });

  it('closed by hand, it slides in on selection and leaves on deselect', () => {
    renderShell();
    fireEvent.click(screen.getByTestId('right-panel-close'));
    expect(inspectorPanel()).toHaveAttribute('data-state', 'closed');

    act(() => selectWidget('w-grid'));
    expect(inspectorPanel()).toHaveAttribute('data-state', 'open');
    expect(screen.getByTestId('builder-inspector')).toBeInTheDocument();

    act(() => selectWidget(null));
    expect(inspectorPanel()).toHaveAttribute('data-state', 'closed');
    expect(screen.queryByTestId('builder-inspector')).toBeNull();
  });

  it('stays out of the way of a preview run', () => {
    renderShell();
    act(() => selectWidget('w-grid'));
    fireEvent.click(screen.getByTestId('topbar-try'));
    expect(inspectorPanel()).toHaveAttribute('data-state', 'closed');
  });
});

describe('editor shell: right side', () => {
  it('opens History and Shop from the "…" menu, each under its own title', async () => {
    renderShell();
    for (const tab of ['history', 'shop'] as const) {
      await openMore(tab);
      expect(inspectorPanel()).toHaveAttribute('data-state', 'open');
      expect(within(inspectorPanel()).getByTestId(`right-panel-${tab}`)).toBeInTheDocument();
      expect(screen.getByTestId('right-panel-title').textContent).toBe(tr(`rightRail.${tab}`));
    }
    fireEvent.click(screen.getByTestId('right-panel-close'));
    expect(inspectorPanel()).toHaveAttribute('data-state', 'closed');
  });

  it('shows the selected block, whatever panel was open', async () => {
    renderShell();
    await openMore('history');
    act(() => selectWidget('w-grid'));
    expect(within(inspectorPanel()).getByTestId('builder-inspector')).toBeInTheDocument();
  });

  it('holds the shop settings (currency, VAT, contact) that left the Identity panel', async () => {
    renderShell();
    expect(within(leftPanel()).queryByText(tr('brand.currency'))).toBeNull();
    await openMore('shop');
    expect(within(inspectorPanel()).getByText(tr('brand.currency'))).toBeInTheDocument();
    expect(within(inspectorPanel()).getByText(tr('brand.taxRate'))).toBeInTheDocument();
  });
});

describe('editor shell: rail and left panel', () => {
  it('offers the five approved sections in order', () => {
    renderShell();
    const ids = within(screen.getByTestId('builder-rail'))
      .getAllByRole('button')
      .map((button) => button.getAttribute('data-testid'))
      .filter((id): id is string => id !== null && id.startsWith('rail-item-'));
    expect(ids).toEqual([
      'rail-item-templates',
      'rail-item-appearance',
      'rail-item-widgets',
      'rail-item-sale',
      'rail-item-pages',
    ]);
  });

  it('opens on « Modèle et thème », with its panel showing', () => {
    renderShell();
    expect(screen.getByTestId('rail-item-templates')).toHaveAttribute('aria-pressed', 'true');
    expect(leftPanel()).toHaveAttribute('data-state', 'open');
    expect(within(leftPanel()).getByTestId('panel-model-theme')).toBeInTheDocument();
  });

  it('collapses the panel when the active item is clicked again, and reopens on another', () => {
    renderShell();
    fireEvent.click(screen.getByTestId('rail-item-templates'));
    expect(leftPanel()).toHaveAttribute('data-state', 'closed');
    expect(screen.getByTestId('rail-item-templates')).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(screen.getByTestId('rail-item-pages'));
    expect(leftPanel()).toHaveAttribute('data-state', 'open');
    expect(within(leftPanel()).getByTestId('panel-pages-section')).toBeInTheDocument();
  });

  it('keeps the page settings under the list of pages, with nothing technical', () => {
    renderShell();
    fireEvent.click(screen.getByTestId('rail-item-pages'));
    const settings = within(screen.getByTestId('page-settings'));
    expect(settings.getByTestId('inspector-page-settings')).toBeInTheDocument();
    expect(settings.queryAllByRole('checkbox')).toHaveLength(0);
    expect(settings.queryAllByRole('combobox')).toHaveLength(0);
  });
});

describe('editor shell: focus mode', () => {
  it('"\\" hides both side panels and brings them back', () => {
    renderShell();
    act(() => selectWidget('w-grid'));
    expect(leftPanel()).toHaveAttribute('data-state', 'open');
    expect(inspectorPanel()).toHaveAttribute('data-state', 'open');

    fireEvent.keyDown(window, { key: '\\' });
    expect(leftPanel()).toHaveAttribute('data-state', 'closed');
    expect(inspectorPanel()).toHaveAttribute('data-state', 'closed');
    expect(screen.getByTestId('builder-root')).toHaveAttribute('data-pb-focus', 'true');

    fireEvent.keyDown(window, { key: '\\' });
    expect(leftPanel()).toHaveAttribute('data-state', 'open');
    expect(inspectorPanel()).toHaveAttribute('data-state', 'open');
  });

  it('accepts AltGr (Ctrl+Alt) for "\\" but ignores it while typing', () => {
    renderShell();
    fireEvent.keyDown(window, { key: '\\', ctrlKey: true, altKey: true });
    expect(leftPanel()).toHaveAttribute('data-state', 'closed');
    fireEvent.keyDown(window, { key: '\\' });

    const field = screen.getByTestId('topbar-project-name');
    fireEvent.keyDown(field, { key: '\\' });
    expect(leftPanel()).toHaveAttribute('data-state', 'open');
  });
});

describe('editor shell: top bar and pill', () => {
  /** Accessible name of a control: aria-label, else its text. */
  const nameOf = (element: Element) =>
    (element.getAttribute('aria-label') ?? element.textContent ?? '').trim();

  it('carries no duplicated control, and shares none with the floating pill', () => {
    renderShell();
    const topbar = screen.getByTestId('builder-topbar');
    const pill = screen.getByTestId('builder-toolbar');
    const topNames = within(topbar).getAllByRole('button').map(nameOf);
    const pillNames = within(pill).getAllByRole('button').map(nameOf);
    // Cards always stay in their section: there is no free mode to switch on.
    expect(within(pill).queryByRole('switch')).toBeNull();

    expect(new Set(topNames).size).toBe(topNames.length);
    expect(new Set(pillNames).size).toBe(pillNames.length);
    expect(topNames.filter((name) => pillNames.includes(name))).toEqual([]);

    // The top bar: undo / redo, the screen, Try, Finish, the menu. Under the till: zoom.
    expect(within(topbar).getByTestId('topbar-publish')).toBeInTheDocument();
    expect(within(topbar).getByTestId('topbar-more')).toBeInTheDocument();
    expect(within(topbar).getByTestId('topbar-try')).toBeInTheDocument();
    expect(within(topbar).getByTestId('toolbar-undo')).toBeInTheDocument();
    expect(within(pill).getByTestId('topbar-zoom')).toBeInTheDocument();
    // History / Export / Import live in the right panel's History tab, not the top bar.
    expect(within(topbar).queryByText(tr('persistence.export'))).toBeNull();
    expect(within(topbar).queryByText(tr('persistence.import'))).toBeNull();
  });

  it('renders no stray words: every visible string comes from the bundle', () => {
    renderShell();
    const topbar = screen.getByTestId('builder-topbar');
    const allowed = new Set([
      `${tr('frame.subtitle')}·${tr('topbar.savedStatus')}`,
      tr('frame.subtitle'),
      '·',
      tr('frame.till'),
      tr('frame.tablet'),
      tr('frame.large'),
      tr('topbar.savedStatus'),
      tr('topbar.preview'),
      tr('topbar.save'),
      tr('topbar.fit'),
    ]);
    const texts = [...topbar.querySelectorAll('span, button')]
      .filter((element) => element.children.length === 0 || element.tagName === 'SPAN')
      .map((element) => element.textContent?.trim() ?? '')
      .filter((text) => text !== '' && !/^\d+%$/.test(text));
    for (const text of texts) {
      expect(allowed.has(text), `unexpected text in the top bar: "${text}"`).toBe(true);
    }
    // No raw key paths anywhere in the shell.
    expect(document.body.textContent).not.toMatch(/\b(topbar|rail|appearance|shell|inspector)\.[a-z]/);
  });

  it('says whether the work is saved', () => {
    renderShell();
    expect(screen.getByTestId('topbar-save-status').textContent).toBe(tr('topbar.savedStatus'));
    fireEvent.change(screen.getByTestId('topbar-project-name'), { target: { value: 'Chez Nous' } });
    fireEvent.blur(screen.getByTestId('topbar-project-name'));
    expect(screen.getByTestId('topbar-save-status').textContent).toBe(tr('topbar.unsavedStatus'));
  });
});

describe('editor shell: scoped visual system', () => {
  it('mounts under the editor root class and injects its sheet once', () => {
    renderShell();
    expect(screen.getByTestId('builder-root')).toHaveClass(EDITOR_ROOT_CLASS);
    cleanup();
    renderShell();
    expect(document.querySelectorAll(`style[${EDITOR_STYLE_MARKER}]`)).toHaveLength(1);
  });

  it('scopes every selector to the editor root', () => {
    const style = document.createElement('style');
    style.textContent = EDITOR_STYLESHEET;
    document.head.append(style);
    const offenders: string[] = [];
    const visit = (rules: CSSRuleList) => {
      for (const rule of [...rules]) {
        if (rule instanceof CSSMediaRule) visit(rule.cssRules);
        if (!(rule instanceof CSSStyleRule)) continue;
        for (const selector of splitTopLevel(rule.selectorText)) {
          if (!selector.includes(`.${EDITOR_ROOT_CLASS}`)) offenders.push(selector.trim());
        }
      }
    };
    visit(style.sheet!.cssRules);
    style.remove();
    expect(offenders).toEqual([]);
  });
});

describe('editor shell: layout check', () => {
  it('exposes the frame-ratio fields on the diagnostics', () => {
    renderShell();
    const check = layoutCheck();
    expect(Object.keys(check).sort()).toEqual(
      [
        'frameHeight',
        'frameRatio',
        'frameWidth',
        'inspectorOpen',
        'leftPanelOpen',
        'minFrameRatio',
        'passes',
        'targetApplies',
        'windowHeight',
        'windowWidth',
      ].sort(),
    );
    expect(check.leftPanelOpen).toBe(true);
    expect(check.inspectorOpen).toBe(true);
  });

  it('targets 60% at 1920px and 55% at 1366px', () => {
    expect(minFrameRatioFor(1920)).toBe(0.6);
    expect(minFrameRatioFor(1366)).toBe(0.55);
    expect(minFrameRatioFor(1100)).toBeNull();
  });
});
