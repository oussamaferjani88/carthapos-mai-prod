import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent as ReactDragEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { useTranslation } from 'react-i18next';

import type { Placement, WidgetInstance } from '../../contract/layoutDocument';
import type { WidgetType } from '../../contract/widgetTypes';
import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { useBuilderDispatch, useBuilderState } from '../../store/builderContext';
import { newInstanceOf, placementsWithNewCard, sectionContextFor } from '../../store/sectionOps';
import { edgesFor } from '../../store/sections';
import {
  useActivePage,
  useActivePlacements,
  useCurrentBreakpoint,
  useEffectiveTokens,
  useSelectedInstanceIds,
  useZoom,
} from '../../store/selectors';
import { widgetDefinition } from '../../widgets/registry';
import { useMeasuredWidth } from '../../widgets/useMeasuredWidth';
import { isVisible, type VisibilityContext } from '../../widgets/visibility';
import { gridAreaSize, useFrameSize } from '../device/frameSize';

import { CanvasItem } from './CanvasItem';
import { CANVAS_ROOT_ATTRIBUTE, injectCanvasStyles } from './canvasStyles';
import { cellAt, handlesFor, nearestScrollableAncestor, placeStyle } from './cardGesture';
import { contentHeightFor, measureScale, metricsFor, pixelBoxFor, usedRows } from './gridGeometry';
import { fittedRowHeight, gapFor, ROW_HEIGHT, rowCountFor } from './gridMetrics';
import { endPaletteDrag, paletteDragType, subscribePaletteDrag } from './paletteDragBus';
import { useCanvasShortcuts } from './useCanvasShortcuts';
import { samePlaces, useCardGesture, type CanvasView } from './useCardGesture';
import { useGestureIds } from './useGestureIds';

/**
 * The EDITABLE canvas: pick a card up, the others slide aside, let go.
 *
 * The section engine (`store/sections.ts`) answers "where does everything go" for every
 * pointer position. The canvas draws that answer and, on release, commits the very same
 * one, as ONE undo step; nothing reaches the store before. The reducer still checks it like
 * every other geometry write.
 *
 * ZOOM is a `scale()` on an ancestor: the plane is always laid out at its logical width and
 * pointer positions are divided by the scale measured from the DOM.
 */

/** MIME type for the palette -> canvas drag payload. */
export const PALETTE_DRAG_TYPE = 'application/x-pb-widget';

/** Stands for the card that is not on the page yet while it is dragged in from the list. */
export const DROPPING_ID = '__pb-dropping__';

const NO_HANDLES: readonly string[] = [];

export interface EditableCanvasProps {
  /** Preview the dark palette without touching a global class. */
  readonly mode?: 'light' | 'dark';
  /** Bypasses `ResizeObserver` measurement (jsdom has none and reports 0px). */
  readonly width?: number;
}

