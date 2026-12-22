import type { Breakpoint } from '../contract/breakpoints';
import type { DesignTokens } from '../contract/designTokens';
import type {
  LayoutDocument,
  Placement,
  VisibilityRule,
  WidgetInstance,
  WidgetStyleOverride,
} from '../contract/layoutDocument';
import type { PreviewContext } from '../widgets/visibility';
import type { PreviewMode } from '../widgets/tokens';
import type { Shell } from '../contract/shell';
import type { SectorId } from '../templates/sectorTemplates';

/**
 * The builder's action vocabulary.
 *
 * Discriminated by `type` (a string literal) so a switch narrows correctly
 * under both the global non-strict config and the builder's strict config,
 * matching the `status: 'ok' | 'error'` convention used by the parse results
 * (decision 6).
 */

/** A placement the user is dragging, before it is committed. */
export interface PendingGeometry {
  readonly pageId: string;
  readonly breakpoint: Breakpoint;
  readonly placements: readonly Placement[];
}

/** Whether a canvas click replaces the selection or toggles one entry. */
export type SelectionMode = 'replace' | 'toggle';

/** Edit vs preview. Preview has no drag handles and no drop target. */
export type CanvasMode = 'edit' | 'preview';

/**
 * Narrowest and widest zoom the canvas offers. The floor is 25% so Fit can still
 * show a whole wide terminal beside both side panels on a 1366px laptop.
 */
export const MIN_ZOOM = 25;
export const MAX_ZOOM = 150;
export const ZOOM_STEP = 10;
export const DEFAULT_ZOOM = 100;

