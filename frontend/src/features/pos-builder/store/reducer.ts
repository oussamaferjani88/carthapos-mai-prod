import { nextShell, sameShell, shellOf } from '../contract/shell';
import type { Breakpoint } from '../contract/breakpoints';
import { DEFAULT_BREAKPOINT } from '../contract/breakpoints';
import type { DesignTokens } from '../contract/designTokens';
import type { LayoutDocument, Placement, WidgetInstance } from '../contract/layoutDocument';
import type { PreviewContext } from '../widgets/visibility';
import type { PreviewMode } from '../widgets/tokens';
import { isModuleSetAvailable } from '../registry/moduleIds';
import { applyTemplate } from '../templates/sectorTemplates';

import type { BuilderAction, CanvasMode } from './actions';
import { DEFAULT_ZOOM, MAX_ZOOM, MIN_ZOOM } from './actions';
import { copyPlacementsFor } from './align';
import {
  columnsFor as columnsForBreakpoint,
  dedupeSingletons,
  enforceGuardrails,
  markSuspended,
  partitionByAvailability,
} from './guardrails';
import {
  createHistory,
  pushHistory,
  redoHistory,
  undoHistory,
  type BuilderHistory,
} from './history';
import { syncLocks } from './locking';
import { isEssential, placementsWithNewCard, sectionContextFor } from './sectionOps';
import { removeCard } from './sections';
import { fromPlacement, problem, type BuilderProblem, type BuilderProblemCode } from './problems';

/**
 * The single reducer. Pure, so it is testable without React and safe to call
 * from a `useReducer`.
 *
 * The reducer owns THREE things:
 *   - `document`: the authored layout, the only thing that is persisted.
 *   - `ui`: selection, current breakpoint, zoom, mode, dirty flag, and the module
 *     set used for gating. `ui` is deliberately kept out of history so selecting
 *     a widget is never undoable.
 *   - `lastProblems`: guardrail rejections, which the canvas surfaces as a
 *     non-blocking message instead of swallowing them.
 *
 * AUTHORITATIVE GEOMETRY. The canvas proposes; this decides. Every action
 * that carries geometry — `layout/commit`, `widget/add`,
 * `layout/copyFromBreakpoint` — funnels through {@link applyPlacements}, so there
 * is exactly one place where a proposal is clamped, adjusted or refused, and
 * exactly one place that writes `page.placements`.
 */

export interface BuilderUiState {
  readonly selectedInstanceId: string | null;
  /**
   * Every selected id, for multi-select. `selectedInstanceId` mirrors the last one
   * clicked so single-selection consumers (the inspector) need no change; the
   * array is the authority for alignment and multi-delete.
   */
  readonly selectedInstanceIds: readonly string[];
  readonly breakpoint: Breakpoint;
  readonly dirty: boolean;
  /** Canonical module ids the client's license enables. */
  readonly enabledModules: readonly string[];
  /**
   * The preview-as context set from the top bar: the role, order type and
   * pinned time the canvases evaluate visibility against. Absent members mean
   * "not pinned" — the evaluator then fails role/orderType rules (and `timeOfDay`
   * falls back to the current local time when the operator did not pin one). UI
   * ONLY: never persisted, never a document property.
   */
  readonly previewContext: PreviewContext;
  /**
   * The light/dark palette the canvas frame previews with. UI ONLY, exactly like
   * `previewContext`: the POS emits one flat palette and dark is a preview
   * choice (see `widgets/tokens.ts` `withDarkPalette`), so this is never written
   * to the document and never part of a history entry.
   */
  readonly previewMode: PreviewMode;
  /**
   * A WIP token set shown on the canvas ONLY, driven by the Theme panel's
   * preset hover-to-preview. UI ONLY, never persisted, never dirty, never
   * undoable; applying a preset republishes real `tokens/set` dispatches.
   */
  readonly previewTokens: DesignTokens | null;
  /** Zoom as a percentage of the 1:1 canvas. */
  readonly zoom: number;
  /**
   * The page the PREVIEW shows, when the device sidebar has driven it. `null`
   * means "follow the document's active page". UI ONLY, like `zoom`: it is never
   * persisted, never dirties the document and never enters a history entry, so
   * navigating the preview cannot be undone as if it were an edit.
   */
  readonly currentPageId: string | null;
  readonly mode: CanvasMode;
}