export function EditableCanvas({ mode = 'light', width }: EditableCanvasProps = {}) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const dispatch = useBuilderDispatch();
  const page = useActivePage();
  const placements = useActivePlacements();
  const breakpoint = useCurrentBreakpoint();
  const tokens = useEffectiveTokens();
  const zoom = useZoom();
  const selectedIds = useSelectedInstanceIds();
  const { enabledModules, previewContext } = useBuilderState().ui;

  useCanvasShortcuts();
  const nextGesture = useGestureIds();

  // The frame that fills the panel gives the width; the plane gives pointer coordinates.
  // Measuring the plane for width would be a feedback loop.
  const availableRef = useMeasuredWidth<HTMLDivElement>();
  const frame = useFrameSize();
  const grid = frame ? gridAreaSize(frame.width, frame.height, frame.sidebar) : null;
  const canvasWidth = width ?? grid?.width ?? availableRef.width;
  const measured = canvasWidth > 0;
  const surfaceRef = useRef<HTMLDivElement>(null);

  const rowsCount = rowCountFor(Math.max(1, usedRows(placements)));
  const gap = gapFor(page.gridGap);
  const rowHeight = grid ? fittedRowHeight(grid.height, rowsCount, gap) : ROW_HEIGHT;
  const metrics = useMemo(() => metricsFor(breakpoint, gap, rowHeight), [breakpoint, gap, rowHeight]);
  const contentHeight = grid
    ? Math.max(grid.height, contentHeightFor(rowsCount, metrics))
    : contentHeightFor(rowsCount, metrics);

  const context = useMemo(() => sectionContextFor(page.instances, breakpoint), [page.instances, breakpoint]);
  const handles = useMemo(
    () =>
      new Map(
        placements.map((placement) => [
          placement.instanceId,
          placement.locked === true ? NO_HANDLES : handlesFor(edgesFor(placements, placement.instanceId, context)),
        ]),
      ),
    [placements, context],
  );

  const view: CanvasView = {
    placements,
    context,
    metrics,
    width: canvasWidth,
    pointerAt: (clientX, clientY) => {
      const plane = surfaceRef.current;
      if (!plane) return { left: 0, top: 0 };
      const rect = plane.getBoundingClientRect();
      const scale = measureScale(rect.width, plane.offsetWidth, zoom / 100);
      return { left: (clientX - rect.left) / scale, top: (clientY - rect.top) / scale };
    },
  };
  const { gesture, setGesture, startMove, startResize } = useCardGesture(view, (next) =>
    dispatch({
      type: 'layout/commit',
      pageId: page.pageId,
      breakpoint,
      placements: next,
      gestureId: nextGesture(),
    }),
  );

  const [paletteType, setPaletteType] = useState<WidgetType | null>(paletteDragType);
  useEffect(() => injectCanvasStyles(), []);
  useEffect(
    () =>
      subscribePaletteDrag((type) => {
        setPaletteType(type);
        if (type === null) setGesture((current) => (current?.kind === 'add' ? null : current));
      }),
    [setGesture],
  );

  const select = useCallback(
    (instanceId: string, additive: boolean) =>
      dispatch({
        type: 'widget/select',
        pageId: page.pageId,
        instanceId,
        ...(additive ? { mode: 'toggle' as const } : {}),
      }),
    [dispatch, page.pageId],
  );
  const onPress = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>, id: string) => {
      select(id, event.shiftKey);
      if (!event.shiftKey) startMove(event, id);
    },
    [select, startMove],
  );

  /** The page with the card held over it added at the pointer. */
  const withDragged = (event: ReactDragEvent, instance: WidgetInstance): Placement[] =>
    placementsWithNewCard(page, instance, breakpoint, cellAt(view.pointerAt(event.clientX, event.clientY), view));

  const onDragOver = (event: ReactDragEvent<HTMLDivElement>) => {
    const type = paletteDragType();
    if (type === null || !measured) return;
    event.preventDefault();
    const next = withDragged(event, { instanceId: DROPPING_ID, type, props: {} });
    setGesture((current) =>
      current?.kind === 'add' && samePlaces(current.placements, next)
        ? current
        : { kind: 'add', id: DROPPING_ID, placements: next, refused: false },
    );
  };

  const onDrop = (event: ReactDragEvent<HTMLDivElement>) => {
    const type = paletteDragType();
    const definition = type === null ? undefined : widgetDefinition(type);
    endPaletteDrag();
    setGesture(null);
    if (!definition || !measured) return;
    event.preventDefault();
    const instance = newInstanceOf(definition, page.pageId);
    dispatch({
      type: 'widget/add',
      pageId: page.pageId,
      breakpoint,
      instance,
      placements: withDragged(event, instance),
      gestureId: nextGesture(),
    });
  };

  const onDragLeave = (event: ReactDragEvent<HTMLDivElement>) => {
    if (event.relatedTarget instanceof globalThis.Node && event.currentTarget.contains(event.relatedTarget)) return;
    setGesture((current) => (current?.kind === 'add' ? null : current));
  };

  const enabledSet = useMemo(() => new Set(enabledModules), [enabledModules]);
  const visibilityContext = useMemo<VisibilityContext>(
    () => ({
      role: previewContext.role,
      orderType: previewContext.orderType,
      timeOfDay: previewContext.timeOfDay ?? localMinutesNow(),
      enabledModules: enabledSet,
    }),
    [previewContext, enabledSet],
  );
  const byId = useMemo(
    () => new Map(page.instances.map((instance) => [instance.instanceId, instance])),
    [page.instances],
  );

  useRevealNewCard(selectedIds, placements, availableRef.ref);

  /** A widget's translated display name, from its registry `labelKey`, never its raw type. */
  const widgetLabel = (type: string): string =>
    t(`palette.${widgetDefinition(type)?.labelKey ?? `${type}.name`}`);

  const shown = new Map((gesture?.placements ?? placements).map((placement) => [placement.instanceId, placement]));
  const landing = gesture && gesture.kind !== 'resize' && measured ? shown.get(gesture.id) : undefined;
  // While a new card would land below the page, the page grows with it.
  const height = gesture
    ? Math.max(contentHeight, contentHeightFor(usedRows(gesture.placements), metrics))
    : contentHeight;
  const planeStyle = { width: canvasWidth, height, ['--pb-bg' as string]: page.background ?? undefined };

  return (
    // `flex: 1 0 auto`: grows to the canvas's own height, so the frame scrolls a long page
    // instead of clipping it.
    <div
      ref={availableRef.ref}
      className="flex min-h-full w-full flex-col overflow-hidden"
      style={{ flex: '1 0 auto' }}
      data-testid="editable-canvas-frame"
    >
      <div
        {...{ [CANVAS_ROOT_ATTRIBUTE]: '' }}
        data-testid="builder-canvas"
        data-pb-canvas="edit"
        data-pb-breakpoint={breakpoint}
        data-pb-mode={mode}
        data-pb-zoom={zoom}
        data-pb-gesture={gesture?.kind ?? (paletteType === null ? undefined : 'add')}
        data-pb-refused={gesture?.refused ? 'true' : undefined}
        data-pb-grid-width={canvasWidth}
        data-pb-row-height={rowHeight}
        data-pb-gap={gap}
        role="group"
        aria-label={t('a11y.canvas')}
        style={planeStyle}
      >
        <div
          ref={surfaceRef}
          className="pb-zoom-plane"
          data-testid="canvas-plane"
          style={planeStyle}
          onDragOver={onDragOver}
          onDragLeave={onDragLeave}
          onDrop={onDrop}
        >
          {measured ? (
            placements.map((placement) => {
              const id = placement.instanceId;
              const instance = byId.get(id);
              if (!instance) return null;
              // The card in hand keeps its own box: its DOM style follows the pointer.
              const held = gesture?.kind === 'move' && gesture.id === id;
              const box = pixelBoxFor((held ? placement : shown.get(id)) ?? placement, metrics, canvasWidth);
              return (
                <CanvasItem
                  key={id}
                  instance={instance}
                  placement={placement}
                  left={box.left}
                  top={box.top}
                  width={box.width}
                  height={box.height}
                  mode={mode}
                  tokens={tokens}
                  selected={selectedIds.includes(id)}
                  enabled={isEnabled(instance, enabledSet)}
                  label={widgetLabel(instance.type)}
                  disabledLabel={t('widgets.disabled', { module: instance.requiresModule?.[0] ?? instance.type })}
                  // Hidden by a visibility rule: still editable, but dimmed.
                  hiddenLabel={isVisible(instance, visibilityContext).visible ? undefined : t('visibility.hiddenBadge')}
                  handles={handles.get(id) ?? NO_HANDLES}
                  onSelect={select}
                  onPress={onPress}
                  onHandlePress={startResize}
                />
              );
            })
          ) : (
            <div data-testid="canvas-unmeasured" />
          )}

          {landing ? (
            <div
              className="pb-landing"
              data-testid="canvas-landing"
              style={placeStyle(pixelBoxFor(landing, metrics, canvasWidth))}
              aria-hidden
            />
          ) : null}
        </div>

        <p className="pb-canvas-hint" role="status" data-testid="drop-status">
          {gesture?.refused ? t('canvas.staysInSection') : ''}
        </p>
      </div>
    </div>
  );
}

