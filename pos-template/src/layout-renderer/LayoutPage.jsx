/**
 * LayoutPage — renders one page of the client's pos-builder layout
 * (`app-config.json` → `layout.document`, written by the generator) with the
 * builder's own widgets, vendored in src/vendor/pos-ui. Plan step M2
 * (SHIP_PLAN.md §5): Dashboard only, static mock data, no demo state.
 *
 * Geometry is the editor Preview's (frontend/.../components/canvas/PreviewCanvas.tsx),
 * from the same vendored modules: breakpoint columns (`metricsFor`), the gap
 * (`gapFor`), the fitted row height (`fittedRowHeight`) from the measured grid
 * area, FRAME_PADDING, and an explicit CSS grid per placement. The grid area is the
 * page content rectangle this component is mounted in (the template's own sidebar,
 * header and footer stay around it).
 *
 * Design tokens become `--pb-*` variables on this component's root element only,
 * so the rest of the POS keeps its own theme.
 *
 * Falls back to `fallback` (the template's existing page) when: there is no
 * `layout` key, its schemaVersion is unknown, the document does not parse, the
 * page is absent, `features.layoutRenderer === false`, or anything in the
 * renderer throws. A widget that throws inside its own body is caught one level
 * lower by the builder's WidgetErrorBoundary (inside WidgetFrame), which shows the
 * same error tile as the editor's Preview.
 */
