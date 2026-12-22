import { useMemo } from 'react';

import { isDarkPalette } from '../widgets/tokens';
import type { Breakpoint } from '../contract/breakpoints';
import type { LayoutDocument, Placement } from '../contract/layoutDocument';

import { useBuilderState } from './builderContext';
import { placementsFor } from './guardrails';
import type { CanvasMode } from './actions';
import type { BuilderProblem } from './problems';
import type { BuilderState } from './reducer';
import { currentDocument } from './reducer';

/**
 * Selector hooks.
 *
 * Each hook returns the narrowest useful slice and is memoized with
 * `useMemo`, so a Phase 4 memoized widget only re-renders when its own
 * placement or props actually change. This is what keeps a 12-column drag from
 * repainting every widget on the page.
 */

/**
 * The page in view.
 *
 * The document's `activePageId` is the authority, EXCEPT while the preview
 * sidebar has driven navigation: then `ui.currentPageId` (UI-only, never a
 * document edit) overrides it, so browsing the preview never dirties the layout.
 * A stale override — a page id no longer present after an import or a delete —
 * falls through to the document rather than blanking the canvas.
 */
export function useActivePage(): LayoutDocument['pages'][number] {
  const state = useBuilderState();
  const document = currentDocument(state);
  const override = state.ui.currentPageId;
  return useMemo(() => {
    const target = override ?? document.activePageId;
    return document.pages.find((page) => page.pageId === target) ?? document.pages[0]!;
  }, [document, override]);
}

/**
 * The document's design tokens.
 *
 * Tokens live on the DOCUMENT, not the page: a colour or a font is a property of
 * the client's brand, so changing it must not be a per-page edit.
 */
export function useDesignTokens(): LayoutDocument['tokens'] {
  return currentDocument(useBuilderState()).tokens;
}

/**
 * The tokens the CANVASES render: `ui.previewTokens` when the Theme panel's
 * preset hover-to-preview is showing, otherwise the authored document tokens.
 *
 * Deliberately different from `useDesignTokens` (which the editors that WRITE
 * tokens read): an inspector or panel must edit the real document tokens even
 * while a hover preview is on screen, so preview and edit never fight over one
 * value.
 */
export function effectiveTokensFor(state: BuilderState): LayoutDocument['tokens'] {
  return state.ui.previewTokens ?? currentDocument(state).tokens;
}

export function useEffectiveTokens(): LayoutDocument['tokens'] {
  const state = useBuilderState();
  return effectiveTokensFor(state);
}

/**
 * Light or dark, as the POS will show the document (and a theme being hovered): a dark
 * theme is dark; else the saved « Clair / Sombre / Auto » decides (auto previews in
 * light: the client's computer decides there); else the UI-only preview flag.
 */
export function previewModeFor(state: BuilderState): 'light' | 'dark' {
  if (isDarkPalette(effectiveTokensFor(state))) return 'dark';
  const { appearance } = currentDocument(state);
  if (appearance) return appearance === 'dark' ? 'dark' : 'light';
  return state.ui.previewMode;
}

export function usePreviewMode(): 'light' | 'dark' {
  return previewModeFor(useBuilderState());
}

/** Placements for the active page at the current breakpoint. */
export function useActivePlacements(): readonly Placement[] {
  const page = useActivePage();
  const { ui } = useBuilderState();
  return useMemo(() => placementsFor(page, ui.breakpoint), [page, ui.breakpoint]);
}

/**
 * One widget's placement at the current breakpoint, or `null` when the
 * breakpoint has no layout for it yet. Missing placements are legal in the
 * document, so callers must handle `null` rather than assume.
 */
export function usePlacement(instanceId: string): Placement | null {
  const placements = useActivePlacements();
  return useMemo(
    () => placements.find((placement) => placement.instanceId === instanceId) ?? null,
    [placements, instanceId],
  );
}

/** Currently selected instance id, or `null`. */
export function useSelectedInstanceId(): string | null {
  return useBuilderState().ui.selectedInstanceId;
}

/** The selected widget instance, or `null` when nothing is selected. */
export function useSelectedInstance() {
  const page = useActivePage();
  const selectedId = useSelectedInstanceId();
  return useMemo(
    () => page.instances.find((instance) => instance.instanceId === selectedId) ?? null,
    [page, selectedId],
  );
}

export function useCurrentBreakpoint(): Breakpoint {
  return useBuilderState().ui.breakpoint;
}

/** Instances split by whether their module is currently licensed. */
export function useModuleAvailability() {
  const page = useActivePage();
  const { ui } = useBuilderState();
  return useMemo(() => {
    const enabled = new Set(ui.enabledModules);
    return {
      visible: page.instances.filter(
        (instance) => !instance.suspended && instanceVisible(instance.requiresModule, enabled),
      ),
      suspended: page.instances.filter((instance) => instance.suspended),
    };
  }, [page, ui.enabledModules]);
}

function instanceVisible(
  requiresModule: readonly string[] | undefined,
  enabled: ReadonlySet<string>,
): boolean {
  if (!requiresModule || requiresModule.length === 0) return true;
  return requiresModule.some((module) => enabled.has(module));
}

export function useCanUndo(): boolean {
  return useBuilderState().history.past.length > 0;
}

export function useCanRedo(): boolean {
  return useBuilderState().history.future.length > 0;
}

export function useIsDirty(): boolean {
  return useBuilderState().ui.dirty;
}

/** Guardrail problems from the most recent refused commit. */
export function useGuardrailProblems(): readonly BuilderProblem[] {
  return useBuilderState().lastProblems;
}

/**
 * Every currently selected instance id, for alignment, multi-delete and the
 * selection overlay. Returns the array by reference when nothing changed, so a
 * memoized consumer is not re-rendered by an unrelated dispatch.
 */
export function useSelectedInstanceIds(): readonly string[] {
  return useBuilderState().ui.selectedInstanceIds;
}

/** True when exactly one widget is selected, which is when the align bar shows. */
export function useSelectionCount(): number {
  return useBuilderState().ui.selectedInstanceIds.length;
}

/** Edit or preview. */
export function useCanvasMode(): CanvasMode {
  return useBuilderState().ui.mode;
}

/** Canvas zoom, as a percentage. */
export function useZoom(): number {
  return useBuilderState().ui.zoom;
}
