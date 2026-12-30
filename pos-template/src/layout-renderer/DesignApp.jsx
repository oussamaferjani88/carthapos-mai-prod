/**
 * The generated POS with the client's design everywhere (SHIP_PLAN.md §10, M6): the
 * design's chrome (DesignShell) around the router, the design's pages where they can
 * show real data, the template's own pages inside the same chrome otherwise.
 *
 * Loaded lazily by App.jsx only when app-config.json carries a layout; when the
 * document turns out invalid (or the renderer is disabled) it renders `fallback`, the
 * template's own app, unchanged.
 *
 * Routes (the template's route table, gated by the signed licence, M7):
 *   - `/` sends the user to the landing page (designNavigation.js, RBAC_SPEC §6); with no
 *     page allowed it shows the « Accès non autorisé » state;
 *   - `/dashboard`, `/sales`, `/inventory` (the design's Stock page), `/reports`,
 *     `/settings`: the design's page through LayoutPage, the template's page as its fallback;
 *   - `/products`: the template's full product management page (creation, families);
 *   - `/user-management`: the template's user page, refused with « Accès non autorisé »
 *     (PermissionRoute) rather than redirected;
 *   - every other template route as before (deep links keep working), inside the chrome.
 */
import { Suspense, useCallback, useMemo } from 'react';
import { Toaster } from 'sonner';
import { HashRouter as Router, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';

import { useAuth } from '../contexts/AuthContext';
import { usePermissions } from '../contexts/PermissionsContext';
import { useEnabledModules } from '../hooks/useEnabledModules';
import { isModuleSetEnabled, MOVED_ROUTES, requiredModulesByHref } from '../config/moduleRoutes';
import ProtectedRoute from '../components/ProtectedRoute';
import PermissionRoute, { ModuleNotLicensed } from '../components/PermissionRoute';
import { useStockWork } from '../pages/stock/StockWork';
import LayoutPage, { resolveLayoutDocument } from './LayoutPage';
import DesignShell, { useSessionAccess } from './DesignShell';
import { landingRoute, navigationFor } from './designNavigation';
import { SIDEBAR_NAV_ITEMS } from '../vendor/pos-ui';

const Loading = () => (
  <div className="flex h-full min-h-[50vh] items-center justify-center" data-testid="design-loading">
    <div className="h-10 w-10 animate-spin rounded-full border-4 border-primary/20 border-t-primary" />
  </div>
);

/** The template's own pages keep their usual spacing inside the design's page area. */
const TemplatePage = ({ children, fill = false }) => <div data-pg="page" data-fill={fill ? 'true' : undefined} className={fill ? 'h-full p-3' : 'px-4 pt-4 pb-6'} data-testid="template-page">{children}<Toaster position="top-center" richColors closeButton /></div>;

/** Pages that fit the screen instead of scrolling. */
const FULL_HEIGHT = new Set(['/tables', '/kitchen']);

/** A design page with the template's page as its fallback. */
function DesignPage({ config, pageId, enabledModules, Fallback, canWriteSales, canRefund, canWriteStock, stockActions, openTable, onTableSaved }) {
  const { user } = useAuth();
  return (
    <LayoutPage
      config={config}
      pageId={pageId}
      role={user?.role}
      enabledModules={enabledModules}
      canWriteSales={canWriteSales}
      canRefund={canRefund}
      canWriteStock={canWriteStock}
      stockActions={stockActions}
      openTable={openTable}
      onTableSaved={onTableSaved}
      fallback={<TemplatePage><Fallback /></TemplatePage>}
    />
  );
}

/** The Stock page acts with the session's inventory Écriture. */
function StockPage(props) {
  const { canUpdate } = usePermissions('inventory');
  const { page, actions } = useStockWork(props.enabledModules);
  if (page) return <TemplatePage>{page}</TemplatePage>;
  return <DesignPage {...props} canWriteStock={canUpdate} stockActions={actions} />;
}

function SalesPage(props) {
  const { canCreate, canUpdate } = usePermissions('sales');
  const { state } = useLocation();
  const navigate = useNavigate();
  // Opened from the floor plan (Gestion des tables): that table's order, and back to the
  // plan once it is saved.
  // The same for a takeaway order opened from its list.
  const from = state?.table?.appointmentId ? '/appointments' : state?.table?.ticketId ? '/takeaway' : '/tables';
  const backToTables = useCallback(() => navigate(from), [navigate, from]);
  return <DesignPage {...props} canWriteSales={canCreate} canRefund={canUpdate} openTable={state?.table ?? null} onTableSaved={backToTables} />;
}

/** `/`: the landing page of the signed-in user (null: nothing allowed, the denied state). */
function Landing({ access, routeEnabled }) {
  if (!access) return <Loading />;
  const { landing } = navigationFor({ items: SIDEBAR_NAV_ITEMS, access, routeEnabled });
  const route = landingRoute(landing);
  if (route) return <Navigate to={route} replace />;
  // No page allowed: the template's own denied state (a module nobody without rights reads).
  return <PermissionRoute module="dashboard"><div /></PermissionRoute>;
}

/**
 * @param {{ config: object, license: object, routes: object[], pages: object, fallback: import('react').ReactNode }} props
 *   `routes`: the template's route table (App.jsx ROUTE_TABLE); `pages`: its page
 *   components { Dashboard, Sales, Products, Reports, Settings, UserAdmin }.
 */
export default function DesignApp({ config, routes, pages, fallback }) {
  const resolved = useMemo(() => resolveLayoutDocument(config), [config]);
  const { loaded: modulesLoaded, modules: enabledModules } = useEnabledModules(config);
  const { user } = useAuth();
  const api = typeof window === 'undefined' ? undefined : window.electronAPI;
  const access = useSessionAccess(api, user);

  const enabledRoutes = useMemo(
    () => routes.filter(({ path }) => isModuleSetEnabled(requiredModulesByHref[path], enabledModules)),
    [routes, enabledModules],
  );
  const routeEnabled = useCallback(
    (route) => route === '/dashboard' ? enabledRoutes.some(({ path }) => path === '/') : enabledRoutes.some(({ path }) => path === route),
    [enabledRoutes],
  );

  if (resolved.status !== 'ok') return fallback;

  // Each page with its own props, never a component made here: a new one at every render would
  // close what the user has open on the page (a setting changed is a render).
  const design = {
    '/': null, // the landing redirect below
    '/sales': [SalesPage, { pageId: 'sales', Fallback: pages.Sales }],
    // Produits = the full product management page (create / edit products, families,
    // prices, VAT): the design's stock block has no product creation. The design's stock
    // page (live quantities, restock) is the Stocks page.
    '/inventory': [StockPage, { pageId: 'stock', Fallback: pages.Inventory ?? pages.Products }],
    '/reports': [DesignPage, { pageId: 'reports', Fallback: pages.Reports }],
    '/settings': [DesignPage, { pageId: 'settings', Fallback: pages.Settings }],
  };
  const guarded = (module, element) => (
    <ProtectedRoute>
      <PermissionRoute module={module}>{element}</PermissionRoute>
    </ProtectedRoute>
  );

  return (
    <Router>
      <DesignShell config={config} document={resolved.document} routeEnabled={routeEnabled} access={access} enabledModules={enabledModules}>
        <Suspense fallback={<Loading />}>
          {!modulesLoaded ? <Loading /> : (
            <Routes>
              <Route path="/" element={<ProtectedRoute><Landing access={access} routeEnabled={routeEnabled} /></ProtectedRoute>} />
              {routeEnabled('/dashboard') ? (
                <Route
                  path="/dashboard"
                  element={guarded('dashboard', <DesignPage config={config} enabledModules={enabledModules} pageId="dashboard" Fallback={pages.Dashboard} />)}
                />
              ) : null}
              {enabledRoutes.filter(({ path }) => path !== '/').map((route) => {
                const [Design, pageProps] = design[route.path] ?? [];
                const isUsers = route.path === '/user-management' || route.path === '/user-admin';
                const element = Design
                  ? <Design {...pageProps} config={config} enabledModules={enabledModules} />
                  : <TemplatePage fill={FULL_HEIGHT.has(route.path)}><route.Component config={config} enabledModules={enabledModules} /></TemplatePage>;
                return (
                  <Route
                    key={route.path}
                    path={route.path}
                    element={guarded(isUsers ? 'user-management' : route.admin ? undefined : route.module, element)}
                  />
                );
              })}
              {/* A module the signed licence lacks: « Accès non autorisé », not a redirect. */}
              {routes.filter(({ path }) => path !== '/' && !enabledRoutes.some((r) => r.path === path)).map((route) => (
                <Route key={route.path} path={route.path} element={<ProtectedRoute><ModuleNotLicensed /></ProtectedRoute>} />
              ))}
              {Object.entries(MOVED_ROUTES).map(([path, to]) => <Route key={path} path={path} element={<Navigate to={to} replace />} />)}
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          )}
        </Suspense>
      </DesignShell>
    </Router>
  );
}
