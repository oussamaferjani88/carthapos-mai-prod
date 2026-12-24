import mark from "@/assets/favicon.svg";
import { cn } from "@/lib/utils";

/** The CarthaPOS mark, with its name unless `markOnly`. `light` is for a dark background. */
export default function Logo({ markOnly = false, light = false, className }: { markOnly?: boolean; light?: boolean; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <img src={mark} alt={markOnly ? "CarthaPOS" : ""} className={cn("size-8 shrink-0 rounded-lg", light && "ring-1 ring-white/25")} />
      {!markOnly && <span className={cn("text-[17px] font-semibold tracking-tight", light ? "text-white" : "text-foreground")}>CarthaPOS</span>}
    </span>
  );
}
