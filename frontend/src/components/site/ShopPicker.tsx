import { useState } from "react";
import { cn } from "@/lib/utils";
import type { Piece } from "@/content/site";
import rest from "@/assets/site/home/photo-rest.webp";
import fast from "@/assets/site/home/photo-fast.webp";
import cafe from "@/assets/site/home/photo-cafe.webp";
import bakery from "@/assets/site/home/photo-bakery.webp";
import shop from "@/assets/site/home/photo-shop.webp";
import pharma from "@/assets/site/home/photo-pharma.webp";
import salon from "@/assets/site/home/photo-salon.webp";
import { PieceCard } from "./PieceCard";

/** In the order of `shops.list`: the photo, and the point that shows the face in a narrow strip (upright on a PC, flat on a phone). */
const PHOTOS = [[rest, "30%", "55%"], [fast, "36%", "22%"], [cafe, "72%", "20%"], [bakery, "74%", "12%"], [shop, "60%", "35%"], [pharma, "28%", "30%"], [salon, "55%", "32%"]];

/** « Quel est votre commerce ? »: one photo per business, the chosen one open with a piece of its till. */
export default function ShopPicker({ shops }: { shops: { title: string; text: string; piece: Piece }[] }) {
  const [open, setOpen] = useState(0);
  return (
    <ul className="flex flex-col gap-2.5 lg:h-[32rem] lg:flex-row lg:gap-3">
      {shops.map((item, i) => {
        const [src, x, y] = PHOTOS[i];
        const on = i === open;
        return (
          <li key={item.title} className={cn("min-w-0 motion-safe:transition-[flex-grow,height] motion-safe:duration-500 lg:h-auto lg:basis-0", on ? "h-[29rem] lg:grow-[7]" : "h-20 lg:grow")}>
            <button type="button" aria-pressed={on} onClick={() => setOpen(i)}
              className="group relative block size-full overflow-hidden rounded-2xl bg-neutral-900 text-left text-white outline-none focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background lg:rounded-3xl">
              <img src={src} alt="" loading="lazy" style={{ objectPosition: `${x} ${on ? "center" : y}` }} className={cn("absolute inset-x-0 top-0 w-full object-cover lg:h-full", on ? "h-64" : "h-full")} />
              <span className={cn("absolute bg-gradient-to-t", on ? "inset-x-0 top-40 h-24 from-neutral-900 to-transparent lg:inset-0 lg:h-auto lg:from-black/85 lg:via-black/10" : "inset-0 from-black/85 via-black/45 to-black/25 group-hover:via-black/20")} />
              {on ? (
                <span className="absolute inset-x-4 bottom-4 flex flex-col gap-3 lg:inset-x-7 lg:bottom-6 lg:flex-row lg:items-end lg:justify-between">
                  <span>
                    <span className="block text-2xl font-bold tracking-tight lg:text-3xl">{item.title}</span>
                    <span className="mt-1 block text-white/90">{item.text}</span>
                  </span>
                  <PieceCard piece={item.piece} className="shrink-0 lg:w-56" />
                </span>
              ) : (
                <span className="absolute inset-x-5 top-1/2 -translate-y-1/2 text-lg font-semibold lg:inset-x-auto lg:bottom-6 lg:left-1/2 lg:top-auto lg:-translate-x-1/2 lg:translate-y-0 lg:rotate-180 lg:whitespace-nowrap lg:[writing-mode:vertical-rl]">{item.title}</span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
