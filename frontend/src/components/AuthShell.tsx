import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import LanguageSwitcher from "@/components/LanguageSwitcher";
import Logo from "@/components/Logo";
import till from "@/assets/site/till-sale.webp";

/** The frame around every sign-in page: the brand on the left (PC), the form on the right. */
export default function AuthShell({ back, backLabel, headline, children }: { back: string; backLabel: string; headline: string; children: ReactNode }) {
  return (
    <div className="grid min-h-dvh bg-background lg:grid-cols-[5fr_6fr]">
      <aside className="sticky top-0 hidden h-dvh flex-col overflow-hidden bg-[#0B4F4A] p-10 lg:flex xl:p-12">
        <Link to="/"><Logo light /></Link>
        <p className="mt-14 max-w-md text-balance text-3xl font-semibold leading-snug text-white xl:text-4xl">{headline}</p>
        <div className="relative mt-12 min-h-0 flex-1">
          <img src={till} alt="" className="absolute left-0 top-0 w-[840px] max-w-none rounded-xl shadow-2xl" />
        </div>
      </aside>
      <div className="flex min-w-0 flex-col">
        <div className="flex h-16 shrink-0 items-center justify-between px-4 sm:px-6">
          <Link to={back} className="inline-flex items-center gap-2 py-2 text-sm font-medium text-muted-foreground hover:text-foreground">
            <ArrowLeft className="size-4" />{backLabel}
          </Link>
          <LanguageSwitcher />
        </div>
        <main className="flex flex-1 items-center justify-center px-4 pb-12 pt-2 sm:px-6">
          <div className="w-full max-w-md">
            <Logo className="mb-6 lg:hidden" />
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
