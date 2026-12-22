import { afterEach, describe, expect, it } from 'vitest';
import { useEffect } from 'react';
import { cleanup, render, screen } from '@testing-library/react';

import '@/i18n/config';

import { BuilderDeviceFrame } from './BuilderDeviceFrame';
import { EditableCanvas } from '../canvas/EditableCanvas';
import { PreviewCanvas } from '../canvas/PreviewCanvas';
import { BuilderProvider } from '../../store/BuilderProvider';
import { useBuilderDispatch } from '../../store/builderContext';
import { docV1 } from '../../test/docV1';
import type { DevicePreset } from '../topbar/BuilderTopbar';

import { canvasHeightFor, fittedRowHeight, FRAME_PADDING, GRID_GAP } from '../canvas/gridMetrics';
import { gridAreaSize } from './frameSize';
import { PRESET_SIZES } from './presets';

afterEach(() => cleanup());

const TERMINAL_CHROME = ['border', 'shadow-lg', 'rounded-lg'];

/**
 * The terminal frame must be painted by exactly one component.
 *
 * Both the device frame and the canvases originally carried `border shadow-lg
 * rounded-lg bg-background`, so the rendered editor showed a device box containing a
 * second, smaller device box with the grid floating in the gap between the two
 * borders. Nothing failed in jsdom — the classes were each individually correct —
 * which is exactly why this is pinned by a test rather than left to review.
 */
function inDevice(children: React.ReactNode, preset: DevicePreset = 'standard') {
  return (
    <BuilderProvider document={docV1()}>
      <BuilderDeviceFrame preset={preset}>{children}</BuilderDeviceFrame>
    </BuilderProvider>
  );
}

describe('BuilderDeviceFrame', () => {
  it('owns the terminal chrome, and the canvas stays unframed inside it', () => {
    render(inDevice(<EditableCanvas />));

    const device = document.querySelector('[data-preset="standard"]') as HTMLElement;
    for (const token of TERMINAL_CHROME) {
      expect(device.className, `device frame is missing ${token}`).toContain(token);
    }

    const canvas = screen.getByTestId('builder-canvas');
    for (const token of TERMINAL_CHROME) {
      expect(canvas.className, `canvas must not re-declare ${token}`).not.toContain(token);
    }
  });

  it('keeps the preview equally unframed, so mode switching shows no visual jump', () => {
    const { unmount } = render(inDevice(<EditableCanvas />));
    const editClassName = screen.getByTestId('builder-canvas').className;
    unmount();

    render(inDevice(<PreviewCanvas />));
    const previewClassName = screen.getByTestId('builder-canvas').className;

    for (const token of TERMINAL_CHROME) {
      expect(previewClassName, `preview must not re-declare ${token}`).not.toContain(token);
    }
    // The visible chrome is identical across the switch because the device frame is
    // still mounted; only the canvas content differs.
    expect(editClassName).not.toContain('rounded-lg');
  });

  it('does not duplicate the canvas accessible name on the frame', () => {
    render(inDevice(<EditableCanvas />));

    const device = document.querySelector('[data-preset="standard"]') as HTMLElement;
    expect(device.getAttribute('aria-label')).toBeNull();
    expect(screen.getByTestId('builder-canvas').getAttribute('aria-label')).toBeTruthy();
  });
});

/**
 * THE FIXED CHROME AND THE GRID RECTANGLE (FIDELITY_SPEC §B, §F.1).
 *
 * The frame is a terminal: sidebar, header and footer are painted by the frame
 * OUTSIDE the editable grid, so the canvas only gets the rectangle that remains.
 * These two facts are what keep the shell looking like the generated POS, and
 * what keep the drop maths honest (a widget can never be placed under the rail).
 */