export interface BuilderState {
  readonly history: BuilderHistory;
  readonly ui: BuilderUiState;
  /** Last guardrail failure, surfaced by the Phase 5 canvas. */
  readonly lastProblems: readonly BuilderProblem[];
}

export interface BuilderInit {
  /** The page to open on; the first one when absent. */
  readonly currentPageId?: string | null;
  readonly document: LayoutDocument;
  readonly enabledModules?: readonly string[];
  readonly breakpoint?: Breakpoint;
}

export function createInitialState(init: BuilderInit): BuilderState {
  return {
    history: createHistory(init.document),
    ui: {
      selectedInstanceId: null,
      selectedInstanceIds: [],
      breakpoint: init.breakpoint ?? init.document.defaultBreakpoint ?? DEFAULT_BREAKPOINT,
      dirty: false,
      enabledModules: init.enabledModules ?? [],
      previewContext: {},
      previewMode: 'light',
      previewTokens: null,
      zoom: DEFAULT_ZOOM,
      currentPageId: init.currentPageId ?? null,
      mode: 'edit',
    },
    lastProblems: [],
  };
}

/** The document currently displayed. */
export function currentDocument(state: BuilderState): LayoutDocument {
  return state.history.present as LayoutDocument;
}

/** Replaces one page, leaving the rest of the document alone. */
function withPage(
  document: LayoutDocument,
  pageId: string,
  update: (page: LayoutDocument['pages'][number]) => LayoutDocument['pages'][number],
): LayoutDocument {
  return {
    ...document,
    pages: document.pages.map((page) => (page.pageId === pageId ? update(page) : page)),
  };
}

function withPlacements(
  document: LayoutDocument,
  pageId: string,
  breakpoint: Breakpoint,
  placements: readonly Placement[],
): LayoutDocument {
  return withPage(document, pageId, (page) => ({
    ...page,
    placements: { ...page.placements, [breakpoint]: [...placements] },
  }));
}

/** Label shown on the undo button, per action. */
function labelFor(action: BuilderAction): string {
  switch (action.type) {
    case 'document/replace':
      return 'load';
    case 'tokens/set':
      return `tokens.${action.group}`;
    case 'shell/set':
      return 'shell';
    case 'appearance/set':
      return 'appearance';
    case 'page/activate':
      return 'activatePage';
    case 'page/upsert':
      return 'savePage';
    case 'page/remove':
      return 'deletePage';
    case 'widget/add':
      return `add:${action.instance.type}`;
    case 'widget/updateProps':
      return 'editProps';
    case 'widget/remove':
      return 'deleteWidget';
    case 'widget/duplicate':
      return 'duplicateWidget';
    case 'widget/setLocked':
      return action.locked ? 'lockWidget' : 'unlockWidget';
    case 'widget/rename':
      return 'renameWidget';
    case 'layout/commit':
      return `move:${action.breakpoint}`;
    case 'layout/copyFromBreakpoint':
      return 'copyLayout';
    case 'layout/autoGenerate':
      return `autoGenerate:${action.templateId}`;
    case 'breakpoint/set':
      return 'breakpoint';
    case 'ui/setMode':
      return 'mode';
    case 'ui/setCurrentPage':
      return 'currentPage';
    case 'ui/setZoom':
      return 'zoom';
    case 'save/markClean':
      return 'save';
    default:
      return action.type;
  }
}

/** True when the action mutates the document and therefore earns a history slot. */
function isDocumentEdit(action: BuilderAction): boolean {
  return (
    action.type !== 'widget/select' &&
    action.type !== 'widget/selectMany' &&
    action.type !== 'ui/setMode' &&
    action.type !== 'ui/setPreviewContext' &&
    action.type !== 'ui/setPreviewMode' &&
    action.type !== 'ui/setPreviewTokens' &&
    action.type !== 'ui/setCurrentPage' &&
    action.type !== 'ui/setZoom' &&
    action.type !== 'save/markClean'
  );
}

