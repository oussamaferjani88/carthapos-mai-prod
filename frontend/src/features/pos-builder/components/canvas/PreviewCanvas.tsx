import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { useBuilderState } from '../../store/builderContext';
import {
  useActivePage,
  useActivePlacements,
  useCurrentBreakpoint,
  useEffectiveTokens,
} from '../../store/selectors';
import { tokenVariables } from '../../widgets/tokens';
import { WidgetRenderer } from '../../widgets/WidgetRenderer';
import { currentDocument } from '../../store/reducer';
import { widgetDefinition } from '../../widgets/registry';
import { AccessDenied } from './AccessDenied';
import { usePreviewAccess } from './previewAccess';
import { closeRowGaps } from './closeRowGaps';
import { isVisible, type VisibilityContext } from '../../widgets/visibility';
import { gridAreaSize, useFrameSize } from '../device/frameSize';

import {
  canvasHeightFor,
  fittedRowHeight,
  FRAME_PADDING,
  gapFor,
  ROW_HEIGHT,
  rowCountFor,
} from './gridMetrics';
import { metricsFor } from './gridGeometry';

/**
 * The PREVIEW canvas: a real CSS grid, no drag, no resize handles, no library.
 *
 * WHY PLAIN CSS GRID. Preview must be the cheapest
 * thing the builder can draw, because it redraws on every keystroke in a
 * breakpoint-scoped preview and again on every mode toggle. It must also be
 * incapable of mutating the document — a preview that could write geometry would
 * make "look before you commit" a lie. A `grid-template` with explicit
 * `gridColumn`/`gridRow` per placement satisfies both, needs no measurement, and
 * imports nothing from the editor.
 *
 * ROWS ARE GENERATED, NOT AUTO. `grid-auto-rows: auto` would collapse each row to
 * its content height and silently ignore the `h` of every placement, so the row
 * count is computed from the lowest bottom edge and written out explicitly.
 *
 * WHY IT SHARES `gridMetrics` WITH THE EDITOR. The whole point of the preview is
 * that it matches the editor pixel for pixel, so both read `ROW_HEIGHT`,
 * `GRID_GAP`, `FRAME_PADDING` and `rowCountFor` from the same module.
 * `canvasParity.test.tsx` pins that agreement.
 *
 * Tokens are attached ONCE, on the frame root. Nothing here touches `:root`,
 * `body`, or `document.documentElement`, so a dark preview cannot repaint the
 * portal chrome around it.
 */
export interface PreviewCanvasProps {
  /** Preview the dark palette without touching a global class. */
  readonly mode?: 'light' | 'dark';
}

