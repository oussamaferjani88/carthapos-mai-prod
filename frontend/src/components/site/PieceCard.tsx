import { cn } from "@/lib/utils";
import type { Piece } from "@/content/site";

/** A small piece of a till over a photo. An example for the eye only: always white, not read aloud, and its button is drawn. */
export function PieceCard({ piece, className }: { piece: Piece; className?: string }) {
  return (
    <span aria-hidden className={cn("block rounded-xl bg-white px-4 py-3 text-sm text-neutral-900 shadow-[0_18px_44px_-16px_rgba(20,22,28,0.5)]", className)}>
      {piece.title && <span className="mb-1.5 block font-semibold">{piece.title}</span>}
      {piece.lines.map(([name, value]) => (
        <span key={name} className="flex justify-between gap-4 py-0.5"><span>{name}</span><b className="whitespace-nowrap font-semibold tabular-nums">{value}</b></span>
      ))}
      {piece.button && <span className="mt-2.5 block rounded-lg bg-neutral-900 py-2 text-center text-[13px] font-semibold text-white">{piece.button}</span>}
    </span>
  );
}
