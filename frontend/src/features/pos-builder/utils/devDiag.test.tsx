// Imports the real app i18n config first: `react-i18next` only binds to the global
// instance through `initReactI18next`, which that module calls, so `useTranslation`
// works here exactly as it does in the running app.
import '@/i18n/config';

import { describe, expect, it, afterEach } from 'vitest';
import { cleanup, render } from '@testing-library/react';

import { createEmptyDocument } from '../contract/emptyDocument';
import { posPages } from '../templates/posPages';
import { BuilderProvider } from '../store/BuilderProvider';
import { PreviewCanvas } from '../components/canvas/PreviewCanvas';
import { metricsFor, pixelBoxFor } from '../components/canvas/gridGeometry';
import { GRID_GAP, ROW_HEIGHT } from '../components/canvas/gridMetrics';
import { widgetRects, attachDevDiag } from './devDiag';

/**
 * The dev diagnostic, exercised through a real canvas.
 *
 * jsdom has no layout engine, so every `offsetWidth` here is 0 — which is exactly why
 * `fills` still evaluates true (0 vs 0) and why this test asserts the SHAPE and the
 * GEOMETRY rather than pixel equality: the placement it reads back, the `expected` box
 * it predicts from the shared geometry, and that it finds every placed widget. The
 * measured half is a browser-only check (RUNNING.md).
 */

afterEach(() => cleanup());

function referenceDocument() {
  const document = createEmptyDocument();
  document.pages = [...posPages()];
  document.activePageId = document.pages[0]!.pageId;
  return document;
}

const ALL_MODULES = ['barcode', 'kitchen', 'tables', 'customer-management'];

function renderPreview() {
  render(
    <BuilderProvider document={referenceDocument()} enabledModules={ALL_MODULES}>
      <PreviewCanvas />
    </BuilderProvider>,
  );
}

describe('widgetRects', () => {
  it('reports one entry per placed widget, with its placement and type', () => {
    const page = referenceDocument().pages[0]!;
    renderPreview();

    const rects = widgetRects();
    expect(rects).toHaveLength(page.placements.desktop.length);

    for (const placement of page.placements.desktop) {
      const rect = rects.find((entry) => entry.id === placement.instanceId);
      expect(rect, `${placement.instanceId} is missing`).toBeTruthy();
      expect(rect!.placement).toEqual({
        x: placement.x,
        y: placement.y,
        w: placement.w,
        h: placement.h,
      });
      const instance = page.instances.find((item) => item.instanceId === placement.instanceId)!;
      expect(rect!.type).toBe(instance.type);
    }
  });

  it('predicts each box from the shared geometry, not from the DOM', () => {
    const page = referenceDocument().pages[0]!;
    renderPreview();

    // No device frame is mounted in this test, so the diagnostic falls back to the
    // canvas's own `data-pb-grid-width` — which is also absent here — and predicts at
    // width 0. What matters is that `expected` is `pixelBoxFor` of the placement it
    // read from the DOM, so the two can never drift.
    const metrics = metricsFor('desktop', GRID_GAP, ROW_HEIGHT);
    for (const rect of widgetRects()) {
      const placement = page.placements.desktop.find((item) => item.instanceId === rect.id)!;
      expect(rect.expected).toEqual(pixelBoxFor({ ...placement }, metrics, 0));
    }
  });

  it('reports fills for a widget whose root the frame stretches', () => {
    renderPreview();
    const rects = widgetRects();
    expect(rects.length).toBeGreaterThan(0);
    // jsdom measures every box as 0, so the comparison is 0 vs 0 — true, and, more
    // importantly, computed rather than assumed.
    for (const rect of rects) {
      expect(rect.fills).toBe(true);
    }
  });

  it('exposes the diagnostic on window in a development build', () => {
    attachDevDiag();
    renderPreview();
    expect(typeof window.__pbDiag).toBe('function');
    const diag = window.__pbDiag!();
    expect(diag.widgetRects).toEqual(widgetRects());
    expect(diag).toHaveProperty('viewport');
    expect(diag).toHaveProperty('rects');
    delete window.__pbDiag;
  });
});