/** The gesture id an action carries, if any. Drives history coalescing. */
function gestureOf(action: BuilderAction): string | undefined {
  // `widget/updateProps` coalesces for the same reason `layout/commit` does: a text
  // field fires on every keystroke and a slider fires on every step of the drag, so
  // without an id each character would be its own undo entry.
  if (
    action.type === 'layout/commit' ||
    action.type === 'widget/add' ||
    action.type === 'widget/updateProps' ||
    action.type === 'widget/updateStyle' ||
    // Theme/Brand panel gestures: a typing burst, a colour picker drag, one
    // slider drag and a preset apply (which spans several groups) each mint ONE
    // id so a whole interaction undoes in a single step.
    action.type === 'tokens/set'
  ) {
    return action.gestureId;
  }
  // Optional on `widget/remove`: a plain single delete carries nothing, while a
  // multi-select delete shares one id across its removals and undoes in one step.
  if (action.type === 'widget/remove') return action.gestureId;
  return undefined;
}

export function builderReducer(state: BuilderState, action: BuilderAction): BuilderState {
  // History commands operate on the ring and never touch `ui`.
  if (action.type === 'history/undo') {
    const { history, changed } = undoHistory(state.history);
    return changed ? { ...state, history, lastProblems: [] } : state;
  }
  if (action.type === 'history/redo') {
    const { history, changed } = redoHistory(state.history);
    return changed ? { ...state, history, lastProblems: [] } : state;
  }

  if (action.type === 'widget/select') {
    // Selection is UI state, so it is deliberately NOT undoable.
    if (action.mode === 'toggle') {
      const current = state.ui.selectedInstanceIds;
      const next = action.instanceId === null ? [] : toggle(current, action.instanceId);
      return {
        ...state,
        ui: { ...state.ui, selectedInstanceIds: next, selectedInstanceId: next.at(-1) ?? null },
      };
    }
    const ids = action.instanceId === null ? [] : [action.instanceId];
    return {
      ...state,
      ui: { ...state.ui, selectedInstanceIds: ids, selectedInstanceId: action.instanceId },
    };
  }

  if (action.type === 'widget/selectMany') {
    // Preserve the given order, drop duplicates, and drop ids not on the page.
    const document = currentDocument(state);
    const page = document.pages.find((candidate) => candidate.pageId === action.pageId);
    const known = new Set((page?.instances ?? []).map((instance) => instance.instanceId));
    const ids = [...new Set(action.instanceIds)].filter((id) => known.has(id));
    return {
      ...state,
      ui: { ...state.ui, selectedInstanceIds: ids, selectedInstanceId: ids.at(-1) ?? null },
    };
  }

  if (action.type === 'breakpoint/set') {
    // UI-only, NOT undoable: recording it would push a byte-identical snapshot
    // and burn one of the 100 history slots the user needs for real edits.
    if (action.breakpoint === state.ui.breakpoint) return state;
    return { ...state, ui: { ...state.ui, breakpoint: action.breakpoint } };
  }

  if (action.type === 'ui/setMode') {
    if (action.mode === state.ui.mode) return state;
    return { ...state, ui: { ...state.ui, mode: action.mode } };
  }

  if (action.type === 'ui/setPreviewContext') {
    if (Object.is(action.previewContext, state.ui.previewContext)) return state;
    return { ...state, ui: { ...state.ui, previewContext: action.previewContext } };
  }

  if (action.type === 'ui/setCurrentPage') {
    // UI-only, NOT undoable and NOT dirty: it selects which existing page the
    // preview shows, not what that page contains.
    if (action.pageId === state.ui.currentPageId) return state;
    return { ...state, ui: { ...state.ui, currentPageId: action.pageId } };
  }

  if (action.type === 'ui/setZoom') {
    // Clamped rather than refused: a zoom slider that refuses 160% feels broken,
    // and the clamp keeps RGL's drag maths in a range it was sized for.
    const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(action.zoom)));
    if (zoom === state.ui.zoom) return state;
    return { ...state, ui: { ...state.ui, zoom } };
  }

  if (action.type === 'save/markClean') {
    return state.ui.dirty ? { ...state, ui: { ...state.ui, dirty: false } } : state;
  }

  const document = currentDocument(state);

  switch (action.type) {
    case 'document/replace': {
      // Dirty because the imported document differs from what was last saved,
      // so the user must not lose the import by closing without prompting.
      const next = {
        ...state,
        ui: {
          ...state.ui,
          dirty: true,
          selectedInstanceId: null,
          selectedInstanceIds: [],
          // Stay on the page being looked at (picking a model must not throw the owner back
          // to the dashboard), unless the new document does not have it.
          currentPageId: action.document.pages.some((page) => page.pageId === state.ui.currentPageId) ? state.ui.currentPageId : null,
        },
        lastProblems: [],
      };
      return record(next, action, state, action.document);
    }

    case 'shell/set': {
      // Sidebar AND tone: a tone-only change is a change too.
      if (sameShell(shellOf(document), action.shell)) return state;
      return commit(state, action, { ...document, shell: nextShell(action.shell, {}) });
    }

    case 'appearance/set': {
      if ((document.appearance ?? null) === action.appearance) return state;
      return commit(state, action, { ...document, appearance: action.appearance });
    }

    case 'tokens/set': {
      const next: LayoutDocument = {
        ...document,
        tokens: { ...document.tokens, [action.group]: action.values },
      };
      return commit(state, action, next);
    }

    case 'page/activate': {
      const exists = document.pages.some((page) => page.pageId === action.pageId);
      if (!exists) return state;
      const next: LayoutDocument = { ...document, activePageId: action.pageId };
      const committed = commit(state, action, next);
      // The document is authoritative again: drop any preview override so the
      // two can never disagree after an edit-time page switch.
      return { ...committed, ui: { ...committed.ui, currentPageId: null } };
    }

    case 'page/upsert': {
      const exists = document.pages.some((page) => page.pageId === action.page.pageId);
      const next: LayoutDocument = {
        ...document,
        pages: exists
          ? document.pages.map((page) =>
              page.pageId === action.page.pageId ? action.page : page,
            )
          : [...document.pages, action.page],
      };
      return commit(state, action, next);
    }

    case 'page/remove': {
      const remaining = document.pages.filter((page) => page.pageId !== action.pageId);
      // The document requires at least one page, so the last page is kept.
      if (remaining.length === 0) return state;
      const nextActive =
        document.activePageId === action.pageId ? remaining[0]!.pageId : document.activePageId;
      const committed = commit(state, action, { ...document, pages: remaining, activePageId: nextActive });
      // A preview override could point at the removed page; fall back to the doc.
      return { ...committed, ui: { ...committed.ui, currentPageId: null } };
    }

    case 'widget/add': {
      const page = document.pages.find((candidate) => candidate.pageId === action.pageId);
      if (!page) return state;
      if (page.instances.some((item) => item.instanceId === action.instance.instanceId)) {
        // Duplicate id: refuse rather than corrupt the document.
        return state;
      }
      // Singleton types may appear at most once per page. Refused here, at ADD
      // time, so the widget never reaches the canvas in an invalid state.
      if (action.instance.singleton === true) {
        const { duplicates } = dedupeSingletons([...page.instances, action.instance]);
        if (duplicates.includes(action.instance.instanceId)) {
          return {
            ...state,
            lastProblems: [
              problem(
                'duplicate-singleton',
                `${action.instance.type} is a singleton widget and already exists on this page`,
                action.instance.instanceId,
              ),
            ],
          };
        }
      }

      const withInstance = withPage(document, action.pageId, (current) => ({
        ...current,
        instances: current.instances.concat(action.instance),
      }));

      const proposed =
        action.placements ??
        placementsWithNewCard(page, action.instance, action.breakpoint);

      // Resolved, not applied: the commit happens once, below, so a drop that
      // adds a widget and shifts three others is a single undo step.
      const resolved = resolvePlacements(
        state,
        withInstance,
        action.pageId,
        action.breakpoint,
        proposed,
      );
      // A refused drop must not leave the instance behind on the canvas.
      //
      // `'problems' in resolved`, NOT `!resolved.ok`. The repository-wide gate is
      // `npm run typecheck`, i.e. `tsconfig.app.json`, which is `strict: false` with
      // `strictNullChecks` off. Discriminant narrowing on a boolean literal does not
      // happen there — `!resolved.ok` keeps the `ok: true` member and every
      // `resolved.problems` below is an error. `in` narrows a union of object types
      // under both settings, so the same source now passes `typecheck` AND the
      // stricter `tsconfig.pos-builder.json`.
      if ('problems' in resolved) {
        return resolved.problems.length === 0
          ? state
          : { ...state, lastProblems: resolved.problems };
      }

      const committed = commit({ ...state, lastProblems: [] }, action, resolved.document);
      return selectNew(committed, action.instance.instanceId);
    }

    case 'widget/updateProps': {
      const page = document.pages.find((candidate) => candidate.pageId === action.pageId);
      if (!page) return state;
      const target = page.instances.find((item) => item.instanceId === action.instanceId);
      if (!target) return state;
      const next = withPage(document, action.pageId, (current) => ({
        ...current,
        instances: current.instances.map((item) =>
          item.instanceId === action.instanceId ? { ...item, props: action.props } : item,
        ),
      }));
      return commit(state, action, next);
    }

    case 'widget/updateStyle': {
      const page = document.pages.find((candidate) => candidate.pageId === action.pageId);
      if (!page) return state;
      const ids = new Set(action.instanceIds);
      const missing = action.instanceIds.some((id) => !page.instances.some((i) => i.instanceId === id));
      if (missing) return state;
      const style = Object.keys(action.style).length === 0 ? undefined : action.style;
      const next = withPage(document, action.pageId, (current) => ({
        ...current,
        instances: current.instances.map((item) =>
          ids.has(item.instanceId) ? { ...item, style } : item,
        ),
      }));
      return commit(state, action, next);
    }

    case 'widget/updateVisibility': {
      const page = document.pages.find((candidate) => candidate.pageId === action.pageId);
      if (!page) return state;
      const target = page.instances.find((item) => item.instanceId === action.instanceId);
      if (!target) return state;
      const next = withPage(document, action.pageId, (current) => ({
        ...current,
        instances: current.instances.map((item) =>
          item.instanceId === action.instanceId
            ? { ...item, visibility: action.visibility.length === 0 ? undefined : action.visibility }
            : item,
        ),
      }));
      return commit(state, action, next);
    }

    case 'widget/remove': {
      const page = document.pages.find((candidate) => candidate.pageId === action.pageId);
      if (!page) return state;
      const target = page.instances.find((item) => item.instanceId === action.instanceId);
      if (!target) return state;
      // Shell chrome, and the sale screen's last products and ticket.
      if (isEssential(page, target)) {
        return refuse(
          state,
          'delete-required',
          `${target.instanceId} is required and cannot be deleted`,
          target.instanceId,
        );
      }

      const survivors = page.instances.filter((item) => item.instanceId !== action.instanceId);
      const next = withPage(document, action.pageId, (current) => ({
        ...current,
        instances: survivors,
        // Removing an instance must remove its placements too, otherwise the
        // document keeps a dangling reference and fails validation.
        // The cards around it fill the place it leaves, on every screen size.
        placements: placementsWithout(current, action.instanceId),
      }));

      const updated = commit(state, action, next);
      // Clear a dangling selection so the inspector does not keep rendering a
      // widget that no longer exists.
      return updated.ui.selectedInstanceIds.includes(action.instanceId)
        ? { ...updated, ui: { ...updated.ui, selectedInstanceId: null, selectedInstanceIds: [] } }
        : updated;
    }

    case 'widget/duplicate': {
      const page = document.pages.find((candidate) => candidate.pageId === action.pageId);
      if (!page) return state;
      const source = page.instances.find((item) => item.instanceId === action.instanceId);
      if (!source) return state;
      if (page.instances.some((item) => item.instanceId === action.newInstanceId)) return state;
      // A singleton duplicated is still a singleton: the second copy would be
      // refused by the canvas on the very next interaction, so refuse it now with
      // a message instead of letting it appear and disappear.
      if (source.singleton === true) {
        return refuse(
          state,
          'duplicate-singleton',
          `${source.type} is a singleton widget and cannot be duplicated`,
          source.instanceId,
        );
      }

      const clone: WidgetInstance = {
        ...source,
        instanceId: action.newInstanceId,
        label: undefined,
      };
      const withInstance = withPage(document, action.pageId, (current) => ({
        ...current,
        instances: current.instances.concat(clone),
      }));

      // Right beside the original when there is room, else where such a card belongs.
      const original = page.placements[action.breakpoint].find(
        (placement) => placement.instanceId === source.instanceId,
      );
      const proposed = placementsWithNewCard(
        page,
        clone,
        action.breakpoint,
        original ? { x: original.x + original.w - 0.01, y: original.y + original.h / 2 } : null,
      );
      const resolved = resolvePlacements(
        state,
        withInstance,
        action.pageId,
        action.breakpoint,
        proposed,
      );
      if ('problems' in resolved) {
        return resolved.problems.length === 0
          ? state
          : { ...state, lastProblems: resolved.problems };
      }
      const committed = commit({ ...state, lastProblems: [] }, action, resolved.document);
      return selectNew(committed, action.newInstanceId);
    }

    case 'widget/setLocked': {
      const page = document.pages.find((candidate) => candidate.pageId === action.pageId);
      if (!page) return state;
      const target = page.instances.find((item) => item.instanceId === action.instanceId);
      if (!target) return state;
      if (target.required) {
        return refuse(
          state,
          action.locked ? 'lock-required' : 'unlock-required',
          `${target.instanceId} is required shell chrome and is always locked`,
          target.instanceId,
        );
      }

      const instances = page.instances.map((item) =>
        item.instanceId === action.instanceId ? { ...item, locked: action.locked } : item,
      );
      // Every breakpoint is re-synced: the lock is page-level, so leaving tablet
      // draggable after locking on desktop would be the divergence this module
      // exists to prevent.
      const next = withPage(document, action.pageId, (current) => ({
        ...current,
        instances,
        placements: syncAllLocks(current.placements, instances),
      }));
      return commit(state, action, next);
    }

    // UI-only: the canvas frame repaints with the dark palette override; nothing
    // is written to the document and nothing is undoable (see `actions.ts`).
    case 'ui/setPreviewMode': {
      if (action.mode === state.ui.previewMode) return state;
      return { ...state, ui: { ...state.ui, previewMode: action.mode } };
    }

    // UI-only hover-to-preview: `null` clears the preview back to the authored
    // document tokens. `useEffectiveTokens` prefers this, so the whole canvas
    // repaints without ever touching history or the dirty flag.
    case 'ui/setPreviewTokens': {
      if (action.tokens === state.ui.previewTokens) return state;
      return { ...state, ui: { ...state.ui, previewTokens: action.tokens } };
    }

    case 'widget/rename': {
      const page = document.pages.find((candidate) => candidate.pageId === action.pageId);
      if (!page) return state;
      const target = page.instances.find((item) => item.instanceId === action.instanceId);
      if (!target) return state;
      const label = action.label.trim();
      // Empty is not a rename: it would leave the layers panel showing nothing and
      // the schema forbids an empty label anyway.
      if (label.length === 0 || label === target.label) return state;
      const instances = page.instances.map((item) =>
        item.instanceId === action.instanceId ? { ...item, label: label.slice(0, 80) } : item,
      );
      return commit(
        state,
        action,
        withPage(document, action.pageId, (current) => ({ ...current, instances })),
      );
    }

    case 'layout/commit': {
      return applyPlacements(state, document, action.pageId, action.breakpoint, action.placements, action);
    }

    case 'layout/copyFromBreakpoint': {
      const page = document.pages.find((candidate) => candidate.pageId === action.pageId);
      if (!page) return state;
      if (action.from === action.to) return state;
      const source = page.placements[action.from];
      // An empty source would silently wipe the target breakpoint.
      if (source.length === 0) {
        return refuse(
          state,
          'copy-from-empty',
          `${action.from} has no layout to copy`,
        );
      }
      const proposed = copyPlacementsFor(source, columnsForBreakpoint(action.to));
      return applyPlacements(state, document, action.pageId, action.to, proposed, action);
    }

    case 'layout/autoGenerate': {
      // A template rebuilds the whole document into the two reference pages
      // (Dashboard then Sales) and opens on the Dashboard, so it reads the
      // document, not a page in view; `action.pageId` only labels the undo step.
      const next = applyTemplate(document, action.templateId);
      const committed = commit(
        { ...state, ui: { ...state.ui, selectedInstanceId: null, selectedInstanceIds: [] }, lastProblems: [] },
        action,
        next,
      );
      // Regeneration replaces the page set; drop any preview override.
      return { ...committed, ui: { ...committed.ui, currentPageId: null } };
    }

    default:
      return state;
  }
}

