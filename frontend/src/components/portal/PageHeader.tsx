import type { ReactNode } from "react";

/** The top of every portal page: its title, one line, its main actions. */
export default function PageHeader({ title, text, children }: { title: string; text?: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold">{title}</h1>
        {text && <p className="mt-1 max-w-2xl text-[15px] leading-relaxed text-muted-foreground">{text}</p>}
      </div>
      {children && <div className="flex shrink-0 flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}