function isEnabled(instance: WidgetInstance, enabled: ReadonlySet<string>): boolean {
  if (!instance.requiresModule || instance.requiresModule.length === 0) return true;
  return instance.requiresModule.some((module) => enabled.has(module));
}

/** Local wall-clock minutes 0-1439, for the fallback visibility context. */
function localMinutesNow(): number {
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes();
}

/**
 * Scrolls a card that was just ADDED into view and gives it a short glow. Selecting a card
 * that was already there never scrolls: that would pull the page from under a drag.
 *
 * Scrolled by hand: under the scaled device frame Chromium's `scrollIntoView` does nothing.
 */
function useRevealNewCard(
  selectedIds: readonly string[],
  placements: readonly Placement[],
  rootRef: { readonly current: HTMLElement | null },
): void {
  const known = useRef<ReadonlySet<string>>(new Set(placements.map((placement) => placement.instanceId)));
  useLayoutEffect(() => {
    const id = selectedIds.length === 1 ? selectedIds[0]! : null;
    const isNew =
      id !== null && !known.current.has(id) && placements.some((placement) => placement.instanceId === id);
    known.current = new Set(placements.map((placement) => placement.instanceId));
    if (!isNew) return;
    const node = rootRef.current?.querySelector<HTMLElement>(`[data-testid="canvas-box-${id}"]`);
    if (!node) return;
    flashNewBox(node);
    const scroller = nearestScrollableAncestor(node);
    if (!scroller) return;
    const box = node.getBoundingClientRect();
    const frame = scroller.getBoundingClientRect();
    if (frame.height <= 0) return;
    const toLocal = scroller.clientHeight / frame.height;
    if (box.bottom > frame.bottom) scroller.scrollTop += (box.bottom - frame.bottom) * toLocal;
    else if (box.top < frame.top) scroller.scrollTop += (box.top - frame.top) * toLocal;
  }, [selectedIds, placements, rootRef]);
}

/** Skipped where the API is missing (jsdom) or the user asked for reduced motion. */
function flashNewBox(node: HTMLElement): void {
  node.setAttribute('data-pb-just-added', 'true');
  window.setTimeout(() => node.removeAttribute('data-pb-just-added'), 1200);
  if (typeof node.animate !== 'function') return;
  if (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  node.animate(
    [
      { boxShadow: '0 0 0 0 rgba(37, 99, 235, 0)' },
      { boxShadow: '0 0 0 6px rgba(37, 99, 235, 0.45)', offset: 0.25 },
      { boxShadow: '0 0 0 0 rgba(37, 99, 235, 0)' },
    ],
    { duration: 1200, easing: 'ease-out' },
  );
}
