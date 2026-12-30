import { cn } from "@/lib/utils";

/** The CarthaPOS mark, with its name unless `markOnly`. Black on a light page, white on a dark one; `light` is for a
 *  dark background whatever the theme. The browser tab has its own copy: assets/favicon.svg. */
export default function Logo({ markOnly = false, light = false, className }: { markOnly?: boolean; light?: boolean; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", light ? "text-white" : "text-foreground", className)}>
      <svg viewBox="0 0 32 32" className="size-8 shrink-0" {...(markOnly ? { role: "img", "aria-label": "CarthaPOS" } : { "aria-hidden": true })}>
        <rect width="32" height="32" rx="8" fill="currentColor" />
        <g className={light ? "text-black" : "text-background"}>
          <path d="M21.6 11.2a7.2 7.2 0 1 0 0 9.6" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" />
          <circle cx="22.4" cy="16" r="1.9" fill="currentColor" />
        </g>
      </svg>
      {!markOnly && <span className="text-[17px] font-semibold tracking-tight">CarthaPOS</span>}
    </span>
  );
}
