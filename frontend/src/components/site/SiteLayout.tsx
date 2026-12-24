import { Suspense, useEffect } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { Loader2 } from "lucide-react";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";

/** The public pages: the menu, the page, the footer. */
export default function SiteLayout() {
  const { pathname, hash } = useLocation();
  // The router keeps the scroll position: a new page starts at its top.
  useEffect(() => {
    if (!hash) window.scrollTo(0, 0);
  }, [pathname, hash]);

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Navbar />
      <div className="flex-1">
        <Suspense fallback={<div className="flex min-h-[70vh] items-center justify-center"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>}>
          <Outlet />
        </Suspense>
      </div>
      <Footer />
    </div>
  );
}