export function PreviewCanvas({ mode = 'light' }: PreviewCanvasProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const page = useActivePage();
  const placements = useActivePlacements();
  const breakpoint = useCurrentBreakpoint();
  const builderState = useBuilderState();
  const { enabledModules, previewContext } = builderState.ui;
  const tokens = useEffectiveTokens();
  // RBAC exists only inside Preview (with the demo): the page may be refused, or
  // readable but locked (Lecture without Écriture), like the template's routes.
  const access = usePreviewAccess();
  const denied = !access.canOpen(page);
  const readOnly = !denied && !access.canWrite(page);
  const landingId = denied ? access.landingFor() : null;
  const landingName = landingId
    ? (currentDocument(builderState).pages.find((entry) => entry.pageId === landingId)?.name ?? landingId)
    : null;

  // The page's own gutter, resolved once. Both renderers take it from `metricsFor`
  // so a non-default gap cannot move the editor and leave the preview behind.
  const gap = gapFor(page.gridGap);

  const boxes = useMemo(
    () =>
      placements.map((placement) => {
        const instance = page.instances.find((item) => item.instanceId === placement.instanceId);
        return instance ? { placement, instance } : null;
      }),
    [placements, page.instances],
  );

  const rows = useMemo(
    () =>
      rowCountFor(
        boxes.reduce((max, box) => Math.max(max, (box?.placement.y ?? 0) + (box?.placement.h ?? 0)), 0),
      ),
    [boxes],
  );

  const frame = useFrameSize();
  // The frame is a terminal: the sidebar, header and footer are fixed chrome, so
  // the grid occupies only the content rectangle that remains (FIDELITY_SPEC §F.1).
  const grid = frame ? gridAreaSize(frame.width, frame.height, frame.sidebar) : null;
  // Same row-height derivation as the editor, from the same grid area, so the two
  // renderers keep putting a box at the identical pixel position. `fittedRowHeight`
  // stretches a sparse page to fill the frame but floors at `ROW_HEIGHT`, so a page
  // taller than the area keeps real rows instead of being squeezed.
  const dynamicRowHeight = grid ? fittedRowHeight(grid.height, rows, gap) : ROW_HEIGHT;
  const metrics = metricsFor(breakpoint, gap, dynamicRowHeight);
  // The canvas is the grid area — or, when the content is taller than the area
  // (the Dashboard), the content's real height, so the frame's `overflow-y-auto`
  // scrolls it instead of clipping. Sales at 22 rows is exactly the area, so nothing
  // changes for it (`FIDELITY_SPEC.md` §F.2/§F.3). With no frame the canvas is sized
  // by content alone, via `minHeight`, exactly as before.
  const contentHeight = canvasHeightFor(rows, gap, dynamicRowHeight) + FRAME_PADDING * 2;

  const variables = useMemo(() => tokenVariables(tokens, { mode }), [tokens, mode]);
  const surfaceBg = page.background ?? variables['--pb-bg'];
  const enabledSet = useMemo(() => new Set(enabledModules), [enabledModules]);

  // The demo user's role drives the role visibility rules in Preview.
  const role = access.user?.role ?? previewContext.role;
  const context = useMemo<VisibilityContext>(
    () => ({
      role,
      orderType: previewContext.orderType,
      timeOfDay: previewContext.timeOfDay ?? localMinutesNow(),
      enabledModules: enabledSet,
    }),
    [role, previewContext, enabledSet],
  );

  return (
    // `min-h-full`, not `h-full`: the wrapper must be free to grow past the grid
    // area when the content is taller, so the frame's scroll container receives the
    // overflow. `h-full` pinned it to the area and `overflow-hidden` then clipped
    // the Dashboard's lower rows (FIDELITY_SPEC §F.2).
    // `flex: 1 0 auto` for the same reason as EditableCanvas: `flex-1` (basis 0) in a
    // column let the wrapper shrink back to the grid area and clip the lower rows.
    <div className="flex min-h-full w-full flex-col overflow-hidden" style={{ flex: '1 0 auto' }}>
      <div
        data-testid="builder-canvas"
        data-pb-breakpoint={breakpoint}
        data-pb-mode={mode}
        data-pb-canvas="preview"
        data-pb-grid-width={grid?.width}
        data-pb-row-height={dynamicRowHeight}
        data-pb-gap={gap}
        role="group"
        aria-label={t('a11y.canvas')}
        className="flex flex-col overflow-hidden"
        style={{
          ...(variables as React.CSSProperties),
          fontFamily: 'var(--pb-font)',
          ['--pb-bg' as string]: surfaceBg,
          background: surfaceBg,
          padding: FRAME_PADDING,
          // The grid area's logical width, and either its height or the real content
          // height, whichever is taller — so the single wrapper scale stays the only
          // thing that resizes this and edit/preview stay pixel-identical.
          width: grid?.width,
          height: grid ? Math.max(grid.height, contentHeight) : undefined,
          minHeight: grid ? undefined : contentHeight,
        }}
      >
        {denied ? (
          <AccessDenied landingName={landingName} onBack={() => landingId && access.navigate(landingId)} />
        ) : boxes.length === 0 ? (
          <div
            data-testid="canvas-empty"
            className="flex flex-1 flex-col items-center justify-center gap-1 text-center"
          >
            <p className="text-sm font-medium">{t('canvas.emptyPage')}</p>
            <p className="text-xs" style={{ color: 'var(--pb-muted)' }}>
              {t('canvas.emptyPageHint')}
            </p>
          </div>
        ) : (
          <div
            data-testid="preview-grid"
            data-pb-readonly={readOnly ? 'true' : undefined}
            title={readOnly ? t('rbac.permissionRequired') : undefined}
            className="grid"
            style={{
              display: 'grid',
              gridTemplateColumns: `repeat(${metrics.cols}, minmax(0, 1fr))`,
              gridTemplateRows: `repeat(${rows}, ${dynamicRowHeight}px)`,
              gridAutoFlow: 'row',
              gap,
            }}
          >
            {closeRowGaps(placements, (placement) => {
              // A widget whose visibility rules fail is ABSENT — not dimmed — in
              // preview, so the operator sees exactly what the floor would.
              const instance = page.instances.find((item) => item.instanceId === placement.instanceId);
              return instance !== undefined && isVisible(instance, context).visible;
            }).map((placement) => {
              const instance = page.instances.find((item) => item.instanceId === placement.instanceId)!;
              // The registry's camelCase key (`palette.searchBarcode.name`), as the
              // edit canvas reads it; the kebab-case type is not an i18n key.
              const label = t(`palette.${widgetDefinition(instance.type)?.labelKey ?? `${instance.type}.name`}`);
              const moduleName = instance.requiresModule?.[0] ?? instance.type;
              const enabled =
                !instance.requiresModule ||
                instance.requiresModule.length === 0 ||
                instance.requiresModule.some((module) => enabledSet.has(module));

              return (
                <div
                  key={placement.instanceId}
                  data-testid={`canvas-box-${instance.instanceId}`}
                  data-pb-placement={`${placement.x},${placement.y},${placement.w},${placement.h}`}
                  className="flex"
                  style={{
                    gridColumn: `${placement.x + 1} / span ${placement.w}`,
                    gridRow: `${placement.y + 1} / span ${placement.h}`,
                    minWidth: 0,
                    minHeight: 0,
                  }}
                >
                  <WidgetRenderer
                    instance={instance}
                    tokens={tokens}
                    mode={mode}
                    enabled={enabled}
                    label={label}
                    disabledLabel={t('widgets.disabled', { module: moduleName })}
                    interactive
                  />
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

/** Local wall-clock minutes 0-1439, for the fallback preview context. */
function localMinutesNow(): number {
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes();
}

