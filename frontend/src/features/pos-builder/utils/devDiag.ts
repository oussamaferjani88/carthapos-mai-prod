import type { Breakpoint } from '../contract/breakpoints';
import type { Placement } from '../contract/layoutDocument';
import { metricsFor, pixelBoxFor, type PixelBox } from '../components/canvas/gridGeometry';
import { GRID_GAP, ROW_HEIGHT } from '../components/canvas/gridMetrics';
import { gridAreaSize } from '../components/device/frameSize';
import { PRESET_SIZES } from '../components/device/presets';
import type { SidebarVariant } from '../contract/shell';

/**
 * DEV diagnostics: the builder's own answer to "is what I see the geometry I asked
 * for?", reachable from the browser console as `window.__pbDiag()`.
 *
 * WHY THIS LIVES OUTSIDE `PosBuilderApp.tsx`. It is not a component, and putting a
 * second runtime export next to one makes react-refresh re-mount the whole builder on
 * every edit (the same reason `PRESET_SIZES` lives beside, not inside, the frame). It
 * is also the half that deserves a test: `widgetRects` reads the DOM, but every number
 * it compares against comes from the shared geometry, so jsdom can exercise it.
 *
 * `offsetWidth`/`offsetHeight`, NEVER `getBoundingClientRect`. The canvas is scaled by
 * a CSS transform, which `offset*` ignores, so the measurements are logical px and
 * directly comparable to the geometry's own output at any zoom.
 */

/** One placed widget, as the diagnostic reports it. */
export interface WidgetRect {
  readonly id: string;
  readonly type: string | null;
  readonly placement: { x: number; y: number; w: number; h: number };
  /** The box the shared geometry predicts, at zoom 1. */
  readonly expected: PixelBox;
  /** The measured grid cell the widget sits in. */
  readonly item: { width: number; height: number };
  /** The measured box of the widget's own root element. */
  readonly root: { width: number; height: number };
  /** True when the root fills its cell within 1px on both axes. */
  readonly fills: boolean;
}

/**
 * How every placed widget's box compares with the geometry it was given.
 *
 * A `root` narrower than its `item` (with `fills: false`) is the "content-sized card"
 * bug this instrument exists to catch: a widget that ignores its cell and renders at
 * the width of its own text.
 */
export function widgetRects(): WidgetRect[] {
  const canvasRoot = document.querySelector<HTMLElement>('[data-pb-canvas]');
  const breakpoint = (canvasRoot?.getAttribute('data-pb-breakpoint') ?? 'desktop') as Breakpoint;
  const gap = Number(canvasRoot?.getAttribute('data-pb-gap')) || GRID_GAP;
  const rowHeight = Number(canvasRoot?.getAttribute('data-pb-row-height')) || ROW_HEIGHT;

  // The expected box comes from `frameSize`'s grid area, which is what both canvases
  // size themselves from; the canvas's own attribute is the fallback for a standalone
  // canvas (tests, hydration) with no device frame mounted.
  const frameNode = document.querySelector('[data-testid="device-frame"]');
  const preset = frameNode?.getAttribute('data-preset') as keyof typeof PRESET_SIZES | null;
  const sidebar = (frameNode?.getAttribute('data-pb-sidebar') ?? 'rail') as SidebarVariant;
  const gridArea = preset
    ? gridAreaSize(PRESET_SIZES[preset].width, PRESET_SIZES[preset].height, sidebar)
    : null;
  const measuredWidth = Number(canvasRoot?.getAttribute('data-pb-grid-width'));
  const containerWidth = gridArea?.width ?? (Number.isFinite(measuredWidth) ? measuredWidth : 0);

  const metrics = metricsFor(breakpoint, gap, rowHeight);
  const boxes = Array.from(document.querySelectorAll<HTMLElement>('[data-testid^="canvas-box-"]'));

  return boxes.map((item) => {
    const id = (item.getAttribute('data-testid') ?? '').replace('canvas-box-', '');
    const raw = item.getAttribute('data-pb-placement') ?? '';
    const [x = 0, y = 0, w = 0, h = 0] = raw.split(',').map((part) => Number(part));
    const placement: Placement = { instanceId: id, x, y, w, h };
    const frame = item.querySelector<HTMLElement>('[data-pb-widget]');
    const widgetRoot = frame?.firstElementChild as HTMLElement | null;

    const itemWidth = item.offsetWidth;
    const itemHeight = item.offsetHeight;
    const rootWidth = widgetRoot?.offsetWidth ?? 0;
    const rootHeight = widgetRoot?.offsetHeight ?? 0;

    return {
      id,
      type: frame?.getAttribute('data-pb-widget') ?? null,
      placement: { x, y, w, h },
      expected: pixelBoxFor(placement, metrics, containerWidth),
      item: { width: itemWidth, height: itemHeight },
      root: { width: rootWidth, height: rootHeight },
      fills: Math.abs(rootWidth - itemWidth) <= 1 && Math.abs(rootHeight - itemHeight) <= 1,
    };
  });
}

