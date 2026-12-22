import '@/i18n/config';

import { afterEach, describe, expect, it } from 'vitest';
import { useEffect } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

import { BuilderProvider } from '../../store/BuilderProvider';
import { useBuilderDispatch, useBuilderState } from '../../store/builderContext';
import { currentDocument, type BuilderState } from '../../store/reducer';
import { createEmptyDocument } from '../../contract/emptyDocument';
import { posPages } from '../../templates/posPages';
import { gridAreaSize } from '../device/frameSize';
import { PRESET_SIZES } from '../device/presets';
import {
  canvasHeightFor,
  EXACT_FIT_MAX_ROWS,
  FRAME_PADDING,
  fittedRowHeight,
  GRID_GAP,
  MIN_FIT_ROW_HEIGHT,
  ROW_HEIGHT,
} from '../canvas/gridMetrics';
import { usedRows } from '../canvas/gridGeometry';
import { StyleControls } from './StyleControls';

let latest: BuilderState | null = null;
let dispatchRef: ReturnType<typeof useBuilderDispatch> | null = null;
function Probe() {
  latest = useBuilderState();
  const dispatch = useBuilderDispatch();
  useEffect(() => {
    dispatchRef = dispatch;
  }, [dispatch]);
  return null;
}

afterEach(() => cleanup());

describe('Apparence > Style > Navigation', () => {
  it('switches the shell sidebar with one undo entry per change', () => {
    render(
      <BuilderProvider document={{ ...createEmptyDocument(), pages: [...posPages()], activePageId: 'sales' }}>
        <Probe />
        <StyleControls />
      </BuilderProvider>,
    );
    expect(screen.getByTestId('style-navigation-rail')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByTestId('style-navigation-top'));
    expect(currentDocument(latest!).shell).toEqual({ sidebar: 'top' });
    expect(latest!.history.past).toHaveLength(1);
    fireEvent.click(screen.getByTestId('style-navigation-labeled'));
    expect(currentDocument(latest!).shell).toEqual({ sidebar: 'labeled' });
    expect(latest!.history.past).toHaveLength(2);
    // Re-selecting the current one is not a change.
    fireEvent.click(screen.getByTestId('style-navigation-labeled'));
    expect(latest!.history.past).toHaveLength(2);
    act(() => dispatchRef!({ type: 'history/undo' }));
    expect(currentDocument(latest!).shell).toEqual({ sidebar: 'top' });
  });
});

describe("the 'top' shell keeps the Sales page inside the frame", () => {
  const sales = posPages().find((page) => page.pageId === 'sales')!;
  const rows = usedRows(sales.placements.desktop);

  it.each(['rail', 'labeled', 'top'] as const)('Classique Sales fits the %s grid area without scrolling', (sidebar) => {
    const { width, height } = PRESET_SIZES.standard;
    const area = gridAreaSize(width, height, sidebar);
    expect(rows).toBeLessThanOrEqual(EXACT_FIT_MAX_ROWS);
    const rowHeight = fittedRowHeight(area.height, rows, GRID_GAP);
    expect(rowHeight).toBeGreaterThanOrEqual(MIN_FIT_ROW_HEIGHT);
    // The whole page, padding included, is no taller than the grid area: nothing
    // is pushed below the frame, so no widget is clipped or needs scrolling.
    expect(canvasHeightFor(rows, GRID_GAP, rowHeight) + FRAME_PADDING * 2).toBeLessThanOrEqual(area.height);
  });

  it('keeps the rail exactly as before (22px rows), and a tall Dashboard still scrolls on real rows', () => {
    const { width, height } = PRESET_SIZES.standard;
    expect(fittedRowHeight(gridAreaSize(width, height, 'rail').height, rows, GRID_GAP)).toBe(ROW_HEIGHT);
    expect(fittedRowHeight(gridAreaSize(width, height, 'top').height, 27, GRID_GAP)).toBe(ROW_HEIGHT);
  });
});

