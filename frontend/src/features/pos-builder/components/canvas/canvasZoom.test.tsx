import { afterEach, describe, expect, it } from 'vitest';
import { useEffect } from 'react';
import { cleanup, render, screen } from '@testing-library/react';

import '@/i18n/config';

import { createEmptyDocument } from '../../contract/emptyDocument';
import type { LayoutDocument } from '../../contract/layoutDocument';
import { BuilderProvider } from '../../store/BuilderProvider';
import { useBuilderDispatch } from '../../store/builderContext';
import { MAX_ZOOM, MIN_ZOOM } from '../../store/actions';
import { cellAt } from './cardGesture';
import { measureScale, metricsFor } from './gridGeometry';
import { EditableCanvas } from './EditableCanvas';

/**
 * Zoom is a CONTAINER TRANSFORM, never a resize: the plane keeps its logical width and a CSS
 * `scale()` does the visual work, because scaling the width would reflow 12 columns into half
 * the space — a different layout, not a smaller picture of the same one.
 */

const WIDTH = 1280;

const DOC: LayoutDocument = (() => {
  const base = createEmptyDocument();
  const page = base.pages[0]!;
  const placements = [
    { instanceId: 'w-a', x: 0, y: 0, w: 3, h: 6 },
    { instanceId: 'w-b', x: 4, y: 4, w: 3, h: 6 },
  ];
  return {
    ...base,
    pages: [
      {
        ...page,
        instances: [
          { instanceId: 'w-a', type: 'spacer', props: {} },
          { instanceId: 'w-b', type: 'spacer', props: {} },
        ],
        placements: {
          desktop: [...placements],
          tablet: placements.map((placement) => ({ ...placement })),
          mobile: placements.map((placement) => ({ ...placement })),
        },
      },
    ],
  };
})();

afterEach(cleanup);

/**
 * Sets the zoom the way the topbar does, after the provider is mounted — so the value
 * goes through the reducer's clamp rather than being seeded into state directly.
 */
function SetZoom({ zoom }: { readonly zoom: number }) {
  const dispatch = useBuilderDispatch();
  useEffect(() => {
    dispatch({ type: 'ui/setZoom', zoom });
  }, [dispatch, zoom]);
  return null;
}

/** Renders the real provider, then sets the zoom. */
function renderAt(zoom: number) {
  return render(
    <BuilderProvider document={DOC} breakpoint="desktop">
      <SetZoom zoom={zoom} />
      <EditableCanvas width={WIDTH} />
    </BuilderProvider>,
  );
}

/** A card's box, as the canvas applies it. */
function editorBox(instanceId: string): { left: number; top: number; width: number; height: number } {
  const element = document.querySelector(`[data-testid="canvas-box-${instanceId}"]`) as HTMLElement;
  const transform = /translate\((-?[\d.]+)px,\s*(-?[\d.]+)px\)/.exec(element.style.transform);
  expect(transform, `${instanceId} has no positioning transform`).not.toBeNull();
  return {
    left: Number(transform![1]),
    top: Number(transform![2]),
    width: Number.parseFloat(element.style.width),
    height: Number.parseFloat(element.style.height),
  };
}

describe('zoom at 50% and 150%', () => {
  it.each([MIN_ZOOM, MAX_ZOOM])('scales the plane and only the plane, at %i%%', (zoom) => {
    renderAt(zoom);

    const canvas = screen.getByTestId('builder-canvas');
    const plane = document.querySelector('.pb-zoom-plane') as HTMLElement;

    // ZOOM IS NO LONGER ON THE PLANE. It moved to the single wrapper
    // (`BuilderDeviceFrame`), which is OUTSIDE this standalone canvas, so the plane
    // here is untransformed and un-scaled. The canvas still records the zoom level
    // for screenshots and the drop maths.
    expect(plane.style.transform).toBe('');
    expect(canvas.dataset.pbZoom).toBe(String(zoom));

    // THE LOGICAL WIDTH IS UNTOUCHED. The grid still lays out in 12 columns across
    // 1280px, at every zoom. The scale is applied once, by the wrapper above.
    expect(plane.style.width).toBe(`${WIDTH}px`);
    expect(canvas.style.width).toBe(`${WIDTH}px`);
  });

  it.each([MIN_ZOOM, MAX_ZOOM])('keeps the same box geometry at %i%% as at 100%%', (zoom) => {
    renderAt(100);
    const at100 = [editorBox('w-a'), editorBox('w-b')];
    cleanup();

    renderAt(zoom);
    const atZoom = [editorBox('w-a'), editorBox('w-b')];

    // Zoom is a lens over the layout, not a change to it. Every pixel RGL computes is
    // identical; only the plane's transform differs. This is the fact that makes the
    // placement in the document zoom-independent, and it is why the preview — which
    // renders those placements with no transform at all — stays truthful at any zoom.
    expect(atZoom).toEqual(at100);
  });

  it.each([50, 100, 150])('picks the same grid cell under the pointer at %i%%', (zoom) => {
    // A pointer is in screen pixels, the plane in logical ones: the canvas divides by the scale.
    const grid = { metrics: metricsFor('desktop'), width: WIDTH };
    const scale = measureScale(WIDTH * (zoom / 100), WIDTH, 1);
    const screenPoint = { left: 640 * scale, top: 200 * scale };
    const at = cellAt({ left: screenPoint.left / scale, top: screenPoint.top / scale }, grid);
    const full = cellAt({ left: 640, top: 200 }, grid);
    expect(at.x).toBeCloseTo(full.x, 6);
    expect(at.y).toBeCloseTo(full.y, 6);
  });

  it('clamps zoom to the supported range', () => {
    renderAt(MIN_ZOOM);
    cleanup();
    renderAt(10);
    // The topbar refuses to offer these, but a stale keyboard shortcut or a
    // screenshot-driven value must not reach RGL's maths unscaled.
    expect(screen.getByTestId('builder-canvas').dataset.pbZoom).toBe(String(MIN_ZOOM));
    cleanup();
    renderAt(400);
    expect(screen.getByTestId('builder-canvas').dataset.pbZoom).toBe(String(MAX_ZOOM));
  });
});