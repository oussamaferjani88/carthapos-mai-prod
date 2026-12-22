import { useState } from "react";
import { Menu } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Link } from "react-router-dom";
import LanguageSwitcher from "./LanguageSwitcher";
import ThemeToggle from "./ThemeToggle";
import { useTranslation } from "react-i18next";
import GlassSurface from "./GlassSurface";

const Navbar = () => {
  const { t } = useTranslation();
  const [menuOpen, setMenuOpen] = useState(false);
  const pages = [
    ["/", t('nav.home')],
    ["/features", t('nav.features')],
    ["/docs", "Docs"],
    ["/blog", "Blog"],
    ["/contact", "Contact"],
  ];

  return (
    <nav className="fixed top-0 left-0 right-0 z-50">
      <GlassSurface 
        width="100%"
        height={64}
        borderRadius={0}
        displace={8}
        distortionScale={-150}
        redOffset={3}
        greenOffset={12}
        blueOffset={18}
        brightness={65}
        opacity={0.85}
        backgroundOpacity={0.1}
        saturation={1.2}
        mixBlendMode="screen"
        className="border-b border-border/50"
      >
        <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
          {/* Logo */}
          <Link to="/" className="flex items-center">
            <span className="text-xl font-semibold tracking-tight">Carthapos</span>
          </Link>

          {/* Navigation Links */}
          <div className="hidden md:flex items-center gap-8">
            {pages.map(([href, label]) => (
              <Link key={href} to={href} className="text-sm font-medium hover:text-foreground/80 transition-colors">
                {label}
              </Link>
            ))}
          </div>

          {/* CTA Buttons */}
          <div className="flex items-center gap-1 sm:gap-3">
            <div className="hidden sm:flex items-center gap-3">
              <ThemeToggle />
              <LanguageSwitcher />
            </div>
            <Link to="/login">
              <Button variant="ghost" size="sm" className="hidden sm:inline-flex">
                {t('auth.login')}
              </Button>
            </Link>
            <Link to="/register">
              <Button size="sm">{t('nav.getStarted')}</Button>
            </Link>
            <Button size="icon" variant="ghost" className="md:hidden" aria-label={t('dashboard.nav.menu')} aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}>
              <Menu className="h-5 w-5" />
            </Button>
          </div>
          </div>
        </div>
      </GlassSurface>
      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent side="right" className="flex w-72 max-w-[85vw] flex-col gap-1 md:hidden">
          <SheetTitle className="mb-4">Carthapos</SheetTitle>
          <SheetDescription className="sr-only">{t('dashboard.nav.menu')}</SheetDescription>
          {[...pages, ["/login", t('auth.login')]].map(([href, label]) => (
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
    </nav>
  );
};

export default Navbar;
