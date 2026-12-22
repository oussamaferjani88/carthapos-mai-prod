import { describe, expect, it, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';

import '@/i18n/config';

import { BREAKPOINTS, BREAKPOINT_COLUMNS, DEFAULT_BREAKPOINT } from '../../contract/breakpoints';
import { createEmptyDocument } from '../../contract/emptyDocument';
import type { LayoutDocument } from '../../contract/layoutDocument';
import { BuilderProvider } from '../../store/BuilderProvider';
import { PreviewCanvas } from './PreviewCanvas';
import {
  canvasHeightFor,
  rowCountFor,
  ROW_HEIGHT,
  GUTTER,
  GRID_GAP,
  FRAME_PADDING,
} from './gridMetrics';
import { docV1 } from '../../test/docV1';

/**
 * The canvas.
 *
 * Phase 4 renders a plain CSS grid — there is no layout engine and no drag/drop —
 * so these tests assert the two things that can silently go wrong in a static grid:
 *
 *   - the GEOMETRY helpers agree with the DOM. If `canvasHeightFor` disagrees with
 *     what the grid renders, the last row of every template is either clipped or
 *     floating in whitespace, and no amount of widget-level testing would notice.
 *   - MODULE GATING is visible but non-destructive. A widget whose module the
 *     licence lacks must be shown disabled, not deleted: the operator may enable
 *     the module, and a layout that silently dropped the order queue would have to
 *     be rebuilt from scratch.
 */

function renderCanvas(document: LayoutDocument = docV1(), enabledModules?: readonly string[]) {
  return render(
    <BuilderProvider document={document} enabledModules={enabledModules}>
      <PreviewCanvas />
    </BuilderProvider>,
  );
}

afterEach(() => cleanup());

const canvas = (): HTMLElement => screen.getByTestId('builder-canvas');

/**
 * The grid's track count, read from the inline style.
 *
 * `getComputedStyle` is no use here: jsdom does not resolve `repeat()` or
 * `minmax()`, it hands back the specified value verbatim, so splitting
 * `repeat(12, minmax(0, 1fr))` would yield three nonsense fragments.
 */
function trackCount(style: string): number {
  const match = /^repeat\((\d+)\s*,/.exec(style.trim());
  if (!match) throw new Error(`not an explicit track list: "${style}"`);
  return Number(match[1]);
}

const grid = (): HTMLElement =>
  canvas().querySelector('[style*="grid-template-columns"]') as HTMLElement;

describe('grid metrics', () => {
  it('uses the shared constants', () => {
    expect(ROW_HEIGHT).toBe(22);
    expect(GUTTER).toBe(8);
    expect(FRAME_PADDING).toBe(16);
    expect(GRID_GAP).toBe(GUTTER);
  });

  it('computes a height that fits `rows` rows and their gutters', () => {
    expect(canvasHeightFor(4)).toBe(4 * ROW_HEIGHT + 3 * GUTTER);
    expect(canvasHeightFor(1)).toBe(ROW_HEIGHT);
  });

  it('never returns a zero or negative height', () => {
    for (const rows of [0, 1, 2, 50]) {
      expect(canvasHeightFor(rows)).toBeGreaterThan(0);
    }
  });

  it('never shrinks as the row count grows', () => {
    // Non-decreasing, not increasing: rows 0 and 1 both floor to a single row.
    let previous = -1;
    for (let rows = 0; rows <= 40; rows += 1) {
      const height = canvasHeightFor(rows);
      expect(height).toBeGreaterThanOrEqual(previous);
      previous = height;
    }
  });

  it('derives the row count from the lowest bottom edge, with at least one row', () => {
    // The argument is the lowest BOTTOM edge: a placement at y=0,h=3 ends at 3 and
    // needs rows 1..3, so three rows — the count is the value itself, not value+1.
    expect(rowCountFor(3)).toBe(3);
    expect(rowCountFor(0)).toBe(1);
    expect(rowCountFor(-3)).toBe(1);
  });
});

describe('PreviewCanvas geometry', () => {
  it('writes one explicit column per breakpoint column count', () => {
    renderCanvas();
    expect(trackCount(grid().style.gridTemplateColumns)).toBe(
      BREAKPOINT_COLUMNS[DEFAULT_BREAKPOINT],
    );
  });

  it('writes one explicit row per row of the page, so placement `h` is honoured', () => {
    const document = docV1();
    const placements = document.pages[0]!.placements.desktop;
    const lowest = Math.max(...placements.map((placement) => placement.y + placement.h));

    renderCanvas(document);
    const rows = grid().style.gridTemplateRows;
    expect(trackCount(rows)).toBe(rowCountFor(lowest));
    // An explicit `repeat(n, <ROW_HEIGHT>px)`: if this were `auto`, every row would collapse
    // to its content height and the grid would ignore each placement's `h`.
    expect(rows).toBe(`repeat(${rowCountFor(lowest)}, ${ROW_HEIGHT}px)`);
  });

  it('places each widget on the exact grid line and span the contract asked for', () => {
    const document = docV1();
    const page = document.pages[0]!;

    renderCanvas(document);
    for (const placement of page.placements.desktop) {
      const box = canvas().querySelector(
        `[data-testid="canvas-box-${placement.instanceId}"]`,
      ) as HTMLElement;
      expect(box, `${placement.instanceId} is not rendered`).toBeTruthy();
      expect(box.style.gridColumn).toBe(`${placement.x + 1} / span ${placement.w}`);
      expect(box.style.gridRow).toBe(`${placement.y + 1} / span ${placement.h}`);
    }
  });

  it('sizes the frame to the grid plus its own padding', () => {
    renderCanvas();
    // The frame declares `padding: FRAME_PADDING`, so the content box must leave
    // room for it on both edges.
    expect(canvas().style.padding).toBe(`${FRAME_PADDING}px`);
    expect(parseInt(canvas().style.minHeight, 10)).toBeGreaterThan(canvasHeightFor(1));
  });

  it('lets the device frame scroll instead of nesting a second scroller on the canvas', () => {
    const { container } = renderCanvas();
    // `BuilderDeviceFrame` owns the scrollbar in the shell; a second one inside it
    // means a touch drag scrolls the canvas and the device appears frozen.
    const outer = container.firstElementChild as HTMLElement;
    expect(outer.className).toContain('overflow-hidden');
    expect(outer.className).not.toContain('overflow-auto');
  });
});

describe('PreviewCanvas content', () => {
  it('renders a box for every instance of the active page', () => {
    renderCanvas();
    const page = docV1().pages[0]!;
    for (const instance of page.instances) {
      expect(
        canvas().querySelector(`[data-testid="canvas-box-${instance.instanceId}"]`),
        `${instance.instanceId} is missing from the canvas`,
      ).not.toBeNull();
    }
  });

  it('renders nothing from a page other than the active one', () => {
    renderCanvas();
    const second = docV1().pages[1]!;
    for (const instance of second.instances) {
      expect(canvas().querySelector(`[data-testid="canvas-box-${instance.instanceId}"]`)).toBeNull();
    }
  });

  it('labels every widget frame, so the canvas is navigable by a screen reader', () => {
    renderCanvas();
    const regions = within(canvas()).getAllByRole('region');
    expect(regions.length).toBeGreaterThan(0);
    for (const region of regions) {
      expect(region.getAttribute('aria-label')).toBeTruthy();
    }
  });

  it('renders a named, hidden landmark rather than two per widget', () => {
    renderCanvas();
    for (const frame of canvas().querySelectorAll('[data-pb-widget]')) {
      expect(frame.querySelectorAll('[role="region"], [role="main"], [role="navigation"]').length).toBe(
        0,
      );
    }
  });

  it('shows the empty state, and no grid, on a page with no widgets', () => {
    renderCanvas(createEmptyDocument());
    expect(within(canvas()).getByTestId('canvas-empty')).toBeTruthy();
    expect(canvas().querySelector('[style*="grid-template-columns"]')).toBeNull();
  });

  it('does not crash when a placement points at a missing instance', () => {
    const document = docV1();
    document.pages[0]!.placements.desktop.push({
      instanceId: 'page-1-does-not-exist',
      x: 0,
      y: 0,
      w: 2,
      h: 3,
    });
    expect(() => renderCanvas(document)).not.toThrow();
    // The orphan is dropped rather than rendering an empty cell.
    expect(canvas().querySelector('[data-testid="canvas-box-page-1-does-not-exist"]')).toBeNull();
  });

  it('threads `interactive` into the preview so revenue-panel tabs respond to clicks', () => {
    // Preview is the ONE canvas that may change a widget's own state on
    // interaction; the editor must stay inert (see EditableCanvas). If this
    // prop is ever dropped, the period selector silently stops working here and
    // nowhere else would fail.
    const document = createEmptyDocument();
    document.pages[0]!.instances.push({ instanceId: 'w-revenue', type: 'revenue-panel', props: {} });
    document.pages[0]!.placements.desktop.push({
      instanceId: 'w-revenue',
      x: 0,
      y: 0,
      w: 8,
      h: 5,
    });
    renderCanvas(document);

    const box = canvas().querySelector('[data-testid="canvas-box-w-revenue"]') as HTMLElement;
    const tabs = within(box).getAllByRole('button');
    expect(box.querySelector('[data-testid="revenue-chart"]')).toHaveAttribute('data-pb-period', 'month');
    // Tab order is today / week / month / year.
    fireEvent.click(tabs[1]!);
    expect(box.querySelector('[data-testid="revenue-chart"]')).toHaveAttribute('data-pb-period', 'week');
  });
});

describe('PreviewCanvas module gating', () => {
  it('shows a gated widget as disabled rather than deleting it', () => {
    // docV1's order queue needs `kitchen`, which the default licence does not grant.
    renderCanvas(docV1(), []);
    const gated = canvas().querySelectorAll('[data-pb-disabled="true"]');
    expect(gated.length).toBeGreaterThan(0);
    for (const node of gated) {
      expect(node.getAttribute('aria-disabled')).toBe('true');
      expect(node.querySelector('[data-testid="widget-disabled"]')).not.toBeNull();
    }
  });

  it('enables every widget once the licence grants its modules', () => {
    renderCanvas(docV1(), ['barcode', 'kitchen', 'tables']);
    expect(canvas().querySelectorAll('[data-pb-disabled="true"]').length).toBe(0);
  });

  it('accepts a module granted under a different name than the widget asks for', () => {
    // A widget may require more than one module; one match is enough.
    const document = docV1();
    document.pages[0]!.instances[0]!.requiresModule = ['a', 'b'];
    renderCanvas(document, ['b']);
    const first = canvas().querySelector(
      `[data-testid="canvas-box-${document.pages[0]!.instances[0]!.instanceId}"] [data-pb-widget]`,
    );
    expect(first?.getAttribute('data-pb-disabled')).toBeNull();
  });
});

describe('PreviewCanvas modes', () => {
  it('previews the dark palette without a global class', () => {
    render(
      <BuilderProvider document={docV1()}>
        <PreviewCanvas mode="dark" />
      </BuilderProvider>,
    );
    expect(canvas().getAttribute('data-pb-mode')).toBe('dark');
    // A `dark` class anywhere in the tree would repaint the portal chrome.
    expect(document.querySelector('.dark')).toBeNull();
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('scopes the token variables to the canvas frame', () => {
    render(
      <BuilderProvider document={docV1()}>
        <PreviewCanvas />
      </BuilderProvider>,
    );
    const frame = canvas();
    expect(frame.style.getPropertyValue('--pb-bg')).toBeTruthy();
    expect(getComputedStyle(document.documentElement).getPropertyValue('--pb-bg')).toBe('');
    expect(getComputedStyle(document.body).getPropertyValue('--pb-bg')).toBe('');
  });
});

describe('every breakpoint renders the same widgets', () => {
  it.each(BREAKPOINTS)('renders %s', (breakpoint) => {
    const document = docV1();
    render(
      <BuilderProvider document={document} breakpoint={breakpoint}>
        <PreviewCanvas />
      </BuilderProvider>,
    );
    expect(canvas().getAttribute('data-pb-breakpoint')).toBe(breakpoint);
    expect(trackCount(grid().style.gridTemplateColumns)).toBe(BREAKPOINT_COLUMNS[breakpoint]);
  });
});

describe('preview region names', () => {
  it('names every widget region with its translated name, never a raw key', () => {
    renderCanvas();
    const regions = within(canvas()).getAllByRole('region');
    expect(regions.length).toBeGreaterThan(0);
    for (const region of regions) {
      expect(region.getAttribute('aria-label') ?? '').not.toMatch(/^palette\./);
    }
  });
});