/* ------------------------------------------------------------------ helpers */

function toggle(ids: readonly string[], id: string): string[] {
  return ids.includes(id) ? ids.filter((existing) => existing !== id) : [...ids, id];
}

/** A guardrail refusal, surfaced by the canvas rather than thrown. */
function refuse(state: BuilderState, code: BuilderProblemCode, message: string, instanceId?: string): BuilderState {
  return { ...state, lastProblems: [problem(code, message, instanceId)] };
}

function selectNew(state: BuilderState, instanceId: string): BuilderState {
  return {
    ...state,
    ui: { ...state.ui, selectedInstanceId: instanceId, selectedInstanceIds: [instanceId] },
  };
}

function syncAllLocks(
  placements: LayoutDocument['pages'][number]['placements'],
  instances: readonly WidgetInstance[],
): LayoutDocument['pages'][number]['placements'] {
  return {
    desktop: syncLocks(placements.desktop, instances) as Placement[],
    tablet: syncLocks(placements.tablet, instances) as Placement[],
    mobile: syncLocks(placements.mobile, instances) as Placement[],
  };
}

/**
 * THE geometry gate.
 *
 * Everything that proposes boxes comes through here: re-derive suspension from
 * the current licence, stamp the lock flags, then hand the proposal to
 * `enforceGuardrails`.
 *
 * It returns a RESULT and does NOT touch history. Callers commit exactly once, so
 * a drop that both adds a widget and moves three others is one undo step rather
 * than two — which is what went wrong the first time this helper committed
 * internally and its callers committed again on top.
 */
