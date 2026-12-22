import { describe, expect, it } from 'vitest';

import { BREAKPOINTS, type Breakpoint } from '../../contract/breakpoints';
import type { Placement } from '../../contract/layoutDocument';

import {
  columnWidthPx,
  contentHeightFor,
  metricsFor,
  pixelBoxFor,
  usedRows,
} from './gridGeometry';

/** The pixel maths the editor, the preview and the generated till share. */

/** A spread of boxes: edges, full width, single cell, and interior positions. */
const SAMPLES: readonly Placement[] = [
  { instanceId: 'a', x: 0, y: 0, w: 1, h: 1 },
  { instanceId: 'b', x: 0, y: 0, w: 12, h: 3 },
  { instanceId: 'c', x: 11, y: 0, w: 1, h: 1 },
  { instanceId: 'd', x: 4, y: 7, w: 8, h: 9 },
  { instanceId: 'e', x: 2, y: 15, w: 7, h: 6 },
  { instanceId: 'f', x: 0, y: 40, w: 3, h: 3 },
  { instanceId: 'g', x: 7, y: 15, w: 5, h: 1 },
  { instanceId: 'h', x: 1, y: 2, w: 2, h: 4 },
];

const WIDTHS = [320, 480, 640, 768, 1024, 1280, 1600];

describe('canvas geometry', () => {
  it.each(BREAKPOINTS)('gives every box its columns, rows and the gutters between them at %s', (breakpoint: Breakpoint) => {
    const metrics = metricsFor(breakpoint);
    for (const containerWidth of WIDTHS) {
      const column = columnWidthPx(containerWidth, metrics);
      for (const sample of SAMPLES.filter((box) => box.x + box.w <= metrics.cols)) {
        expect(pixelBoxFor(sample, metrics, containerWidth)).toEqual({
          left: Math.round(metrics.containerPadding[0] + sample.x * (column + metrics.margin[0])),
          top: Math.round(metrics.containerPadding[1] + sample.y * (metrics.rowHeight + metrics.margin[1])),
          width: Math.round(sample.w * column + (sample.w - 1) * metrics.margin[0]),
          height: Math.round(sample.h * metrics.rowHeight + (sample.h - 1) * metrics.margin[1]),
        });
      }
    }
  });

  it('computes the column width from the usable width', () => {
    for (const breakpoint of BREAKPOINTS) {
      const metrics = metricsFor(breakpoint);
      for (const containerWidth of WIDTHS) {
        const [marginX] = metrics.margin;
        const usable = containerWidth - metrics.containerPadding[0] * 2;
        const expected = (usable - marginX * (metrics.cols - 1)) / metrics.cols;
        expect(columnWidthPx(containerWidth, metrics)).toBe(expected);
      }
    }
  });

  it('puts the first box at the container padding, not at the gutter', () => {
    const metrics = metricsFor('desktop');
    const box = pixelBoxFor(SAMPLES[0]!, metrics, 1280);
    // A first cell flush against the edge would look like the canvas frame's own
    // padding had collapsed, which is a visible defect in every screenshot.
    expect(box.left).toBe(metrics.containerPadding[0]);
    expect(box.top).toBe(metrics.containerPadding[1]);
  });

  it('leaves no gutter at the outer edges of a full-width box', () => {
    const metrics = metricsFor('desktop');
    const full = pixelBoxFor(SAMPLES[1]!, metrics, 1280);
    const inner = 1280 - metrics.containerPadding[0] * 2;
    // 12 columns plus 11 gutters exactly fills the usable width.
    expect(full.width).toBe(inner);
    expect(full.left + full.width).toBe(1280 - metrics.containerPadding[0]);
  });
});

describe('canvas height', () => {
  it('adds the bottom padding to the rows and their gutters', () => {
    const metrics = metricsFor('desktop');
    const [marginY] = metrics.margin;
    const rows = 5;
    expect(contentHeightFor(rows, metrics)).toBe(
      rows * metrics.rowHeight + (rows - 1) * marginY + metrics.containerPadding[1] * 2,
    );
  });

  it('is never shorter than one row plus padding', () => {
    const metrics = metricsFor('desktop');
    expect(contentHeightFor(1, metrics)).toBeGreaterThan(metrics.rowHeight);
  });

  it('reports the lowest bottom edge as the used rows', () => {
    expect(usedRows([])).toBe(0);
    expect(usedRows([{ instanceId: 'a', x: 0, y: 3, w: 1, h: 4 }])).toBe(7);
  });
});
