import { useState, useEffect, useCallback, useMemo, lazy, Suspense } from 'react';
import { HashRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { Toaster, toast } from 'sonner';
import './App.css';
import './styles/pos-animations.css';

// Configuration
import { applyPosTheme } from './theme/posTheme';
import { applyPageStyle } from './theme/pageStyle';

// Components
import LicenseCheck from './components/LicenseCheck';
import POSWithAuth from './components/POSWithAuth';
import SetupWizard from './components/SetupWizard';
import UserSelectScreen from './components/UserSelectScreen';
import AuthKeyboard from './components/AuthKeyboard';
import AuthScene from './components/AuthScene';
import CarthaLogo from './components/CarthaLogo';
import LockScreen from './components/LockScreen';
import Layout from './components/Layout';
import ErrorBoundary from './components/ErrorBoundary';
import { DebugPanel } from './components/DebugPanel';
import VirtualKeyboard from './components/VirtualKeyboard';
import RefundHost from './components/RefundHost';
import BackupReminder from './components/backup/BackupReminder';

// Debug utilities
import './utils/debug';

// Lazy load page components for better performance
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Sales = lazy(() => import('./pages/Sales'));
const Products = lazy(() => import('./pages/Products'));
const Reports = lazy(() => import('./pages/Reports'));
const Settings = lazy(() => import('./pages/Settings'));
const Customers = lazy(() => import('./pages/Customers'));
const Tables = lazy(() => import('./pages/Tables'));
const Kitchen = lazy(() => import('./pages/Kitchen'));
const Appointments = lazy(() => import('./pages/Appointments'));
const Services = lazy(() => import('./pages/Services'));
const Suppliers = lazy(() => import('./pages/Suppliers'));
const Inventory = lazy(() => import('./pages/Inventory'));
const UserAdmin = lazy(() => import('./pages/UserAdmin'));
const MenuManagement = lazy(() => import('./pages/MenuManagement'));
const Takeaway = lazy(() => import('./pages/Takeaway'));
const Loyalty = lazy(() => import('./pages/Loyalty'));
const Promotions = lazy(() => import('./pages/Promotions'));
const PaymentAdvanced = lazy(() => import('./pages/PaymentAdvanced'));
const GiftCards = lazy(() => import('./pages/GiftCards'));
const Prescription = lazy(() => import('./pages/Prescription'));
const Production = lazy(() => import('./pages/Production'));
const HardwareSettings = lazy(() => import('./pages/HardwareSettings'));
const ReceiptDesigner = lazy(() => import('./pages/ReceiptDesigner'));
const CashRegister = lazy(() => import('./pages/CashRegister'));
// The client's designed Dashboard (app-config.json `layout`), with the page above as fallback.
const LayoutPage = lazy(() => import('./layout-renderer/LayoutPage'));
// The client's design everywhere (chrome, navigation, pages), loaded only when app-config.json has a layout.
const DesignApp = lazy(() => import('./layout-renderer/DesignApp'));

// Hooks
import { useAppConfig } from './hooks/useAppConfig';
import { useEnabledModules } from './hooks/useEnabledModules';
import { useLicense } from './hooks/useLicense';
import { MOVED_ROUTES, requiredModulesByHref, isModuleSetEnabled } from './config/moduleRoutes';

// Contexts
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { PermissionsProvider, usePermissions } from './contexts/PermissionsContext';
import ProtectedRoute from './components/ProtectedRoute';
import AdminOnlyRoute from './components/AdminOnlyRoute';
import PermissionRoute, { ModuleNotLicensed } from './components/PermissionRoute';
import { isPreviewMode } from './utils/environment';
import { tr } from '@/lib/i18n';

// Loading component for lazy-loaded pages
/** `/`: the designed Dashboard when the layout has one, else the built-in Dashboard. */
function DashboardRoute({ config, enabledModules }) {
  const { user } = useAuth();
  return <LayoutPage config={config} pageId="dashboard" role={user?.role} enabledModules={enabledModules} fallback={<Dashboard />} />;
}

/**
 * `/sales`: the designed Sales page when the layout has one (cart in the renderer, prices,
 * stock and payment through checked IPC: layout-renderer/LiveSalesProvider.jsx), else the
 * built-in Sales page.
 */
function SalesRoute({ config, enabledModules }) {
  const { user } = useAuth();
  const { canCreate, canUpdate } = usePermissions('sales');
  return <LayoutPage config={config} pageId="sales" role={user?.role} enabledModules={enabledModules} canWriteSales={canCreate} canRefund={canUpdate} fallback={<Sales />} />;
}

const PageLoadingFallback = () => (
  <div className="flex items-center justify-center min-h-screen">
    <div className="animate-spin rounded-full h-12 w-12 border-4 border-primary/20 border-t-primary"></div>
  </div>
);

// Route table: module gating mirrors `requiredModulesByHref` (built from
// POSNavbar's navigationConfig, see src/config/moduleRoutes.js) so a route
// is never reachable when its nav item is hidden, or vice versa.
const ROUTE_TABLE = [
  { path: '/', Component: DashboardRoute, admin: false, module: 'dashboard' },
  { path: '/sales', Component: SalesRoute, admin: false, module: 'sales' },
  { path: '/products', Component: Products, admin: false, module: 'products' },
  { path: '/inventory', Component: Inventory, admin: false, module: 'inventory' },
  { path: '/customers', Component: Customers, admin: false, module: 'customers' },
  { path: '/tables', Component: Tables, admin: false, module: 'tables' },
  { path: '/kitchen', Component: Kitchen, admin: false, module: 'kitchen' },
  { path: '/menu-management', Component: MenuManagement, admin: false, module: 'products' },
  { path: '/takeaway', Component: Takeaway, admin: false, module: 'sales' },
  { path: '/loyalty', Component: Loyalty, admin: false, module: 'loyalty' },
  { path: '/promotions', Component: Promotions, admin: false, module: 'products' },
  { path: '/payment-advanced', Component: PaymentAdvanced, admin: false, module: 'sales' },
  { path: '/gift-cards', Component: GiftCards, admin: false, module: 'gift_cards' },
  { path: '/prescription', Component: Prescription, admin: false, module: 'prescription' },
  { path: '/production', Component: Production, admin: false, module: 'production' },
  { path: '/appointments', Component: Appointments, admin: false, module: 'appointments' },
  { path: '/services', Component: Services, admin: false, module: 'services' },
  { path: '/suppliers', Component: Suppliers, admin: false, module: 'suppliers' },
  { path: '/reports', Component: Reports, admin: false, module: 'reports' },
  { path: '/settings', Component: Settings, admin: false, module: 'settings' },
  { path: '/hardware-settings', Component: HardwareSettings, admin: false },
  { path: '/receipt-designer', Component: ReceiptDesigner, admin: false },
  { path: '/caisse', Component: CashRegister, admin: false, module: 'sales' },
  { path: '/user-admin', Component: UserAdmin, admin: true },
  { path: '/user-management', Component: UserAdmin, admin: true },
];

// MainPOSApp extracted outside AppContent to prevent infinite re-mount cycles.
// Defining it inside the render body created a NEW component type on every render,
// causing React to unmount/remount the entire Router tree (error #300).
//
// With a layout in app-config.json the design's chrome and pages are used (DesignApp,
// M6); it falls back to the template's own app below when the document is invalid.
function MainPOSApp({ config, license }) {
  const template = <TemplateApp config={config} license={license} />;
  if (!config?.layout?.document || config?.features?.layoutRenderer === false) return template;
  return (
    <Suspense fallback={<PageLoadingFallback />}>
      <DesignApp
        config={config}
        license={license}
        routes={ROUTE_TABLE}
        pages={{ Dashboard, Sales, Products, Inventory, Reports, Settings }}
        fallback={template}
      />
    </Suspense>
  );
}

/** The template's own chrome (Layout: navbar, header, footer) and routes. */
function TemplateApp({ config, license }) {
  // Route gating follows the SIGNED licence (main process, license:enabled-modules),
  // not the editable app-config.json. Routes wait for it, so a deep link is not
  // redirected while it loads.
  const { loaded: modulesLoaded, modules: enabledModules } = useEnabledModules(config);

  return (
    <Router>
      <div className="pos-app pos-application min-h-screen bg-gradient-to-br from-background via-muted/20 to-background">
        <Layout config={config} license={license}>
          <main className="transition-all duration-300 ease-in-out">
            <Suspense fallback={<PageLoadingFallback />}>
              {!modulesLoaded ? <PageLoadingFallback /> : (
              <Routes>
                {ROUTE_TABLE.map((route) => {
                  const RouteComponent = route.Component;
                  const Guard = route.admin ? AdminOnlyRoute : ProtectedRoute;
                  const mod = route.admin ? undefined : route.module;
                  // A module the signed licence lacks: the route stays (a deep link or a
                  // shortcut lands here) but shows « Accès non autorisé », never the page.
                  const licensed = isModuleSetEnabled(requiredModulesByHref[route.path], enabledModules);
                  return (
                    <Route
                      key={route.path}
                      path={route.path}
                      element={(
                        <Guard>
                          {licensed ? (
                            <PermissionRoute module={mod}>
                              <RouteComponent config={config} enabledModules={enabledModules} />
                            </PermissionRoute>
                          ) : <ModuleNotLicensed />}
                        </Guard>
                      )}
                    />
                  );
                })}
                {Object.entries(MOVED_ROUTES).map(([path, to]) => <Route key={path} path={path} element={<Navigate to={to} replace />} />)}
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
              )}
            </Suspense>
          </main>
          {/* The pages inside a provider of the design (LayoutPage) bring their own. */}
          <Toaster position="top-center" richColors closeButton />
        </Layout>
      </div>
    </Router>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <PermissionsProvider>
          <AppContent />
        </PermissionsProvider>
      </AuthProvider>
      <DebugPanel />
    </ErrorBoundary>
  );
}

function AppContent() {
  const { config, loading: configLoading } = useAppConfig();
  const { license, isValid: licenseValid, loading: licenseLoading } = useLicense();
  const [isInitialized, setIsInitialized] = useState(false);
  const [isFirstTime, setIsFirstTime] = useState(false);
  const [checkingSetup, setCheckingSetup] = useState(!isPreviewMode());
  const { user, loading: authLoading, setUserDirectly, isLocked, unlock, logout, loginByUserSelect } = useAuth();
  const [selectedUser, setSelectedUser] = useState(null);
  const [authError, setAuthError] = useState('');
  const [authLoading2, setAuthLoading2] = useState(false);

  // Clear selectedUser when user becomes null (e.g. after logout)
  useEffect(() => {
    if (!user) {
      setSelectedUser(null);
      setAuthError('');
    }
  }, [user]);

  // Check if first-time setup is needed (production mode only)
  useEffect(() => {
    if (!isPreviewMode()) {
      checkFirstTimeSetup();
    } else {
      setCheckingSetup(false);
    }
  }, []);

  // Listen for database location message from main process
  useEffect(() => {
    try {
      if (window.electronAPI && window.electronAPI.onDatabaseLocation) {
        window.electronAPI.onDatabaseLocation((dbPath) => {
          if (dbPath) {
            const pathParts = dbPath.split('\\');
            console.log('Database:', pathParts[pathParts.length - 1]);
          }
        });
      }
    } catch (err) { /* */ }
  }, []);

  // A kitchen ticket that did not come out is told on whatever page is open.
  useEffect(() => window.electronAPI?.onPrintFailed?.(({ what, printer, message }) => {
    toast.error(tr('Un ticket de cuisine n\'est pas sorti'), { description: `${what}, ${printer} : ${message}`, duration: Infinity });
  }), []);

  const checkFirstTimeSetup = async () => {
    try {
      if (window.electronAPI) {
        const needsSetup = await window.electronAPI.needsFirstTimeSetup();
        const needsReset = await window.electronAPI.needsAdminPasswordReset();
        setIsFirstTime(needsSetup || needsReset);
      }
    } catch (error) {
      console.error('Failed to check setup status:', error);
      setIsFirstTime(false);
    } finally {
      setCheckingSetup(false);
    }
  };

  // Auto-login handler after first-time setup
  const handleSetupComplete = async (adminUser) => {
    if (adminUser && setUserDirectly) {
      setUserDirectly(adminUser);
      if (!isPreviewMode() && window.electronAPI?.authSessionSet) {
        try {
          await window.electronAPI.authSessionSet(adminUser.id, adminUser);
        } catch (e) { /* non-critical */ }
      }
    }
    setIsFirstTime(false);
  };

  // ONE colour system for the whole POS (src/theme/posTheme.js): every page, dialog and
  // component reads the variables set here, and dark mode is the `dark` class on <html>.
  useEffect(() => {
    if (!config) return;
    applyPosTheme(config);
    applyPageStyle(config);
  }, [config]);

  useEffect(() => {
    if (!configLoading && !licenseLoading && !authLoading && !checkingSetup) {
      setIsInitialized(true);
    }
  }, [configLoading, licenseLoading, authLoading, checkingSetup]);

  // Memoize callbacks BEFORE any early returns to satisfy Rules of Hooks
  const handleUserSelected = useCallback(async (userObj, method, credential) => {
    setAuthError('');
    setAuthLoading2(true);
    try {
      if (isPreviewMode()) {
        setUserDirectly({
          id: userObj.id || 1,
          username: userObj.username,
          role: userObj.role,
          fullName: userObj.fullName || userObj.full_name || userObj.username,
          full_name: userObj.fullName || userObj.full_name || userObj.username,
          email: `${userObj.username}@pos.com`,
          permissions: (userObj.role === 'admin' || userObj.role === 'superadmin') ? ['all'] : userObj.role === 'manager' ? ['sales', 'products', 'customers', 'reports', 'inventory'] : ['sales', 'reports'],
        });
        return;
      }
      await loginByUserSelect(userObj, method, credential);
    } catch (err) {
      setAuthError(err.message || tr('Erreur de connexion'));
    } finally {
      setAuthLoading2(false);
    }
  }, [loginByUserSelect, setUserDirectly]);

  const handleUserCardClick = useCallback((userObj) => {
    setSelectedUser(userObj);
  }, []);

  const handleAuthBack = useCallback(() => {
    setSelectedUser(null);
    setAuthError('');
  }, []);

  const handleAuthSubmit = useCallback((password) => {
    if (selectedUser) {
      handleUserSelected(selectedUser, 'password', password);
    }
  }, [selectedUser, handleUserSelected]);

  const authUserName = useMemo(() => {
    if (!selectedUser) return '';
    return selectedUser.fullName || selectedUser.full_name || selectedUser.username;
  }, [selectedUser]);

  if (!isInitialized) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-8 bg-[#0b0c0e] text-white" role="status">
        <CarthaLogo className="size-24" hole="#0b0c0e" />
        <span className="h-1 w-40 overflow-hidden rounded-full bg-white/20"><span className="block h-full w-1/2 animate-pulse rounded-full bg-white" /></span>
        <p className="text-sm text-white/70">{tr('Votre caisse s\'ouvre…')}</p>
      </div>
    );
  }

  // Enforce license in production (Electron). Preview/browser mode is demo-only.
  if (!isPreviewMode() && !licenseValid) {
    return <LicenseCheck />;
  }

  // First-time setup (production only) comes AFTER the licence: activating the generic
  // installer brings the client's own database, so an account created before the key
  // would sit in the pre-activation database and setup would be asked a second time.
  if (!isPreviewMode() && isFirstTime) {
    return <SetupWizard onComplete={handleSetupComplete} />;
  }

  return (
    <>
      {isLocked && user && (
        <LockScreen user={user} onUnlock={unlock} onLogout={logout} config={config} />
      )}
      {!user ? (
        isPreviewMode() ? (
          <POSWithAuth config={config} />
        ) : selectedUser ? (
          <AuthScene config={config}>
            <AuthKeyboard
              onSubmit={handleAuthSubmit}
              onBack={handleAuthBack}
              error={authError}
              loading={authLoading2}
              userName={authUserName}
            />
          </AuthScene>
        ) : (
          <UserSelectScreen
            config={config}
            onUserSelect={handleUserCardClick}
            loading={false}
          />
        )
      ) : (
        <>
          <MainPOSApp config={config} license={license} />
          <RefundHost config={config} locked={isLocked} />
          {isLocked ? null : <BackupReminder user={user} />}
        </>
      )}
      <VirtualKeyboard disabled={(!user && !isFirstTime) || isLocked} autoOpen={isFirstTime && !user} />
    </>
  );
}

export default App;