type GeometryResult =
  | { readonly ok: true; readonly document: LayoutDocument }
  | { readonly ok: false; readonly problems: readonly BuilderProblem[] };

function resolvePlacements(
  state: BuilderState,
  document: LayoutDocument,
  pageId: string,
  breakpoint: Breakpoint,
  proposed: readonly Placement[],
): GeometryResult {
  const page = document.pages.find((candidate) => candidate.pageId === pageId);
  if (!page) return { ok: false, problems: [] };

  // Re-derive suspension from the current license so a layout committed
  // while a module was disabled stays marked (risk R9).
  //
  // Order is restored only when the partition actually differs, so the
  // common case (nothing suspended) keeps the original array reference and
  // the 100-deep history ring stays structurally shared.
  const gated = partitionByAvailability(page.instances, (instance) =>
    isModuleSetAvailable(instance.requiresModule, state.ui.enabledModules),
  );
  const reordered =
    gated.suspended.length === 0 ? page.instances : gated.visible.concat(gated.suspended);
  const instances = markSuspended(
    reordered,
    new Set(gated.suspended.map((instance) => instance.instanceId)),
  );

  const guarded = enforceGuardrails(syncLocks(proposed, instances), {
    breakpoint,
    instances,
    allowedPages: page.allowedPages,
    requiresModule: page.requiresModule,
  });

  if (guarded.status === 'error') {
    // Refuse the whole proposal. A partial commit would leave the grid in a
    // state neither the user nor undo could explain.
    return { ok: false, problems: guarded.problems.map(fromPlacement) };
  }

  return {
    ok: true,
    document: withPlacements(
      withPage(document, pageId, (current) => ({ ...current, instances })),
      pageId,
      breakpoint,
      guarded.placements,
    ),
  };
}