export type BuilderAction =
  /** Replaces the whole document (initial hydration, import, undo of a replace). */
  | { readonly type: 'document/replace'; readonly document: LayoutDocument }
  /** Sets the POS shell (sidebar style). One undo entry; see `contract/shell.ts`. */
  | { readonly type: 'shell/set'; readonly shell: Shell }
  /** The POS appearance (Clair / Sombre / Auto), saved with the document. */
  | { readonly type: 'appearance/set'; readonly appearance: 'light' | 'dark' | 'auto' }
  /** Sets one token group wholesale, from the inspector. */
  | {
      readonly type: 'tokens/set';
      readonly group: keyof DesignTokens;
      readonly values: DesignTokens[keyof DesignTokens];
      /**
       * Identifies one continuous token edit. The Brand and Theme panels mint one
       * id per interaction (a typing burst, a colour-picker drag, one slider
       * drag, one preset apply across several groups), so a whole gesture lands
       * as a SINGLE history entry instead of one per keystroke or per drag step.
       */
      readonly gestureId?: string;
    }
  /** Active page changed in the page list. */
  | { readonly type: 'page/activate'; readonly pageId: string }
  /** A page was added or renamed. */
  | {
      readonly type: 'page/upsert';
      readonly page: LayoutDocument['pages'][number];
    }
  /** A page was deleted. Required widgets on other pages are untouched. */
  | { readonly type: 'page/remove'; readonly pageId: string }
  /**
   * A widget instance was dropped from the palette onto a page.
   *
   * `placements` is the FULL post-drop proposal, not just the dropped box,
   * because the canvas needs RGL's view of where everything else ended up after
   * it made room. Routing it through the same guardrail pipeline as
   * `layout/commit` keeps exactly one code path that can write placements, and
   * one history entry for the whole drop.
   */
  | {
      readonly type: 'widget/add';
      readonly pageId: string;
      readonly breakpoint: Breakpoint;
      readonly instance: WidgetInstance;
      /**
       * The complete post-insert placement list. Optional: omit it and the
       * reducer inserts the widget at the first free slot (see
       * ), which is what a programmatic add wants.
       */
      readonly placements?: readonly Placement[];
      /** Set by the canvas so a double-fire lands as one history entry. */
      readonly gestureId?: string;
    }
  /**
   * A widget's props were edited in the inspector.
   *
   * `props` is the WHOLE object, not a patch: the action replaces `instance.props`.
   * A form that sends only the field being edited silently deletes every other prop,
   * so callers spread the current props and override one key.
   */
  | {
      readonly type: 'widget/updateProps';
      readonly pageId: string;
      readonly instanceId: string;
      readonly props: Record<string, unknown>;
      /**
       * Identifies one continuous edit — a burst of typing, or a slider being
       * dragged. Commits sharing an id collapse into ONE history entry, which is what
       * makes "type a sentence and press undo once" true instead of "press undo
       * eighteen times".
       *
       * The id must be minted per gesture and never reused: `openCoalesceKey` is not
       * reset by any other commit, so a recycled id is swallowed into the previous
       * gesture's undo entry.
       */
      readonly gestureId?: string;
    }
  /**
   * A widget was selected, or the selection cleared with `instanceId: null`.
   *
   * `mode: 'toggle'` implements Shift-click multi-select; omitted means replace.
   */
  | {
      readonly type: 'widget/select';
      readonly pageId: string;
      readonly instanceId: string | null;
      readonly mode?: SelectionMode;
    }
  /** Replaces the whole selection, for the layers panel and the align toolbar. */
  | {
      readonly type: 'widget/selectMany';
      readonly pageId: string;
      readonly instanceIds: readonly string[];
    }
  /**
   * A widget was deleted. Required widgets are refused by the reducer.
   *
   * `gestureId` is optional and exists for the multi-select delete: one keypress
   * removes every selected widget, and without it each removal would push its own
   * undo entry, so undoing a single three-widget delete would take three presses
   * and the intermediate states would flash back through the screen.
   */
  | {
      readonly type: 'widget/remove';
      readonly pageId: string;
      readonly instanceId: string;
      readonly gestureId?: string;
    }
  /** Copies a widget to a free spot on the same page and breakpoint. */
  | {
      readonly type: 'widget/duplicate';
      readonly pageId: string;
      readonly breakpoint: Breakpoint;
      readonly instanceId: string;
      readonly newInstanceId: string;
    }
  /** Locks or unlocks a widget against dragging and resizing. */
  | {
      readonly type: 'widget/setLocked';
      readonly pageId: string;
      readonly instanceId: string;
      readonly locked: boolean;
    }
  /** Renames a widget for the builder's own surfaces. */
  | {
      readonly type: 'widget/rename';
      readonly pageId: string;
      readonly instanceId: string;
      readonly label: string;
    }
  /**
   * REPLACES the targeted style override on one or more widgets in ONE history
   * entry. `style` is the whole override object — absent-means-inherit is
   * expressed by an empty object, which the reducer stores as `undefined`.
   *
   * Multi-select: the inspector's Style tab dirty-checks diffs and coalesces a
   * whole burst of field edits into one commit via `gestureId`, exactly like
   * `widget/updateProps` typing does for a single widget, so "bold font on four
   * widgets" undoes with one press.
   */
  | {
      readonly type: 'widget/updateStyle';
      readonly pageId: string;
      readonly instanceIds: readonly string[];
      readonly style: WidgetStyleOverride;
      readonly gestureId?: string;
    }
  /** REPLACES the visibility rules on one widget (whole-rule editing). */
  | {
      readonly type: 'widget/updateVisibility';
      readonly pageId: string;
      readonly instanceId: string;
      readonly visibility: VisibilityRule[];
    }
  /** Copies another breakpoint's boxes onto this one. */
  | {
      readonly type: 'layout/copyFromBreakpoint';
      readonly pageId: string;
      readonly from: Breakpoint;
      readonly to: Breakpoint;
    }
  /**
   * Runs a sector template through the layout solver, replacing this page's
   * widgets.
   *
   * SCOPE IS THE WHOLE PAGE, NOT ONE BREAKPOINT. The solver allocates widths as
   * a proportion of each breakpoint's column count and derives every row's `y`
   * from the rows above it, so a page's three breakpoint layouts are one result,
   * not three independent ones. Regenerating only the breakpoint in view would
   * leave the other two describing widgets that no longer exist.
   */
  | {
      readonly type: 'layout/autoGenerate';
      readonly pageId: string;
      readonly templateId: SectorId;
    }
  /**
   * COMMITTED geometry for one breakpoint. This is the ONLY action that writes
   * placements, and it fires on drag/resize STOP (decision 2), so a drag does
   * not push 60 history entries.
   */
  | {
      readonly type: 'layout/commit';
      readonly pageId: string;
      readonly breakpoint: Breakpoint;
      readonly placements: readonly Placement[];
      /**
       * Identifies one continuous gesture. Two commits sharing an id collapse
       * into one history entry, which is what makes "drag, and have one thing
       * to undo" true even when the library fires the stop callback twice.
       */
      readonly gestureId?: string;
    }
  /** The breakpoint being previewed. Does not touch the document. */
  | { readonly type: 'breakpoint/set'; readonly breakpoint: Breakpoint }
  /** Edit / preview toggle. UI only. */
  | { readonly type: 'ui/setMode'; readonly mode: CanvasMode }
  /**
   * Replaces the preview-as context (role / order type / pinned time) from the
   * top bar. UI only, not undoable, never persisted.
   */
  | { readonly type: 'ui/setPreviewContext'; readonly previewContext: PreviewContext }
  /**
   * The light/dark palette the CANVAS FRAME previews with. UI ONLY: it never
   * touches the document or `:root`/`.dark`, and the POS still emits one flat
   * palette — dark is a preview choice, not a second token set (see
   * `widgets/tokens.ts` `withDarkPalette`).
   */
  | { readonly type: 'ui/setPreviewMode'; readonly mode: PreviewMode }
  /**
   * A WIP token set shown on the canvas only (preset hover-to-preview). UI
   * ONLY: never persisted, never dirty, never undoable, cleared on leave/blur/
   * Escape; applying a preset republishes the real `tokens/set` instead.
   */
  | { readonly type: 'ui/setPreviewTokens'; readonly tokens: DesignTokens | null }
  /**
   * The page the PREVIEW shows, selected from the device chrome's sidebar.
   *
   * UI ONLY, like {@link BuilderUiState.zoom}: it writes nothing into the
   * document, so navigating the preview never dirties the layout or pushes a
   * history entry. `null` means "follow the document's active page"; the frame
   * sets an id only while the sidebar drives the preview, and the document is
   * authoritative everywhere else.
   */
  | { readonly type: 'ui/setCurrentPage'; readonly pageId: string | null }
  /** Canvas zoom in percent, clamped to {@link MIN_ZOOM}..{@link MAX_ZOOM}. */
  | { readonly type: 'ui/setZoom'; readonly zoom: number }
  /** Undo. */
  | { readonly type: 'history/undo' }
  /** Redo. */
  | { readonly type: 'history/redo' }
  /** The saved document changed; clears the dirty flag. */
  | { readonly type: 'save/markClean' };