import { Component, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import {
  DashboardDataContext,
  FRAME_PADDING,
  POS_BUILDER_NAMESPACE,
  WidgetRenderer,
  breakpointForWidth,
  canvasHeightFor,
  closeRowGaps,
  fittedRowHeight,
  gapFor,
  i18n,
  isSupportedSchemaVersion,
  isVisible,
  metricsFor,
  parseLayoutDocument,
  registerBuilderI18n,
  rowCountFor,
  tokenVariables,
  widgetDefinition,
} from '../vendor/pos-ui';
import { useIpcDashboardData } from './useIpcDashboardData';
import LiveSalesProvider from './LiveSalesProvider';
import LiveStockProvider from './LiveStockProvider';
import { registerTillLanguages } from './tillLanguages';
import { designBlock } from '../lib/savedText';
import { unsupportedWidgets } from './designNavigation';
import { isModuleSetEnabled } from '../config/moduleRoutes';
import { resolvedTokens, widgetVars } from '../theme/posTheme';
import './pos-ui.css';

registerBuilderI18n();
registerTillLanguages();

/** With no module list (tests, older callers) every module counts as enabled. */
const ALL_MODULES = { has: () => true };

/**
 * The licensed modules (main process, from the SIGNED licence) as the set the widget
 * visibility rules and `enabled` flag read; names match like the routes do
 * (config/moduleRoutes.js isModuleSetEnabled).
 */
function moduleSetFor(enabledModules) {
  return Array.isArray(enabledModules) ? { has: (name) => isModuleSetEnabled([name], enabledModules) } : ALL_MODULES;
}

/**
 * The client's layout document when `config` carries a valid one (the design's chrome
 * and pages, M6); otherwise why not.
 * @returns {{ status: 'ok', document: object } | { status: 'fallback', reason: string }}
 */
export function resolveLayoutDocument(config) {
  if (config?.features?.layoutRenderer === false) return { status: 'fallback', reason: 'disabled' };
  const layout = config?.layout;
  if (!layout || typeof layout !== 'object') return { status: 'fallback', reason: 'absent' };
  if (!isSupportedSchemaVersion(layout.schemaVersion) || layout.document?.schemaVersion !== layout.schemaVersion) {
    return { status: 'fallback', reason: 'unsupported-version' };
  }
  const parsed = parseLayoutDocument(layout.document);
  if (parsed.status === 'error') return { status: 'fallback', reason: 'invalid' };
  return { status: 'ok', document: parsed.document };
}

/**
 * Decide whether `pageId` can be rendered from `config`, and with what.
 * @returns {{ status: 'ok', document: object, page: object } | { status: 'fallback', reason: string }}
 */
export function resolveLayoutPage(config, pageId) {
  const resolved = resolveLayoutDocument(config);
  if (resolved.status !== 'ok') return resolved;
  const parsed = resolved;
  const page = parsed.document.pages.find((entry) => entry.pageId === pageId || entry.requiresModule === pageId);
  if (!page) return { status: 'fallback', reason: 'no-page' };
  // A widget with no live source here (a static sample: pie-chart, entity-table...) would
  // show sample figures as this POS's own: the template's page is shown instead.
  if (unsupportedWidgets(page).length > 0) return { status: 'fallback', reason: 'unsupported-widgets' };
  return { status: 'ok', document: parsed.document, page };
}

/** Catches anything a widget lets escape and reports it, so the page can fall back. */
class RendererBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error, info) {
    console.error('[layout-renderer] falling back to the built-in page:', error, info?.componentStack);
    this.props.onError(error);
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** The page content rectangle: own width, and the scroll container's height less the wrapper padding. */
function useGridArea(ref) {
  const [area, setArea] = useState(null);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return undefined;
    const measure = () => {
      const wrapper = element.parentElement;
      let scroller = wrapper;
      while (scroller && scroller !== document.body) {
        const overflowY = getComputedStyle(scroller).overflowY;
        if (overflowY === 'auto' || overflowY === 'scroll') break;
        scroller = scroller.parentElement;
      }
      const style = wrapper ? getComputedStyle(wrapper) : null;
      // `|| 0`: an unset padding can read as '' (NaN), which would leave the grid unmeasured.
      const paddingY = style ? (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0) : 0;
      const height = (scroller && scroller !== document.body ? scroller.clientHeight : window.innerHeight) - paddingY;
      setArea({ width: Math.floor(element.clientWidth), height: Math.floor(height) });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [ref]);
  return area;
}

function LayoutGrid({ config, document: layoutDocument, page, role, enabledModules, onError }) {
  const t = (key, options) => i18n.t(key, options, POS_BUILDER_NAMESPACE);
  const measureRef = useRef(null);
  const grid = useGridArea(measureRef);
  const breakpoint = breakpointForWidth(typeof window === 'undefined' ? 1920 : window.innerWidth);
  const placements = page.placements[breakpoint] ?? [];
  const gap = gapFor(page.gridGap);
  const rows = rowCountFor(placements.reduce((max, box) => Math.max(max, box.y + box.h), 0));
  const rowHeight = grid ? fittedRowHeight(grid.height, rows, gap) : undefined;
  const metrics = rowHeight ? metricsFor(breakpoint, gap, rowHeight) : null;
  const contentHeight = rowHeight ? canvasHeightFor(rows, gap, rowHeight) + FRAME_PADDING * 2 : 0;
  const variables = useMemo(() => widgetVars(config, layoutDocument.tokens, tokenVariables), [config, layoutDocument.tokens]);
  // The blocks repaint their own colours from the tokens they get: the theme's resolved palette.
  const blockTokens = useMemo(() => resolvedTokens(config, layoutDocument.tokens), [config, layoutDocument.tokens]);
  const surface = page.background ?? variables['--pb-bg'];
  const modules = useMemo(() => moduleSetFor(enabledModules), [enabledModules]);
  const context = useMemo(() => {
    const now = new Date();
    return { role, timeOfDay: now.getHours() * 60 + now.getMinutes(), enabledModules: modules };
  }, [role, modules]);
  const shownPlacements = closeRowGaps(placements, (placement) => {
    const instance = page.instances.find((item) => item.instanceId === placement.instanceId);
    if (!instance || !isVisible(instance, context).visible) return false;
    // A block for a module this licence lacks is absent on the floor (the editor
    // shows it greyed out; a cashier has nothing to do with that notice); its row closes up.
    return !instance.requiresModule?.length || instance.requiresModule.some((name) => modules.has(name));
  });

  return (
    <div ref={measureRef} data-testid="layout-page" data-page-id={page.pageId} className="w-full">
      {grid && metrics && (
        <div
          data-testid="layout-canvas"
          data-pos-ui=""
          data-pb-breakpoint={breakpoint}
          data-pb-row-height={rowHeight}
          data-pb-gap={gap}
          data-pb-grid-width={grid.width}
          style={{
            ...variables,
            '--pb-bg': surface,
            background: surface,
            padding: FRAME_PADDING,
            width: grid.width,
            height: Math.max(grid.height, contentHeight),
            boxSizing: 'border-box',
          }}
        >
          <div
            data-testid="layout-grid"
            style={{
              display: 'grid',
              gridTemplateColumns: `repeat(${metrics.cols}, minmax(0, 1fr))`,
              gridTemplateRows: `repeat(${rows}, ${rowHeight}px)`,
              gridAutoFlow: 'row',
              gap,
            }}
          >
            {shownPlacements.map((placement) => {
              const instance = page.instances.find((item) => item.instanceId === placement.instanceId);
              const definition = widgetDefinition(instance.type);
              return (
                <div
                  key={placement.instanceId}
                  data-testid={`layout-box-${instance.instanceId}`}
                  data-pb-placement={`${placement.x},${placement.y},${placement.w},${placement.h}`}
                  style={{
                    display: 'flex',
                    gridColumn: `${placement.x + 1} / span ${placement.w}`,
                    gridRow: `${placement.y + 1} / span ${placement.h}`,
                    minWidth: 0,
                    minHeight: 0,
                  }}
                >
                  <RendererBoundary onError={onError}>
                    <WidgetRenderer
                      instance={designBlock(instance)}
                      tokens={blockTokens}
                      mode="light"
                      enabled
                      label={t(`palette.${definition?.labelKey ?? `${instance.type}.name`}`)}
                      disabledLabel={t('widgets.disabled', { module: instance.requiresModule?.[0] ?? instance.type })}
                      interactive
                    />
                  </RendererBoundary>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * @param {{ config: object, pageId: string, fallback: import('react').ReactNode, role?: string, dataApi?: object, canWriteSales?: boolean }} props
 *   `dataApi`: the IPC surface the Dashboard and Sales data are read from (window.electronAPI; injectable for tests).
 *   `canWriteSales`: the session's sales Écriture; without it the Sales page refuses ticket
 *   changes up front (the main process decides anyway).
 */
export default function LayoutPage({ config, pageId, fallback, role, dataApi, enabledModules, canWriteSales = true, canRefund = false, canWriteStock = true, stockActions, openTable = null, onTableSaved }) {
  const resolution = useMemo(() => resolveLayoutPage(config, pageId), [config, pageId]);
  const [failed, setFailed] = useState(false);
  // The widgets' data provider (the live SQLite figures). Read only while the designed
  // page is shown; with the legacy fallback it gets no API and stays empty. The Sales page
  // has its own provider (LiveSalesProvider) and no Dashboard figures to read.
  const api = dataApi ?? (typeof window === 'undefined' ? undefined : window.electronAPI);
  const isSales = pageId === 'sales';
  // The Stock page reads its own list (LiveStockProvider), its tiles included.
  const isStock = resolution.status === 'ok' && resolution.page.instances.some((instance) => instance.type === 'product-cards' || instance.type === 'stock-table');
  const dashboard = useIpcDashboardData(resolution.status === 'ok' && !isSales && !isStock ? api : undefined);
  if (resolution.status !== 'ok' || failed) {
    const reason = failed ? 'renderer-error' : resolution.reason;
    return (
      <>
        <span hidden data-testid="layout-fallback" data-reason={reason} />
        {fallback}
      </>
    );
  }
  return (
    <RendererBoundary onError={() => setFailed(true)}>
      <DashboardDataContext.Provider value={dashboard}>
        {isSales ? (
          <LiveSalesProvider
            api={api}
            canWrite={canWriteSales}
            canRefund={canRefund}
            currency={resolution.document.tokens?.locale?.currency}
            currencyPosition={resolution.document.tokens?.locale?.currencyPosition}
            tables={moduleSetFor(enabledModules).has('tables')}
            takeaway={moduleSetFor(enabledModules).has('takeaway')}
            kitchen={moduleSetFor(enabledModules).has('kitchen')}
            customers={moduleSetFor(enabledModules).has('customer-management')}
            loyalty={moduleSetFor(enabledModules).has('customer-management') && moduleSetFor(enabledModules).has('loyalty')}
            scale={moduleSetFor(enabledModules).has('weight-scale')}
            promotions={moduleSetFor(enabledModules).has('promotions')}
            printByDefault={resolution.document.tokens?.receipt?.printAuto === true}
            openTable={openTable}
            onTableSaved={onTableSaved}
          >
            <LayoutGrid config={config} document={resolution.document} page={resolution.page} role={role} enabledModules={enabledModules} onError={() => setFailed(true)} />
          </LiveSalesProvider>
        ) : isStock ? (
          <LiveStockProvider api={api} canWrite={canWriteStock} actions={stockActions}>
            <LayoutGrid config={config} document={resolution.document} page={resolution.page} role={role} enabledModules={enabledModules} onError={() => setFailed(true)} />
          </LiveStockProvider>
        ) : (
          <LayoutGrid config={config} document={resolution.document} page={resolution.page} role={role} enabledModules={enabledModules} onError={() => setFailed(true)} />
        )}
      </DashboardDataContext.Provider>
    </RendererBoundary>
  );
}
