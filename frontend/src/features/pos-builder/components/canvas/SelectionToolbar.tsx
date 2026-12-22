import { useLayoutEffect, useRef, useState } from 'react';
import { blockName } from '../panels/blockName';
import { useTranslation } from 'react-i18next';
import { Copy, Trash2, Unlock } from 'lucide-react';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { useBuilderDispatch } from '../../store/builderContext';
import {
  useActivePage,
  useActivePlacements,
  useCanvasMode,
  useCurrentBreakpoint,
  useSelectedInstanceIds,
} from '../../store/selectors';
import { isEssential } from '../../store/sectionOps';
import { paletteDragType } from './paletteDragBus';
import { useCanvasGesture } from './useCanvasGesture';
import { widgetDefinition } from '../../widgets/registry';
import { deleteSelectionActions, duplicateSelectionAction } from './selectionCommands';
import { placeToolbar, type Rect, type ToolbarPlacement } from './selectionToolbarPlacement';

/**
 * The floating toolbar over the selected widget(s).
 *
 * SCREEN SPACE, OUTSIDE THE PLANE. It is a sibling of the canvas viewport, not a
 * child of the zoomed plane, so it is never scaled. Its position is read every
 * frame from the selected boxes' `getBoundingClientRect` (which already includes
 * zoom and scroll), so it follows a zoom, a scroll or a nudge without wiring.
 *
 * SAME ACTIONS AS THE KEYBOARD. Duplicate and delete come from `selectionCommands` (the
 * very builders the shortcuts use). Only what a card can do: no stacking order (cards never
 * overlap) and no hiding (delete is the way to not have a card). Unlock shows on the few
 * cards saved as locked. No rule here — the reducer decides.
 *
 * Hidden in preview, while a pointer gesture is in progress on the canvas (a drag
 * or resize) and while a widget is being dragged from the library.
 */
export function SelectionToolbar() {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const dispatch = useBuilderDispatch();
  const mode = useCanvasMode();
  const page = useActivePage();
  const breakpoint = useCurrentBreakpoint();
  const placements = useActivePlacements();
  const selectedIds = useSelectedInstanceIds();
  const ref = useRef<HTMLDivElement | null>(null);
  const [placement, setPlacement] = useState<ToolbarPlacement | null>(null);
  const gesture = useCanvasGesture();

  const visible = mode === 'edit' && selectedIds.length > 0 && !gesture;
  const key = selectedIds.join('|');

  useLayoutEffect(() => {
    if (!visible) return;
    let frame = 0;
    const measure = () => {
      const node = ref.current;
      const container = node?.parentElement;
      if (node && container) {
        const boxes = key
          .split('|')
          .map((id) => document.querySelector(`[data-testid="canvas-box-${id.replace(/"/g, '\\"')}"]`))
          .filter((element): element is Element => element !== null);
        const dragging = boxes.some((box) =>
          box.matches('[data-pb-held]'),
        ) || paletteDragType() !== null;
        if (boxes.length > 0 && !dragging) {
          const rects = boxes.map((box) => box.getBoundingClientRect());
          const union: Rect = {
            left: Math.min(...rects.map((rect) => rect.left)),
            top: Math.min(...rects.map((rect) => rect.top)),
            right: Math.max(...rects.map((rect) => rect.right)),
            bottom: Math.max(...rects.map((rect) => rect.bottom)),
          };
          const next = placeToolbar(union, container.getBoundingClientRect(), node.offsetWidth);
          setPlacement((previous) =>
            previous &&
            previous.left === next.left &&
            previous.top === next.top &&
            previous.side === next.side
              ? previous
              : next,
          );
        } else {
          setPlacement(null);
        }
      }
      frame = requestAnimationFrame(measure);
    };
    measure();
    return () => cancelAnimationFrame(frame);
  }, [visible, key]);

  if (!visible) return null;

  const single = selectedIds.length === 1 ? page.instances.find((item) => item.instanceId === selectedIds[0]) : undefined;
  // The same name the settings panel gives it (« Ticket »).
  const label = single
    ? blockName(single, t)
    : t('selectionBar.count', { count: selectedIds.length });
  const locked = single
    ? placements.find((entry) => entry.instanceId === single.instanceId)?.locked === true || single.locked === true
    : false;
  // The sale screen cannot lose its products or its ticket.
  const essential = single !== undefined && isEssential(page, single);
  const context = { pageId: page.pageId, breakpoint, selectedInstanceIds: selectedIds };

  return (
    <div
      ref={ref}
      role="toolbar"
      aria-label={t('selectionBar.label')}
      className="pbe-selection-bar"
      data-testid="selection-toolbar"
      data-side={placement?.side}
      style={{
        insetInlineStart: placement?.left ?? 0,
        top: placement?.top ?? 0,
        visibility: placement ? 'visible' : 'hidden',
      }}
    >
      <span className="pbe-selection-label" data-testid="selection-toolbar-label">
        {label}
      </span>
      <span className="pbe-divider" aria-hidden />
      {essential || (single && widgetDefinition(single.type)?.singleton) ? null : (
      <button
        type="button"
        className="pbe-btn pbe-btn-ghost pbe-icon-btn"
        aria-label={t('selectionBar.duplicate')}
        title={`${t('selectionBar.duplicate')} (Ctrl+D)`}
        aria-keyshortcuts="Control+D"
        data-testid="selection-duplicate"
        onClick={() => {
          const action = duplicateSelectionAction(context);
          if (action) dispatch(action);
        }}
      >
        <Copy aria-hidden />
      </button>
      )}
      {single && locked ? (
        <button
          type="button"
          className="pbe-btn pbe-btn-ghost pbe-icon-btn"
          aria-label={t('selectionBar.unlock')}
          title={t('selectionBar.unlock')}
          data-testid="selection-unlock"
          onClick={() =>
            dispatch({ type: 'widget/setLocked', pageId: page.pageId, instanceId: single.instanceId, locked: false })
          }
        >
          <Unlock aria-hidden />
        </button>
      ) : null}
      <button
        type="button"
        className="pbe-btn pbe-btn-ghost pbe-icon-btn pbe-btn-danger"
        aria-label={essential ? t('selectionBar.essential') : t('selectionBar.delete')}
        title={essential ? t('selectionBar.essential') : `${t('selectionBar.delete')} (${t('selectionBar.deleteKey')})`}
        aria-disabled={essential ? true : undefined}
        aria-keyshortcuts="Delete"
        data-testid="selection-delete"
        onClick={() => {
          if (essential) return;
          for (const action of deleteSelectionActions(context)) dispatch(action);
        }}
      >
        <Trash2 aria-hidden />
      </button>
    </div>
  );
}