export type BuilderActionType = BuilderAction['type'];

/**
 * Actions that must be undoable. `document/replace` is included so an import
 * can be undone; the UI-only actions are excluded because they are not document
 * edits.
 */
export const UNDOABLE_ACTIONS: ReadonlySet<BuilderActionType> = new Set<BuilderActionType>([
  'document/replace',
  'tokens/set',
  'page/activate',
  'page/upsert',
  'page/remove',
  'widget/add',
  'widget/updateProps',
  'widget/remove',
  'widget/duplicate',
  'widget/setLocked',
  'widget/rename',
  'widget/updateStyle',
  'widget/updateVisibility',
  'layout/commit',
  'layout/copyFromBreakpoint',
  'layout/autoGenerate',
]);

/** UI-only state the user did not author and does not want to undo. */
export const NON_UNDOABLE_ACTIONS: ReadonlySet<BuilderActionType> = new Set<BuilderActionType>([
  'widget/select',
  'widget/selectMany',
  'breakpoint/set',
  'ui/setMode',
  'ui/setPreviewContext',
  'ui/setPreviewMode',
  'ui/setPreviewTokens',
  'ui/setCurrentPage',
  'ui/setZoom',
  'save/markClean',
  'history/undo',
  'history/redo',
]);

export function isUndoable(action: BuilderAction): boolean {
  return UNDOABLE_ACTIONS.has(action.type);
}