describe('Apparence > Style > Tone (sidebar colour)', () => {
  const docWith = (shell?: { sidebar: 'rail' | 'labeled' | 'top'; tone?: 'brand' | 'light' }) => ({
    ...createEmptyDocument(),
    pages: [...posPages()],
    activePageId: 'sales',
    ...(shell ? { shell } : {}),
  });

  it('switches Brand / Light with one undo entry per change; Brand is stored as no tone', () => {
    render(
      <BuilderProvider document={docWith()}>
        <Probe />
        <StyleControls />
      </BuilderProvider>,
    );
    expect(screen.getByTestId('style-tone-brand')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByTestId('style-tone-light'));
    expect(currentDocument(latest!).shell).toEqual({ sidebar: 'rail', tone: 'light' });
    expect(latest!.history.past).toHaveLength(1);
    expect(screen.getByTestId('style-tone-light')).toHaveAttribute('aria-pressed', 'true');
    // Re-selecting the current tone is not a change.
    fireEvent.click(screen.getByTestId('style-tone-light'));
    expect(latest!.history.past).toHaveLength(1);
    fireEvent.click(screen.getByTestId('style-tone-brand'));
    expect(currentDocument(latest!).shell).toEqual({ sidebar: 'rail' });
    expect(latest!.history.past).toHaveLength(2);
    act(() => dispatchRef!({ type: 'history/undo' }));
    expect(currentDocument(latest!).shell).toEqual({ sidebar: 'rail', tone: 'light' });
  });

  it('changing the navigation keeps the tone, and changing the tone keeps the navigation', () => {
    render(
      <BuilderProvider document={docWith({ sidebar: 'rail', tone: 'light' })}>
        <Probe />
        <StyleControls />
      </BuilderProvider>,
    );
    fireEvent.click(screen.getByTestId('style-navigation-top'));
    expect(currentDocument(latest!).shell).toEqual({ sidebar: 'top', tone: 'light' });
    fireEvent.click(screen.getByTestId('style-tone-brand'));
    expect(currentDocument(latest!).shell).toEqual({ sidebar: 'top' });
    expect(latest!.history.past).toHaveLength(2);
  });

  it('applying a design sets both navigation and tone; a colour theme never changes either', async () => {
    const { DESIGNS, designById } = await import('../../designs/registry');
    const { applyDesign, designStatus } = await import('../../designs/applyDesign');
    const { THEME_PRESETS } = await import('../../templates/themePresets');
    const { themeApplyActions } = await import('./themeActions');
    render(
      <BuilderProvider document={docWith()}>
        <Probe />
        <StyleControls />
      </BuilderProvider>,
    );
    for (const design of DESIGNS) {
      act(() => dispatchRef!({ type: 'document/replace', document: applyDesign(currentDocument(latest!), design) }));
      const shell = currentDocument(latest!).shell!;
      expect(shell.sidebar).toBe(design.shell.sidebar);
      expect(shell.tone ?? 'brand').toBe(design.shell.tone ?? 'brand');
      expect(screen.getByTestId(`style-navigation-${design.shell.sidebar}`)).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByTestId(`style-tone-${design.shell.tone ?? 'brand'}`)).toHaveAttribute('aria-pressed', 'true');
      for (const preset of THEME_PRESETS) {
        act(() => {
          for (const action of themeApplyActions(currentDocument(latest!).tokens, preset, `theme-${preset.id}`)) dispatchRef!(action);
        });
        expect(currentDocument(latest!).shell).toEqual(shell);
      }
    }
    // Light then back to Brand on a brand design: the design still reads "applied".
    const classique = designById('classique')!;
    act(() => dispatchRef!({ type: 'document/replace', document: applyDesign(currentDocument(latest!), classique) }));
    fireEvent.click(screen.getByTestId('style-tone-light'));
    expect(designStatus(currentDocument(latest!), classique)).toBe('customised');
    fireEvent.click(screen.getByTestId('style-tone-brand'));
    expect(designStatus(currentDocument(latest!), classique)).toBe('applied');
  });
});

describe('Apparence > Style > Côté de la barre (sidebar side)', () => {
  const docWith = (shell?: { sidebar: 'rail' | 'labeled' | 'top'; side?: 'left' | 'right' }) => ({
    ...createEmptyDocument(),
    pages: [...posPages()],
    activePageId: 'sales',
    ...(shell ? { shell } : {}),
  });

  it('switches Left / Right with one undo entry per change; Left is stored as no side', () => {
    render(
      <BuilderProvider document={docWith()}>
        <Probe />
        <StyleControls />
      </BuilderProvider>,
    );
    expect(screen.getByTestId('style-side-left')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByTestId('style-side-right'));
    expect(currentDocument(latest!).shell).toEqual({ sidebar: 'rail', side: 'right' });
    expect(latest!.history.past).toHaveLength(1);
    fireEvent.click(screen.getByTestId('style-side-right'));
    expect(latest!.history.past).toHaveLength(1);
    fireEvent.click(screen.getByTestId('style-side-left'));
    expect(currentDocument(latest!).shell).toEqual({ sidebar: 'rail' });
    act(() => dispatchRef!({ type: 'history/undo' }));
    expect(currentDocument(latest!).shell).toEqual({ sidebar: 'rail', side: 'right' });
  });

  it('is hidden for the top navigation, and the right side comes back with the sidebar', () => {
    render(
      <BuilderProvider document={docWith({ sidebar: 'labeled', side: 'right' })}>
        <Probe />
        <StyleControls />
      </BuilderProvider>,
    );
    expect(screen.getByTestId('style-side-right')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByTestId('style-navigation-top'));
    expect(screen.queryByTestId('style-side-right')).toBeNull();
    fireEvent.click(screen.getByTestId('style-navigation-rail'));
    expect(currentDocument(latest!).shell).toEqual({ sidebar: 'rail', side: 'right' });
    expect(screen.getByTestId('style-side-right')).toHaveAttribute('aria-pressed', 'true');
  });
});