/**
 * Resolves a proposal and, when it survives, commits it as ONE history step.
 * A refusal records the problems and leaves the document untouched.
 */
function applyPlacements(
  state: BuilderState,
  document: LayoutDocument,
  pageId: string,
  breakpoint: Breakpoint,
  proposed: readonly Placement[],
  action: BuilderAction,
): BuilderState {
  const resolved = resolvePlacements(state, document, pageId, breakpoint, proposed);
  // See the note at the first call site: `'problems' in resolved` narrows under the
  // repository's `strict: false` gate, where `!resolved.ok` does not.
  if ('problems' in resolved) {
    // An unknown page produces no problems; there is nothing to tell the user
    // about a page that does not exist, so the state is returned as-is.
    return resolved.problems.length === 0 ? state : { ...state, lastProblems: resolved.problems };
  }
  // A commit that changes no geometry is not an edit. Without this it marked the
  // document dirty AND pushed an undo entry, so an operator who nudged a box
  // somewhere it already was would find a long chain of no-op undos waiting for
  // them — and `dirty` would light up for work that was never done. `EditableCanvas`
  // already filters these out before dispatching; this is the same rule enforced
  // where the authority is, so every future caller inherits it.
  const current = document.pages.find((candidate) => candidate.pageId === pageId)?.placements[breakpoint];
  if (current && samePlacements(current, resolved.document.pages.find((c) => c.pageId === pageId)!.placements[breakpoint])) {
    return state;
  }
  return commit({ ...state, lastProblems: [] }, action, resolved.document);
}

