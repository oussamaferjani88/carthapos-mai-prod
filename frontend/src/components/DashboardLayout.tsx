import { useEffect, useState } from "react";
import { Outlet, Link, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { LayoutDashboard, PanelLeftClose, PanelLeftOpen, PlusCircle, Settings, LogOut, BarChart3, Store, Gift, LifeBuoy, Menu } from "lucide-react";
import { Button } from "@/components/portal/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import Logo from "./Logo";
import ThemeToggle from "./ThemeToggle";
import LanguageSwitcher from "./LanguageSwitcher";
import GeneratorNeedsPc from "./GeneratorNeedsPc";
import { useOnPc } from "@/hooks/useOnPc";
import { getAuthUser, getAuthClient, clearAuth } from "@/lib/auth";
import { POS_BUILDER_V1 } from "@/features/pos-builder/config/featureFlag";

type PortalUser = {
  id?: string;
  name?: string;
  email?: string;
  companyName?: string;
};

const getStoredUser = (): PortalUser | null => {
  const authUser = getAuthUser();
  const authClient = getAuthClient();
  if (authUser || authClient) {
    return {
      id: authClient?.id || authUser?.id,
      name: authClient?.name || authUser?.username,
      email: authClient?.email || authUser?.email,
      companyName: authClient?.name || undefined,
    };
  }
  return null;
};

const DashboardLayout = () => {
  const { t } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const [user, setUser] = useState<PortalUser | null>(() => getStoredUser());
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try {
      return localStorage.getItem("pos:sidebarCollapsed") === "true";
    } catch {
      return false;
    }
  });

  const [menuOpen, setMenuOpen] = useState(false);
  const onPc = useOnPc();
  const atGenerator = location.pathname.startsWith("/pos-generator");
  // The generator is for a PC only: a phone gets a page that says so, inside the normal layout.
  const generator = atGenerator && onPc;

  const allPages = [
    { name: t('dashboard.nav.dashboard'), href: '/dashboard', icon: LayoutDashboard },
    { name: t('dashboard.nav.projects'), href: '/dashboard/projects', icon: Store },
    { name: t('dashboard.nav.generator'), href: '/pos-generator', icon: PlusCircle },
    { name: t('dashboard.nav.bi'), href: '/dashboard/bi', icon: BarChart3 },
    { name: t('dashboard.nav.affiliate'), href: '/dashboard/affiliate', icon: Gift },
    { name: t('dashboard.nav.settings'), href: '/dashboard/settings', icon: Settings },
    { name: t('nav.help'), href: '/docs', icon: LifeBuoy },
  ];
  const navigation = onPc ? allPages : allPages.filter((page) => page.href !== '/pos-generator');

  const isActive = (path: string) => {
    if (path === '/dashboard') {
      return location.pathname === '/dashboard';
    }
    return location.pathname.startsWith(path);
  };

  // Pages that manage their own full-width canvas.
  const fullBleed =
    generator ||
    /^\/dashboard\/bi-dashboard\/[^/]+$/.test(location.pathname);

  useEffect(() => {
    try {
      if (location.pathname.startsWith("/pos-generator")) setSidebarCollapsed(true);
    } catch {
      /* noop */
    }
    const storedUser = getStoredUser();
    if (!storedUser) {
      navigate("/login", { replace: true });
    } else {
      setUser(storedUser);
    }
  }, [navigate]);

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const handleStorage = () => {
      setUser(getStoredUser());
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem("pos:sidebarCollapsed", sidebarCollapsed ? "true" : "false");
    } catch {
      /* noop */
    }
  }, [sidebarCollapsed]);

  const handleLogout = () => {
    clearAuth();
    setUser(null);
    navigate("/login");
  };

  /** The links and the account block: in the sidebar, and in the menu of a small screen. */
  const menu = (collapsed: boolean) => (
    <>
      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-0.5">
        {navigation.map((item) => (
          <Link
            key={item.name}
            to={item.href}
            title={collapsed ? item.name : undefined}
            aria-current={isActive(item.href) ? "page" : undefined}
            className={`group flex items-center gap-3 rounded-lg px-3 py-2.5 transition-colors ${
              isActive(item.href)
                ? 'bg-accent font-semibold text-accent-foreground'
                : 'text-muted-foreground hover:bg-muted hover:text-foreground'
            }`}
          >
            <item.icon className="size-5 shrink-0" />
            <span className={`truncate text-[15px] leading-tight ${collapsed ? "sr-only" : ""}`}>{item.name}</span>
          </Link>
        ))}
      </nav>

      {/* User Section */}
      <div className="space-y-2 border-t p-2.5">
        {!collapsed && (
          <div className="flex items-center gap-3 px-3 py-1.5">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">
              {(user?.name || user?.email || "C").slice(0, 1).toUpperCase()}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{user?.name || user?.companyName}</span>
              <span className="block truncate text-xs text-muted-foreground">{user?.email}</span>
            </span>
          </div>
        )}
        <div className={`flex items-center ${collapsed ? "flex-col gap-1" : ""}`}>
          <Button
            variant="ghost"
            className={collapsed ? "px-2.5 text-muted-foreground" : "min-w-0 flex-1 justify-start gap-2 px-2.5 text-muted-foreground"}
            title={collapsed ? t('dashboard.nav.logout') : undefined}
            onClick={handleLogout}
          >
            <LogOut className="size-[18px]" />
            <span className={collapsed ? "sr-only" : ""}>{t('dashboard.nav.logout')}</span>
          </Button>
          <ThemeToggle />
          <LanguageSwitcher />
        </div>
      </div>
    </>
  );

  return (
    <div className={generator ? "h-dvh overflow-hidden bg-background flex" : "min-h-screen bg-background flex flex-col lg:flex-row"}>
      {/* Small screens: a bar with the menu, in place of the sidebar */}
      {!generator && (
        <header className="sticky top-0 z-40 flex h-14 shrink-0 items-center justify-between border-b border-border bg-card px-4 lg:hidden">
          <Link to="/dashboard" aria-label={t("dashboard.nav.dashboard")}><Logo /></Link>
          <Button size="icon" variant="ghost" aria-label={t("dashboard.nav.menu")} aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}>
            <Menu className="size-5" />
          </Button>
        </header>
      )}
      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent side="left" className="flex w-72 max-w-[85vw] flex-col gap-0 p-0 lg:hidden">
          <SheetTitle className="border-b px-5 py-4"><Logo /></SheetTitle>
          <SheetDescription className="sr-only">{t("dashboard.nav.menu")}</SheetDescription>
          {menu(false)}
        </SheetContent>
      </Sheet>

      {/* Sidebar */}
      {!(generator && POS_BUILDER_V1) && (
      <aside className={`border-r border-border bg-card sticky top-0 hidden h-dvh shrink-0 lg:block transition-[width] duration-200 ${sidebarCollapsed ? "w-[68px]" : "w-60"}`}>
        <div className="flex flex-col h-full">
          {/* Logo */}
          <div className={`flex border-b p-3 ${sidebarCollapsed ? "flex-col items-center gap-2" : "h-16 items-center justify-between pl-4"}`}>
            <Link to="/dashboard" aria-label={t('dashboard.nav.dashboard')}><Logo markOnly={sidebarCollapsed} /></Link>
            <Button
              size="icon"
              variant="ghost"
              className="text-muted-foreground"
              onClick={() => setSidebarCollapsed((v) => !v)}
              aria-label={t(sidebarCollapsed ? "common.expand" : "common.collapse")}
              title={t(sidebarCollapsed ? "common.expand" : "common.collapse")}
            >
              {sidebarCollapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
            </Button>
          </div>

          {menu(sidebarCollapsed)}
        </div>
      </aside>
      )}

      {/* Main Content — a single centered, width-capped column so every
          section lines up the way "Mon espace BI" does. Full-bleed pages
          (the generator's live preview, an embedded dashboard) opt out. */}
      <div className={`flex-1 min-h-0 min-w-0 ${generator ? "overflow-y-auto" : ""}`}>
        <div className={fullBleed ? (generator ? "h-full" : "") : "mx-auto max-w-6xl px-4 py-6 sm:px-8 sm:py-8"}>
          {atGenerator && !onPc ? <GeneratorNeedsPc /> : <Outlet />}
        </div>
      </div>
    </div>
  );
};

export default DashboardLayout;