/**
 * Is the preview the hero? The device frame's on-screen width as a share of the
 * window, against the redesign's targets: at least 60% at 1920px wide and 55% at
 * 1366px, measured with the left panel open and nothing selected (the default
 * arrival state). `targetApplies` says whether the current state is that one, so
 * a number taken with the inspector open is not mistaken for a regression.
 */
export interface LayoutCheck {
  readonly windowWidth: number;
  readonly windowHeight: number;
  /** Scaled (on-screen) width of the device frame, from its sizer. */
  readonly frameWidth: number;
  readonly frameHeight: number;
  /** `frameWidth / windowWidth`, rounded to 3 decimals. */
  readonly frameRatio: number;
  /** 0.6 from 1920px, 0.55 from 1366px, null below (no target there). */
  readonly minFrameRatio: number | null;
  readonly leftPanelOpen: boolean;
  readonly inspectorOpen: boolean;
  readonly targetApplies: boolean;
  /** null when no target applies to this window or state. */
  readonly passes: boolean | null;
}

export function minFrameRatioFor(windowWidth: number): number | null {
  if (windowWidth >= 1920) return 0.6;
  if (windowWidth >= 1366) return 0.55;
  return null;
}

export function layoutCheck(): LayoutCheck {
  const windowWidth = window.innerWidth;
  const windowHeight = window.innerHeight;
  const sizer = document.querySelector('[data-testid="device-frame-sizer"]');
  const rect = sizer ? sizer.getBoundingClientRect() : null;
  const frameWidth = rect ? Math.round(rect.width) : 0;
  const frameHeight = rect ? Math.round(rect.height) : 0;
  const frameRatio = windowWidth > 0 ? Math.round((frameWidth / windowWidth) * 1000) / 1000 : 0;
  const isOpen = (testId: string) =>
    document.querySelector(`[data-testid="${testId}"]`)?.getAttribute('data-state') === 'open';
  const leftPanelOpen = isOpen('builder-left-panel');
  const inspectorOpen = isOpen('builder-inspector-panel');
  const minFrameRatio = minFrameRatioFor(windowWidth);
  const targetApplies = minFrameRatio !== null && leftPanelOpen && !inspectorOpen;
  return {
    windowWidth,
    windowHeight,
    frameWidth,
    frameHeight,
    frameRatio,
    minFrameRatio,
    leftPanelOpen,
    inspectorOpen,
    targetApplies,
    passes: targetApplies && minFrameRatio !== null ? frameRatio >= minFrameRatio : null,
  };
}

declare global {
  interface Window {
    __pbDiag?: () => Record<string, unknown>;
  }
}

/** Attaches `window.__pbDiag()` in development only; a no-op in a production build. */
export function attachDevDiag() {
  if (!import.meta.env.DEV) return;

  window.__pbDiag = (): Record<string, unknown> => {
    try {
      const rect = (el: Element | null) => (el ? el.getBoundingClientRect() : null);
      return {
        viewport: { width: window.innerWidth, height: window.innerHeight },
        rects: {
          root: rect(document.querySelector('#root')),
          builder: rect(document.querySelector('[data-testid="builder-root"]')),
          rail: rect(document.querySelector('[data-testid="builder-rail"]')),
          leftPanel: rect(document.querySelector('[data-testid="builder-left-panel"]')),
          canvasViewport: rect(document.querySelector('[data-testid="builder-canvas-viewport"]')),
          deviceFrame: rect(document.querySelector('[data-testid="device-frame"]')),
          plane: rect(document.querySelector('.pb-zoom-plane')),
          inspector: rect(document.querySelector('[data-testid="builder-inspector-panel"]')),
        },
        layoutCheck: layoutCheck(),
        widgetRects: widgetRects(),
      };
    } catch (e) {
      return { error: String(e) };
    }
  };
}
