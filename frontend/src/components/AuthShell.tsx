import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowLeft, Check } from "lucide-react";
import LanguageSwitcher from "@/components/LanguageSwitcher";
import Logo from "@/components/Logo";
import { siteText } from "@/content/site";

/** Lines that flow across the panel, each one a little lower than the last. */
const LINES = Array.from({ length: 14 }, (_, i) => {
  const y = 150 + i * 17;
  const bend = 95 - i * 5;
  return `M-20 ${y} C 130 ${y - bend}, 230 ${y + bend}, 380 ${y} S 560 ${y - bend}, 640 ${y + 25}`;
});

/** The frame around every sign-in page: the brand on the left (PC), the form on the right. */
export default function AuthShell({ back, backLabel, headline, children }: { back: string; backLabel: string; headline: string; children: ReactNode }) {
  const { i18n } = useTranslation();
  const { notes } = siteText(i18n.resolvedLanguage ?? "fr").hero;
  return (
    <div className="grid min-h-dvh bg-background lg:grid-cols-[5fr_6fr]">
      <aside className="sticky top-0 hidden h-dvh p-3 lg:block">
        <div className="relative isolate flex h-full flex-col justify-between overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-700 via-purple-700 to-pink-600 p-10 text-white xl:p-12">
          <div aria-hidden className="absolute inset-0 -z-10">
            <div className="auth-glow absolute -right-24 -top-24 size-96 rounded-full bg-fuchsia-500/50 blur-3xl" />
            <div className="auth-glow absolute -left-32 top-1/3 size-96 rounded-full bg-indigo-500/60 blur-3xl [animation-delay:-6s]" />
            <div className="auth-glow absolute -bottom-32 -right-16 size-[28rem] rounded-full bg-orange-500/50 blur-3xl [animation-delay:-12s]" />
            <svg viewBox="0 0 600 500" preserveAspectRatio="none" className="absolute inset-x-0 top-[7%] h-[52%] w-full" fill="none" stroke="white">
              {LINES.map((d, i) => <path key={d} d={d} strokeOpacity={0.05 + i * 0.022} strokeWidth="1.2" vectorEffect="non-scaling-stroke" />)}
            </svg>
          </div>
          <Link to="/" className="self-start"><Logo light /></Link>
          <div>
            <p className="max-w-md text-balance text-4xl font-bold leading-tight tracking-tight xl:text-[2.7rem]">{headline.replace(/-/g, "\u2011")}</p>
            <ul className="mt-8 space-y-2.5 border-t border-white/25 pt-6">
              {notes.map((note) => <li key={note} className="flex items-center gap-2.5 font-medium"><Check className="size-4 shrink-0" />{note}</li>)}
            </ul>
          </div>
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
