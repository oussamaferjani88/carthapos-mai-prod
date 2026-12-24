import { useState } from "react";
import { Menu } from "lucide-react";
import { Link, NavLink } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/portal/button";
import { getAuthClient, getAuthUser } from "@/lib/auth";
import LanguageSwitcher from "./LanguageSwitcher";
import ThemeToggle from "./ThemeToggle";
import Logo from "./Logo";

/** The menu of the public pages. */
const Navbar = () => {
  const { t } = useTranslation();
  const [menuOpen, setMenuOpen] = useState(false);
  const signedIn = Boolean(getAuthUser() || getAuthClient());
  const pages = [
    ["/", t("nav.home")],
    ["/features", t("nav.features")],
    ["/docs", t("nav.help")],
    ["/contact", t("nav.contact")],
  ];
  const [mainHref, mainLabel] = signedIn ? ["/dashboard", t("nav.mySpace")] : ["/register", t("nav.getStarted")];

  return (
    <header className="fixed inset-x-0 top-0 z-50 border-b bg-card/95 px-4 backdrop-blur sm:px-6">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3">
        <Link to="/" aria-label="CarthaPOS"><Logo /></Link>

        <nav className="hidden items-center gap-1 md:flex">
          {pages.map(([href, label]) => (
            <NavLink
              key={href}
              to={href}
              end={href === "/"}
              className={({ isActive }) => `rounded-md px-3 py-2 text-sm font-medium transition-colors ${isActive ? "text-primary" : "text-muted-foreground hover:text-foreground"}`}
            >
              {label}
            </NavLink>
          ))}
        </nav>

        <div className="flex items-center gap-1 sm:gap-2">
          <div className="hidden items-center md:flex">
            <ThemeToggle />
            <LanguageSwitcher />
          </div>
          {!signedIn && (
            <Button asChild variant="ghost" className="hidden sm:inline-flex"><Link to="/login">{t("auth.login")}</Link></Button>
          )}
          <Button asChild><Link to={mainHref}>{mainLabel}</Link></Button>
          <Button size="icon" variant="ghost" className="md:hidden" aria-label={t("dashboard.nav.menu")} aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}>
            <Menu className="size-5" />
          </Button>
        </div>
      </div>

      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent side="right" className="flex w-72 max-w-[85vw] flex-col gap-1 md:hidden">
          <SheetTitle className="mb-4"><Logo /></SheetTitle>
          <SheetDescription className="sr-only">{t("dashboard.nav.menu")}</SheetDescription>
          {[...pages, ...(signedIn ? [] : [["/login", t("auth.login")]])].map(([href, label]) => (
            <Link key={href} to={href} onClick={() => setMenuOpen(false)} className="rounded-md px-3 py-3 text-base font-medium hover:bg-accent">
              {label}
            </Link>
          ))}
          <div className="mt-auto flex gap-2 border-t pt-4">
            <ThemeToggle />
            <LanguageSwitcher />
          </div>
        </SheetContent>
      </Sheet>
    </header>
  );
};

export default Navbar;
