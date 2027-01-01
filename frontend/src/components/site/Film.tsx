import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Pause, Play, RotateCcw } from "lucide-react";
import { Button } from "@/components/portal/button";
import { cn } from "@/lib/utils";
import film from "@/assets/site/film.mp4";
import filmSmall from "@/assets/site/film-small.mp4";
import picture from "@/assets/site/film.webp";

/** The scenes are white, then black, and slide into each other: what is around the picture takes
 *  the colour of its left and right edges, so that no bar ever shows beside it. */
function followEdges(player: HTMLVideoElement, around: HTMLElement) {
  const canvas = document.createElement("canvas");
  canvas.width = 2;
  canvas.height = 1;
  const pen = canvas.getContext("2d", { willReadFrequently: true });
  if (!pen) return () => {};
  let turn = 0;
  let last = "";
  const paint = () => {
    turn = requestAnimationFrame(paint);
    if (player.paused || player.readyState < 2) return;
    const { videoWidth: w, videoHeight: h } = player;
    pen.drawImage(player, 2, h * 0.02, 2, 2, 0, 0, 1, 1);
    pen.drawImage(player, w - 4, h * 0.02, 2, 2, 1, 0, 1, 1);
    const [r1, g1, b1, , r2, g2, b2] = pen.getImageData(0, 0, 2, 1).data;
    const colours = `linear-gradient(90deg, rgb(${r1} ${g1} ${b1}) 50%, rgb(${r2} ${g2} ${b2}) 50%)`;
    if (colours !== last) around.style.backgroundImage = last = colours;
  };
  paint();
  return () => cancelAnimationFrame(turn);
}

export type FilmText = { alt: string; message: string; start: string; play: string; pause: string; replay: string };

/** The film of the home page. It plays once, when it is on the screen, and leaves its message and a button.
 *  Without movement (the visitor's setting, or a film that cannot play) the message is there at once, over a picture. */
export default function Film({ text }: { text: FilmText }) {
  const section = useRef<HTMLElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const stoppedByHand = useRef(false);
  const [src] = useState(() => (window.matchMedia("(max-width: 767px)").matches ? filmSmall : film));
  const [still, setStill] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [playing, setPlaying] = useState(false);
  const [over, setOver] = useState(false);

  useEffect(() => {
    const player = video.current;
    if (!player || still) return;
    const watch = new IntersectionObserver(([entry]) => {
      if (entry.intersectionRatio < 0.5) player.pause();
      else if (!player.ended && !stoppedByHand.current) {
        // Leaving the screen while it starts is not a failure.
        player.play().catch((error: DOMException) => error.name !== "AbortError" && setStill(true));
      }
    }, { threshold: [0, 0.5] });
    watch.observe(player);
    const stopFollowing = section.current ? followEdges(player, section.current) : undefined;
    return () => { watch.disconnect(); stopFollowing?.(); };
  }, [still]);

  const press = () => {
    const player = video.current;
    if (!player) return;
    stoppedByHand.current = playing;
    if (playing) return player.pause();
    if (still || over) player.currentTime = 0;
    setOver(false);
    player.play().then(() => setStill(false)).catch(() => setStill(true));
  };

  const message = over || still;
  const [Icon, label] = playing ? [Pause, text.pause] : message ? [RotateCcw, still ? text.play : text.replay] : [Play, text.play];
  return (
    <section ref={section} className="relative flex h-[max(56.25vw,21rem)] max-h-[calc(100svh-4rem)] scroll-mt-16 items-center justify-center overflow-hidden bg-black text-white">
      {/* The message covers the last scene, which shows the logo too. */}
      <div className={cn("absolute inset-0 z-10 bg-black transition-opacity duration-700", !message && "invisible opacity-0")} />
      {still && <img src={picture} alt="" className="absolute inset-0 z-10 size-full object-cover opacity-25" />}
      <video
        ref={video}
        src={src}
        aria-label={text.alt}
        muted
        playsInline
        preload={still ? "none" : "metadata"}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => { setPlaying(false); setOver(true); }}
        onError={() => setStill(true)}
        className={cn("aspect-video w-full object-contain lg:w-[min(100%,calc((100svh-4rem)*16/9))] lg:[mask-image:linear-gradient(90deg,transparent,black_4%,black_96%,transparent)]", still && "invisible")}
      />
      <div className={cn("absolute inset-0 z-10 flex flex-col items-center justify-center px-6 text-center transition-opacity duration-1000", !message && "invisible opacity-0")}>
        <p className="text-5xl font-bold tracking-tight sm:text-7xl lg:text-8xl">CarthaPOS</p>
        <p className="mt-4 max-w-2xl text-balance text-lg opacity-85 sm:mt-6 sm:text-2xl">{text.message}</p>
        <Button asChild size="lg" className="film-button mt-8 sm:mt-10"><Link to="/register">{text.start}<ArrowRight /></Link></Button>
      </div>
      <button type="button" onClick={press} aria-label={label} title={label} className="absolute bottom-3 right-3 z-10 flex size-11 items-center justify-center rounded-full bg-neutral-600/70 text-white/90 transition-colors hover:bg-neutral-600 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white sm:bottom-5 sm:right-5">
        <Icon className="size-4" />
      </button>
    </section>
  );
}
