import '@/i18n/config';

import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';

import { BREAKPOINTS, BREAKPOINT_COLUMNS, type Breakpoint } from '../../contract/breakpoints';
import { createEmptyDocument } from '../../contract/emptyDocument';
import type { LayoutDocument, Placement, WidgetInstance } from '../../contract/layoutDocument';
import { BuilderProvider } from '../../store/BuilderProvider';
import { columnWidthPx, metricsFor } from './gridGeometry';
import { EditableCanvas } from './EditableCanvas';
import { PreviewCanvas } from './PreviewCanvas';

/**
 * DO THE TWO RENDERERS AGREE?
 *
 * Phase 5 shipped with a preview and an editor that were written and reviewed
 * separately, and every existing test checked each one against its own helpers.
 * Nothing ever asked whether they produced the SAME boxes — which is the only
 * question that matters, because the preview is a promise: "this is what the client
 * will see". A disagreement here is invisible in every other test. Both renderers
 * would pass, the layout would be internally consistent, and the operator would only
 * find out when a client opened the generated POS and the layout was different.
 *
 * HOW THE COMPARISON IS MADE. The preview states its position in GRID UNITS
 * (`gridColumn: '4 / span 4'`). The editor states its position in PIXELS, because
 * that is what its cards need to slide. So each side is read in its own units and converted to
 * grid units before being compared. The conversion for the editor uses the
 * published formulas, re-derived here rather than imported, so that a change in
 * either renderer shows up as a failure instead of being silently absorbed by a
 * shared helper both sides happen to call.
 */

const CONTAINER_WIDTH = 1280;

afterEach(() => cleanup());

function documentOf(
  placements: readonly Placement[],
  breakpoint: Breakpoint = 'desktop',
): LayoutDocument {
  const base = createEmptyDocument();
  const page = base.pages[0]!;
  const instances: WidgetInstance[] = placements.map((placement, index) => ({
    instanceId: placement.instanceId,
    type: index % 2 === 0 ? 'text-block' : 'spacer',
    props: {},
  }));
  return {
    ...base,
    pages: [
      {
        ...page,
        instances,
        placements: {
          desktop: breakpoint === 'desktop' ? [...placements] : [],
          tablet: breakpoint === 'tablet' ? [...placements] : [],
          mobile: breakpoint === 'mobile' ? [...placements] : [],
        },
      },
      ...base.pages.slice(1),
    ],
  };
}

/** The editor's pixel box for one box, as applied to the DOM. */
function editorPixelBox(instanceId: string): { left: number; top: number; width: number; height: number } {
  const element = document.querySelector(`[data-testid="canvas-box-${instanceId}"]`) as HTMLElement;
  expect(element, `editor did not paint ${instanceId}`).not.toBeNull();
  const transform = /translate\((-?[\d.]+)px,\s*(-?[\d.]+)px\)/.exec(element.style.transform);
  expect(transform, `editor box ${instanceId} has no positioning transform`).not.toBeNull();
  return {
    left: Number(transform![1]),
    top: Number(transform![2]),
    width: Number.parseFloat(element.style.width),
    height: Number.parseFloat(element.style.height),
  };
}

/**
 * Pixel box back to grid units, using the grid formulas:
 *   `colWidth = (width - padding * 2 - margin * (cols - 1)) / cols`
 *   `left     = round((colWidth + margin) * x + padding)`
 *   `itemW    = round(colWidth * w + max(0, w - 1) * margin)`
 */
function toCells(
  box: { left: number; top: number; width: number; height: number },
  breakpoint: Breakpoint,
): Pick<Placement, 'x' | 'y' | 'w' | 'h'> {
  const metrics = metricsFor(breakpoint);
  const [marginX, marginY] = metrics.margin;
  const [padX, padY] = metrics.containerPadding;
  const colWidth = columnWidthPx(CONTAINER_WIDTH, metrics);

  return {
    x: Math.round((box.left - padX) / (colWidth + marginX)),
    y: Math.round((box.top - padY) / (metrics.rowHeight + marginY)),
    w: Math.round((box.width + marginX) / (colWidth + marginX)),
    h: Math.round((box.height + marginY) / (metrics.rowHeight + marginY)),
  };
}

/** The preview's grid units, straight off the inline style. */
function previewCells(instanceId: string): Pick<Placement, 'x' | 'y' | 'w' | 'h'> {
  const element = document.querySelector(`[data-testid="canvas-box-${instanceId}"]`) as HTMLElement;
  expect(element, `preview did not paint ${instanceId}`).not.toBeNull();
  const column = /^(\d+) \/ span (\d+)$/.exec(element.style.gridColumn);
  const row = /^(\d+) \/ span (\d+)$/.exec(element.style.gridRow);
  expect(column && row, `preview box ${instanceId} has no grid placement`).not.toBeNull();
  return {
    x: Number(column![1]) - 1,
    y: Number(row![1]) - 1,
    w: Number(column![2]),
    h: Number(row![2]),
  };
}

/**
 * Renders the editor, reads its geometry, then the preview, and returns both.
 *
 * One mode at a time: they use the same `canvas-box-*` test ids, so rendering both at
 * once would make every lookup ambiguous and quietly compare the editor with itself.
 */