describe('BuilderDeviceFrame: fixed chrome and grid area', () => {
  it.each(PRESETS)('paints the chrome and gives the canvas exactly gridAreaSize (%s)', (preset) => {
    render(inDevice(<EditableCanvas />, preset));

    expect(screen.getByTestId('pos-sidebar')).toBeTruthy();
    expect(screen.getByTestId('pos-header')).toBeTruthy();
    expect(screen.getByTestId('pos-footer')).toBeTruthy();

    const { width, height } = PRESET_SIZES[preset];
    const area = gridAreaSize(width, height);
    // jsdom has no layout engine, so this reads the canvas's intentional logical
    // sizes (the same numbers apply at every zoom; the wrapper scales them).
    const canvas = screen.getByTestId('builder-canvas');
    expect(Number.parseFloat(canvas.style.width), `${preset} grid width`).toBe(area.width);

    // The canvas is the grid area OR the page's real content height, whichever is
    // taller: a page taller than the device (docV1 is 21 rows = 654px with padding,
    // against the compact area's 492px) must grow so `device-frame-canvas-area`
    // scrolls it instead of clipping it — the Dashboard behaviour in
    // `FIDELITY_SPEC.md` §F.2. A page that fits is still exactly the grid area.
    const rows = 21;
    const rowHeight = fittedRowHeight(area.height, rows, GRID_GAP);
    const contentHeight = canvasHeightFor(rows, GRID_GAP, rowHeight) + FRAME_PADDING * 2;
    expect(Number.parseFloat(canvas.style.height), `${preset} grid height`).toBe(
      Math.max(area.height, contentHeight),
    );

    cleanup();
  });

  it('keeps the chrome outside the editable canvas', () => {
    render(inDevice(<EditableCanvas />));

    const canvas = screen.getByTestId('builder-canvas');
    expect(canvas.contains(screen.getByTestId('pos-sidebar'))).toBe(false);
    expect(canvas.contains(screen.getByTestId('pos-header'))).toBe(false);
    expect(canvas.contains(screen.getByTestId('pos-footer'))).toBe(false);
  });
});

/**
 * THE SINGLE ZOOM WRAPPER.
 *
 * Zoom used to live on the editor's own plane, which meant preview did not scale
 * at all and the device frame was content-height (so a tall page ran off the
 * bottom). It now lives on ONE wrapper inside the frame: a sizer sized to the
 * scaled logical area, containing the frame scaled by `transform: scale()`.
 *
 * These tests pin the two facts that make the wrapper correct and keep it that
 * way: the sizer's box is exactly `W * zoom/100` by `H * zoom/100`, so the scaled
 * frame lands flush inside it with nothing clipped; and the frame itself is a fixed
 * 16:9 rectangle that no longer follows the content.
 */
const PRESETS: readonly DevicePreset[] = ['compact', 'standard', 'wide'];
const ZOOMS = [50, 100, 150] as const;

function SetZoom({ zoom }: { readonly zoom: number }) {
  const dispatch = useBuilderDispatch();
  useEffect(() => {
    dispatch({ type: 'ui/setZoom', zoom });
  }, [dispatch, zoom]);
  return null;
}

function renderFrame(preset: DevicePreset, zoom: number) {
  return render(
    <BuilderProvider document={docV1()}>
      <SetZoom zoom={zoom} />
      <BuilderDeviceFrame preset={preset}>
        <div data-testid="frame-child" />
      </BuilderDeviceFrame>
    </BuilderProvider>,
  );
}

describe('BuilderDeviceFrame: one zoom wrapper', () => {
  it.each(ZOOMS)('sizes the sizer to W*%i/100 by H*%i/100', (zoom) => {
    for (const preset of PRESETS) {
      const { width: w, height: h } = PRESET_SIZES[preset];
      renderFrame(preset, zoom);
      const sizer = screen.getByTestId('device-frame-sizer');
      expect(sizer.style.width, `${preset} @ ${zoom}% width`).toBe(`${Math.round((w * zoom) / 100)}px`);
      expect(sizer.style.height, `${preset} @ ${zoom}% height`).toBe(`${Math.round((h * zoom) / 100)}px`);
      cleanup();
    }
  });

  it.each(PRESETS)('keeps the %s frame a fixed 16:9 rectangle at every zoom', (preset) => {
    const { width: w, height: h } = PRESET_SIZES[preset];
    for (const zoom of ZOOMS) {
      renderFrame(preset, zoom);
      const frame = screen.getByTestId('device-frame');
      const width = Number.parseFloat(frame.style.width);
      const height = Number.parseFloat(frame.style.height);
      // The LOGICAL size never changes with zoom; only the transform does.
      expect(width).toBe(w);
      expect(height).toBe(h);
      expect(frame.style.transform).toBe(`scale(${zoom / 100})`);
      expect(Math.abs(width / height - 16 / 9), `${preset} aspect ratio`).toBeLessThan(0.01);
      cleanup();
    }
  });

  it('applies the transform origin at the top-left so the scaled frame anchors to the sizer', () => {
    renderFrame('standard', 50);
    expect(screen.getByTestId('device-frame').style.transformOrigin).toBe('top left');
  });
});
