import { useEffect, useState } from "react";
import { Outlet, Link, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { LayoutDashboard, Package, Settings, LogOut, User, BarChart3, FolderOpen, Gift, Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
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
    {
      name: t('dashboard.nav.dashboard'),
      href: '/dashboard',
      icon: LayoutDashboard
    },
    {
      name: t('dashboard.nav.generator'),
      href: '/pos-generator',
      icon: Package
    },
    {
      name: t('dashboard.nav.projects'),
      href: '/dashboard/projects',
      icon: FolderOpen
    },
    {
      name: t('dashboard.nav.settings'),
      href: '/dashboard/settings',
      icon: Settings
    },
    {
      name: t('dashboard.nav.bi'),
      href: '/dashboard/bi',
      icon: BarChart3
    },
    {
      name: t('dashboard.nav.affiliate'),
      href: '/dashboard/affiliate',
      icon: Gift
    }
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
            className={`group flex items-center gap-2.5 px-2.5 py-2.5 lg:py-1.5 rounded-md transition-colors ${
              isActive(item.href)
                ? 'bg-accent font-medium text-foreground'
                : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground'
            }`}
          >
            <item.icon className="size-[18px] shrink-0" />
            <span className={`truncate text-[15px] lg:text-[13px] leading-tight ${collapsed ? "sr-only" : ""}`}>{item.name}</span>
          </Link>
        ))}
      </nav>

      {/* User Section */}
      <div className="px-2.5 py-3 border-t border-border space-y-3">
        <div className="flex items-center gap-2.5 px-2.5">
          <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center shrink-0">
            <User className="size-4 text-muted-foreground" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-[13px] font-medium truncate leading-tight">
              {user?.name || user?.companyName || "Utilisateur"}
            </p>
            <p className="text-xs text-muted-foreground truncate">
              {user?.email || "—"}
            </p>
          </div>
        </div>
        <div className="flex gap-2 px-2.5">
          <ThemeToggle />
          <LanguageSwitcher />
        </div>
        <Button
          variant="ghost"
          className="w-full justify-start gap-2.5 text-[13px] text-muted-foreground hover:text-foreground"
          onClick={handleLogout}
        >
          <LogOut className="size-4" />
          {t('dashboard.nav.logout')}
        </Button>
      </div>
    </>
  );

  return (
    <div className={generator ? "h-dvh overflow-hidden bg-background flex" : "min-h-screen bg-background flex flex-col lg:flex-row"}>
      {/* Small screens: a bar with the menu, in place of the sidebar */}
      {!generator && (
        <header className="sticky top-0 z-40 flex h-14 shrink-0 items-center justify-between border-b border-border bg-card px-4 lg:hidden">
          <Link to="/dashboard" className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-md bg-primary font-semibold text-primary-foreground">C</span>
            <span className="text-[15px] font-semibold tracking-tight">CarthaPos</span>
          </Link>
          <Button size="icon" variant="ghost" aria-label={t("dashboard.nav.menu")} aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}>
            <Menu className="size-5" />
          </Button>
        </header>
      )}
      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent side="left" className="flex w-72 max-w-[85vw] flex-col gap-0 p-0 lg:hidden">
          <SheetTitle className="border-b border-border px-5 py-4 text-[15px]">CarthaPos</SheetTitle>
          <SheetDescription className="sr-only">{t("dashboard.nav.menu")}</SheetDescription>
          {menu(false)}
        </SheetContent>
      </Sheet>

      {/* Sidebar */}
      {!(generator && POS_BUILDER_V1) && (
      <aside className={`border-r border-border bg-card hidden lg:block transition-[width] duration-200 ${sidebarCollapsed ? "w-16" : "w-[230px]"}`}>
        <div className="flex flex-col h-full">
          {/* Logo */}
          <div className="px-3 py-3 border-b border-border flex items-center justify-between">
            <Link to="/" className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-md bg-primary text-primary-foreground flex items-center justify-center">
                <span className="font-semibold text-base">C</span>
              </div>
              {!sidebarCollapsed && (
                <span className="text-[15px] font-semibold tracking-tight text-foreground">
                  CarthaPos
                </span>
              )}
            </Link>
            <Button
              size="icon"
              variant="ghost"
              onClick={() => setSidebarCollapsed((v) => !v)}
              title={sidebarCollapsed ? "Développer" : "Réduire"}
            >
              {sidebarCollapsed ? "»" : "«"}
            </Button>
          </div>

          {menu(sidebarCollapsed)}
        </div>
      </aside>
      )}

      {/* Main Content — a single centered, width-capped column so every
          section lines up the way "Mon espace BI" does. Full-bleed pages
          (the generator's live preview, an embedded dashboard) opt out. */}
      <div className={`flex-1 min-h-0 min-w-0 ${generator ? "overflow-y-auto" : "lg:overflow-y-auto"}`}>
        <div className={fullBleed ? (generator ? "h-full" : "") : "mx-auto max-w-6xl p-4 sm:p-6"}>
          {atGenerator && !onPc ? <GeneratorNeedsPc /> : <Outlet />}
        </div>
      </div>
    </div>
  );
};

export default DashboardLayout;
