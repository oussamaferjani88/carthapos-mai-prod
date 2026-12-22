// Imports the real app i18n config first: `react-i18next` only binds to the global
// instance through `initReactI18next`, which that module calls, so `useTranslation`
// works here exactly as it does in the running app.
import '@/i18n/config';

import { describe, expect, it, afterEach, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

import { DEFAULT_TOKENS } from '../contract/designTokens';
import { createEmptyDocument } from '../contract/emptyDocument';
import type { Placement } from '../contract/layoutDocument';
import { posPages } from '../templates/posPages';
import { BuilderProvider } from '../store/BuilderProvider';
import { PreviewCanvas } from '../components/canvas/PreviewCanvas';
import { EditableCanvas } from '../components/canvas/EditableCanvas';
import { metricsFor, pixelBoxFor } from '../components/canvas/gridGeometry';
import { GRID_GAP, ROW_HEIGHT } from '../components/canvas/gridMetrics';
import { gridAreaSize } from '../components/device/frameSize';
import { PRESET_SIZES } from '../components/device/presets';
import { WIDGET_DEFINITIONS, defaultPropsFor } from './registry';
import { WidgetRenderer } from './WidgetRenderer';

// Heavy render tests. Alone each takes ~1.5s or less, but the first
// render in a worker pays the cold module transform, which on the full parallel
// builder run can pass the 5s default; the timeout covers that cold start.
vi.setConfig({ testTimeout: 20_000 });

/**
 * The fill contract: a placed widget occupies its whole grid cell.
 *
 * WHY THIS FILE EXISTS. The grid sizes the CELL, not the widget inside it, and a
 * widget root sets `height` but almost never a `width`. With the frame as a flex ROW
 * the widget was the main-axis item and shrank to its content — a card drawn eight
 * columns wide rendered at the width of its own text, correct left edge and all, with
 * the rest of the cell empty beside it. `WidgetFrame` is now a flex COLUMN, so the
 * widget is a cross-axis item that `align-items: stretch` fills horizontally while its
 * own `height: '100%'` fills vertically. This suite pins both halves of that.
 *
 * WHAT IT ASSERTS AND WHAT IT CANNOT. jsdom has no layout engine, so the widget's
 * measured width is always 0 and pixel equality is unprovable here. What IS provable,
 * and is the whole of the fix, is that the frame carries the column-stretch contract,
 * that every widget root fills the vertical, and that the geometry the dev diagnostic
 * (`window.__pbDiag().widgetRects`) reads from the DOM is the geometry the canvas
 * rendered. The measured-pixel check needs a real browser (RUNNING.md).
 */

/** The frame contract: a column flex box, clipped, that a widget stretches across. */
const FRAME_FILL = {
  boxSizing: 'border-box',
  width: '100%',
  height: '100%',
  minWidth: '0',
  minHeight: '0',
  overflow: 'hidden',
  display: 'flex',
  flexDirection: 'column',
} as const;

/** The widget root inside a frame, or `null` when the frame is empty. */
function rootOf(frame: Element | null): HTMLElement | null {
  return (frame?.firstElementChild as HTMLElement | undefined) ?? null;
}

/**
 * A frame fills its cell on both axes: it is a column flex box (horizontal stretch),
 * clipped, and its child declares the vertical 100% the stretch cannot supply.
 */
function expectFilled(frame: Element | null, context: string) {
  expect(frame, `${context} has no frame`).toBeTruthy();
  expect(frame, `${context} does not stretch its widget across the cell`).toHaveStyle(FRAME_FILL);

  const root = rootOf(frame);
  expect(root, `${context} rendered nothing to fill`).toBeTruthy();
  expect(root?.style.height, `${context} root must fill the vertical`).toBe('100%');
  // A cap or a fit-content width would defeat the cross-axis stretch even though the
  // frame is correct, so neither may appear on a widget root.
  expect(root?.style.maxWidth ?? '', `${context} root has a max-width`).toBe('');
  expect(root?.style.width ?? '', `${context} root is fit-content`).not.toContain('fit-content');
}

afterEach(() => cleanup());

function renderWidget(type: string, enabled = true) {
  return render(
    <WidgetRenderer
      instance={{
        instanceId: `fill-${type}`,
        type: type as never,
        props: defaultPropsFor(type),
      }}
      tokens={DEFAULT_TOKENS}
      mode="light"
      enabled={enabled}
      label={`${type} label`}
      disabledLabel="Module disabled"
    />,
  );
}

describe('every widget fills its cell', () => {
  it('stretches its root across the frame, for every widget in the registry', () => {
    for (const definition of WIDGET_DEFINITIONS) {
      const { unmount } = renderWidget(definition.type);
      expectFilled(screen.getByTestId(`widget-frame-${definition.type}`), definition.type);
      unmount();
    }
  });

  it('fills even when the widget is blocked by module gating', () => {
    // A disabled widget renders a different node (a message box, not the widget).
    // It is still a cell in the layout and must not collapse to its text width.
    const { unmount } = renderWidget('order-queue', false);
    expectFilled(screen.getByTestId('widget-frame-order-queue'), 'disabled order-queue');
    expect(screen.getByTestId('widget-disabled')).toBeInTheDocument();
    unmount();
  });
});

function referenceDocument() {
  const document = createEmptyDocument();
  document.pages = [...posPages()];
  document.activePageId = document.pages[0]!.pageId;
  return document;
}

const ALL_MODULES = ['barcode', 'kitchen', 'tables', 'customer-management'];

function placementAttr(placement: Placement): string {
  return `${placement.x},${placement.y},${placement.w},${placement.h}`;
}

describe('both canvases fill through the same frame', () => {
  it('preview: every placed widget on the reference pages fills its box', () => {
    for (const page of referenceDocument().pages) {
      const document = referenceDocument();
      document.activePageId = page.pageId;
      const { unmount } = render(
        <BuilderProvider document={document} enabledModules={ALL_MODULES}>
          <PreviewCanvas />
        </BuilderProvider>,
      );

      const canvas = screen.getByTestId('builder-canvas');
      expect(canvas.querySelectorAll('[data-testid^="canvas-box-"]').length).toBeGreaterThan(0);
      for (const placement of page.placements.desktop) {
        const box = canvas.querySelector(`[data-testid="canvas-box-${placement.instanceId}"]`);
        expect(box, `${page.pageId}/${placement.instanceId} is not rendered`).toBeTruthy();
        expectFilled(box!.querySelector('[data-pb-widget]'), `${page.pageId}/${placement.instanceId}`);
        // The diagnostic reads its geometry from exactly this attribute.
        expect(box!.getAttribute('data-pb-placement')).toBe(placementAttr(placement));
      }
      unmount();
    }
  });

  it('edit: every placed widget on the reference pages fills its box', () => {
    const page = referenceDocument().pages[0]!;
    render(
      <BuilderProvider document={referenceDocument()} enabledModules={ALL_MODULES}>
        <EditableCanvas width={1280} />
      </BuilderProvider>,
    );

    const canvas = screen.getByTestId('builder-canvas');
    for (const placement of page.placements.desktop) {
      const box = canvas.querySelector(`[data-testid="canvas-box-${placement.instanceId}"]`);
      expect(box, `${placement.instanceId} is not rendered in the editor`).toBeTruthy();
      expectFilled(box!.querySelector('[data-pb-widget]'), `edit ${placement.instanceId}`);
      expect(box!.getAttribute('data-pb-placement')).toBe(placementAttr(placement));
    }
  });
});

describe('the geometry the diagnostic reads is the geometry the canvas rendered', () => {
  it('publishes the grid gap and row height the diag needs', () => {
    render(
      <BuilderProvider document={referenceDocument()} enabledModules={ALL_MODULES}>
        <PreviewCanvas />
      </BuilderProvider>,
    );
    const canvas = screen.getByTestId('builder-canvas');
    expect(canvas.getAttribute('data-pb-breakpoint')).toBe('desktop');
    expect(Number(canvas.getAttribute('data-pb-gap'))).toBe(GRID_GAP);
    // No device frame in this test, so the row height is the shared floor.
    expect(Number(canvas.getAttribute('data-pb-row-height'))).toBe(ROW_HEIGHT);
  });

  it('predicts a standard-preset box in the same pixels the grid uses', () => {
    const area = gridAreaSize(PRESET_SIZES.standard.width, PRESET_SIZES.standard.height);
    // FIDELITY_SPEC §F.1: 1366 - 64 rail = 1302 wide, 768 - 48 header - 36 footer = 684.
    expect(area).toEqual({ width: 1302, height: 684 });

    // An 8-column, 5-row box (the Dashboard's revenue panel) at the origin. Column
    // width is (1302 - 2*16 padding - 11*8 gaps) / 12 = 98.5px, so 8 columns span
    // 8*98.5 + 7*8 = 844px, and 5 rows span 5*22 + 4*8 = 142px, inset by 16px.
    const box = pixelBoxFor(
      { instanceId: 'revenue', x: 0, y: 0, w: 8, h: 5 },
      metricsFor('desktop'),
      area.width,
    );
    expect(box).toEqual({ left: 16, top: 16, width: 844, height: 142 });
  });
});
