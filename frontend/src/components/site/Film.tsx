import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Pause, Play, RotateCcw } from "lucide-react";
import { Button } from "@/components/portal/button";
import { cn } from "@/lib/utils";
import filmFr from "@/assets/site/film-fr.mp4";
import filmFrSmall from "@/assets/site/film-fr-small.mp4";
import filmEn from "@/assets/site/film-en.mp4";
import filmEnSmall from "@/assets/site/film-en-small.mp4";
import pictureFr from "@/assets/site/film-fr.webp";
import pictureEn from "@/assets/site/film-en.webp";

/** Made by scripts/film (see its README): the words in the picture are in the film's language. */
const FILMS = {
  fr: { large: filmFr, small: filmFrSmall, picture: pictureFr },
  en: { large: filmEn, small: filmEnSmall, picture: pictureEn },
};

export type FilmText = { alt: string; message: string; start: string; play: string; pause: string; replay: string };

/** The film of the home page. It plays once, when it is on the screen, and leaves its message and a button.
 *  Without movement (the visitor's setting, or a film that cannot play) the message is there at once, over a picture. */
export default function Film({ language, text }: { language: "fr" | "en"; text: FilmText }) {
  const film = FILMS[language];
  const video = useRef<HTMLVideoElement>(null);
  const stoppedByHand = useRef(false);
  const [src] = useState(() => (window.matchMedia("(max-width: 767px)").matches ? film.small : film.large));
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
    return () => watch.disconnect();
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
    <section className="relative flex h-[max(56.25vw,21rem)] max-h-[calc(100svh-4rem)] scroll-mt-16 items-center justify-center overflow-hidden bg-black text-white">
      {still && <img src={film.picture} alt="" className="absolute inset-0 size-full object-cover opacity-25" />}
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
        className={cn("aspect-video w-full object-contain lg:w-[min(100%,calc((100svh-4rem)*16/9))] lg:[mask-image:linear-gradient(90deg,transparent,black_3%,black_97%,transparent)]", still && "invisible")}
      />
      <div className={cn("absolute inset-0 flex flex-col items-center justify-center px-6 text-center transition-opacity duration-1000", !message && "invisible opacity-0")}>
        <p className="text-5xl font-bold tracking-tight sm:text-7xl lg:text-8xl">CarthaPOS</p>
        <p className="mt-4 max-w-2xl text-balance text-lg opacity-85 sm:mt-6 sm:text-2xl">{text.message}</p>
        <Button asChild size="lg" className="film-button mt-8 sm:mt-10"><Link to="/register">{text.start}<ArrowRight /></Link></Button>
      </div>
      <button type="button" onClick={press} aria-label={label} title={label} className="absolute bottom-3 right-3 flex size-11 items-center justify-center rounded-full bg-white/10 text-white/80 transition-colors hover:bg-white/20 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white sm:bottom-5 sm:right-5">
        <Icon className="size-4" />
      </button>
    </section>
  );
}