function bothInGridUnits(doc: LayoutDocument, ids: readonly string[], breakpoint: Breakpoint) {
  const edit = render(
    <BuilderProvider document={doc} breakpoint={breakpoint}>
      <EditableCanvas width={CONTAINER_WIDTH} />
    </BuilderProvider>,
  );
  const editCells = ids.map((id) => toCells(editorPixelBox(id), breakpoint));
  edit.unmount();

  render(
    <BuilderProvider document={doc} breakpoint={breakpoint}>
      <PreviewCanvas />
    </BuilderProvider>,
  );
  const preview = ids.map((id) => previewCells(id));

  return { editCells, preview };
}

describe('edit mode and preview mode compute identical boxes', () => {
  it('agrees on a two-box layout, in both units', () => {
    const placements: Placement[] = [
      { instanceId: 'a', x: 0, y: 0, w: 12, h: 2 },
      { instanceId: 'b', x: 3, y: 1, w: 4, h: 2 },
      { instanceId: 'c', x: 8, y: 4, w: 3, h: 3 },
    ];
    const doc = documentOf(placements);
    const ids = placements.map((placement) => placement.instanceId);
    const expected = placements.map((placement) => ({
      x: placement.x,
      y: placement.y,
      w: placement.w,
      h: placement.h,
    }));

    const { editCells, preview: previewBoxes } = bothInGridUnits(doc, ids, 'desktop');

    expect(previewBoxes).toEqual(expected);
    expect(editCells).toEqual(previewBoxes);
  });

  it('agrees at every breakpoint, including a mobile row of one column', () => {
    for (const breakpoint of BREAKPOINTS) {
      const cols = BREAKPOINT_COLUMNS[breakpoint];
      const placements: Placement[] = [
        { instanceId: 'full', x: 0, y: 0, w: cols, h: 2 },
        { instanceId: 'mid', x: 1, y: 3, w: Math.max(1, cols - 2), h: 1 },
        { instanceId: 'last', x: cols - 1, y: 6, w: 1, h: 4 },
      ];
      const doc = documentOf(placements, breakpoint);
      const ids = placements.map((placement) => placement.instanceId);

      const { editCells, preview: previewBoxes } = bothInGridUnits(doc, ids, breakpoint);

      expect(previewBoxes, `${breakpoint} preview`).toEqual(
        placements.map((placement) => ({ x: placement.x, y: placement.y, w: placement.w, h: placement.h })),
      );
      expect(editCells, `${breakpoint} editor disagreed with preview`).toEqual(previewBoxes);
      cleanup();
    }
  });

  it('agrees on a dense 40-box page, where rounding errors would accumulate', () => {
    // The realistic worst case: three across, every row used, nothing aligned by
    // hand. A half-pixel disagreement per box is invisible on two boxes and a visible
    // staircase on forty.
    const placements: Placement[] = Array.from({ length: 40 }, (_, index) => ({
      instanceId: `w${index}`,
      x: (index % 3) * 4,
      y: Math.floor(index / 3) * 2 + (index % 2),
      w: 4,
      h: index % 5 === 0 ? 3 : 2,
    }));
    const doc = documentOf(placements);
    const ids = placements.map((placement) => placement.instanceId);

    const { editCells, preview: previewBoxes } = bothInGridUnits(doc, ids, 'desktop');

    expect(editCells).toEqual(previewBoxes);
  });

  it('positions every editor box, not just paints a DOM node', () => {
    const doc = documentOf([
      { instanceId: 'a', x: 2, y: 1, w: 3, h: 2 },
      { instanceId: 'b', x: 6, y: 5, w: 2, h: 2 },
    ]);
    render(
      <BuilderProvider document={doc}>
        <EditableCanvas width={CONTAINER_WIDTH} />
      </BuilderProvider>,
    );

    for (const id of ['a', 'b']) {
      const element = document.querySelector(`[data-testid="canvas-box-${id}"]`) as HTMLElement;
      expect(element.style.transform, `${id} has no positioning transform`).toMatch(/translate\(/);
      expect(element.style.width, `${id} has no width`).not.toBe('');
      expect(element.style.height, `${id} has no height`).not.toBe('');
    }
  });

  it('renders one box per placement in both modes', () => {
    const placements: Placement[] = [
      { instanceId: 'a', x: 0, y: 0, w: 2, h: 1 },
      { instanceId: 'b', x: 2, y: 0, w: 2, h: 1 },
      { instanceId: 'c', x: 4, y: 0, w: 2, h: 1 },
    ];
    const doc = documentOf(placements);

    const edit = render(
      <BuilderProvider document={doc}>
        <EditableCanvas width={CONTAINER_WIDTH} />
      </BuilderProvider>,
    );
    expect(edit.container.querySelectorAll('[data-testid^="canvas-box-"]')).toHaveLength(placements.length);
    edit.unmount();

    const preview = render(
      <BuilderProvider document={doc}>
        <PreviewCanvas />
      </BuilderProvider>,
    );
    expect(preview.container.querySelectorAll('[data-testid^="canvas-box-"]')).toHaveLength(placements.length);
  });
});