/**
 * Order-sensitive placement equality.
 *
 * Order matters because the list is z-order: two lists with the same boxes in a
 * different order are two different layouts. Comparing per `instanceId` is what
 * makes this correct, and comparing only the fields the reducer can change keeps a
 * commit from being called a no-op because of a field it never touches.
 */
function samePlacements(a: readonly Placement[], b: readonly Placement[]): boolean {
  if (a.length !== b.length) return false;
  for (let index = 0; index < a.length; index += 1) {
    const left = a[index]!;
    const right = b[index]!;
    if (
      left.instanceId !== right.instanceId ||
      left.x !== right.x ||
      left.y !== right.y ||
      left.w !== right.w ||
      left.h !== right.h
    ) {
      return false;
    }
  }
  return true;
}

/** Takes an instance out of every breakpoint; its neighbours fill the place. */
function placementsWithout(
  page: LayoutDocument['pages'][number],
  instanceId: string,
): LayoutDocument['pages'][number]['placements'] {
  const without = (breakpoint: Breakpoint) =>
    removeCard(page.placements[breakpoint], instanceId, sectionContextFor(page.instances, breakpoint));
  return { desktop: without('desktop'), tablet: without('tablet'), mobile: without('mobile') };
}

/** Pushes a document edit onto the history ring. */
function commit(state: BuilderState, action: BuilderAction, next: LayoutDocument): BuilderState {
  const updated: BuilderState = {
    ...state,
    ui: { ...state.ui, dirty: true },
    lastProblems: state.lastProblems,
  };
  return record(updated, action, state, next);
}

/** Shared tail for edits that carry a precomputed next document. */
function record(
  target: BuilderState,
  action: BuilderAction,
  previous: BuilderState,
  next?: LayoutDocument,
): BuilderState {
  if (!isDocumentEdit(action)) return target;
  const { history } = pushHistory(
    previous.history,
    currentDocument(previous),
    next ?? currentDocument(target),
    labelFor(action),
    gestureOf(action),
  );
  return { ...target, history };
}

export type { BuilderHistory, WidgetInstance };