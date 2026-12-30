import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** One band of a public page, with its title; `large` is for the home page. */
export function Section({ id, title, text, large = false, children, className }: { id?: string; large?: boolean; title?: string; text?: string; children: ReactNode; className?: string }) {
  return (
    <section id={id} className={cn("scroll-mt-16 px-5 py-14 sm:px-6 sm:py-20", className)}>
      <div className="mx-auto max-w-6xl">
        {title && (
          <div className="mb-8 max-w-2xl sm:mb-10">
            <h2 className={cn("text-balance font-bold", large ? "text-3xl sm:text-4xl" : "text-2xl sm:text-3xl")}>{title}</h2>
            {text && <p className="mt-3 text-base leading-relaxed text-muted-foreground sm:text-lg">{text}</p>}
          </div>
        )}
        {children}
      </div>
    </section>
  );
}

/** The top of a public page other than the home page. */
export function PageTop({ title, text }: { title: string; text: string }) {
  return (
    <div className="border-b bg-card px-5 pb-10 pt-28 sm:px-6 sm:pb-14 sm:pt-32">
      <div className="mx-auto max-w-6xl">
        <h1 className="max-w-3xl text-balance text-3xl font-bold sm:text-4xl">{title}</h1>
        <p className="mt-3 max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">{text}</p>
      </div>
    </div>
  );
}

/** A picture of the product in a plain window frame. */
export function Shot({ src, alt, className }: { src: string; alt: string; className?: string }) {
  return (
    <div className={cn("overflow-hidden rounded-xl border bg-card shadow-[0_20px_60px_-25px_rgba(20,22,28,0.35)]", className)}>
      <img src={src} alt={alt} loading="lazy" className="block w-full" />
    </div>
  );
}
