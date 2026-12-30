import { useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowRight, Check, ChevronDown, Download } from "lucide-react";
import { Button } from "@/components/portal/button";
import { Section, Shot } from "@/components/site/Section";
import Film from "@/components/site/Film";
import Waves from "@/components/site/Waves";
import ShopPicker from "@/components/site/ShopPicker";
import { PieceCard } from "@/components/site/PieceCard";
import { DAILY_ICONS, GROUP_ICONS, HARDWARE_ICONS, siteText } from "@/content/site";
import { cn } from "@/lib/utils";
import truck from "@/assets/site/home/photo-truck.webp";
import boutique from "@/assets/site/home/photo-boutique.webp";
import counter from "@/assets/site/home/photo-counter.webp";
import cafepos from "@/assets/site/home/photo-cafepos.webp";
import bag from "@/assets/site/home/photo-bag.webp";
import menu from "@/assets/site/home/photo-menu.webp";
import market from "@/assets/site/home/photo-market.webp";
import kitchenFr from "@/assets/site/home/screen-cuisine-fr.webp";
import kitchenEn from "@/assets/site/home/screen-cuisine-en.webp";
import stockFr from "@/assets/site/home/screen-stock-fr.webp";
import stockEn from "@/assets/site/home/screen-stock-en.webp";
import eveningFr from "@/assets/site/home/screen-soir-fr.webp";
import eveningEn from "@/assets/site/home/screen-soir-en.webp";
import phoneFr from "@/assets/site/home/screen-phone-fr.webp";
import phoneEn from "@/assets/site/home/screen-phone-en.webp";
import editorFr from "@/assets/site/home/screen-editeur-fr.webp";
import editorEn from "@/assets/site/home/screen-editeur-en.webp";

/** Drawn by scripts/home (see its README): designs for this page, not captures of the till. */
const SCREENS = {
  fr: { show: [kitchenFr, stockFr, eveningFr], phone: phoneFr, editor: editorFr },
  en: { show: [kitchenEn, stockEn, eveningEn], phone: phoneEn, editor: editorEn },
};

/** The row of people under the waves: photo, where it is centred, size. No photo is used twice on the page. */
const PEOPLE = [
  [truck, "86%", "hidden h-72 w-44 sm:block lg:h-80 lg:w-52"],
  [boutique, "38%", "h-56 w-36 sm:h-80 sm:w-52 lg:h-96 lg:w-64"],
  [counter, "36%", "h-80 w-60 sm:h-[26rem] sm:w-96 lg:h-[30rem] lg:w-[29rem]"],
  [cafepos, "72%", "h-56 w-36 sm:h-80 sm:w-52 lg:h-96 lg:w-64"],
  [bag, "34%", "hidden h-72 w-44 sm:block lg:h-80 lg:w-52"],
];

/** The same ticket in the till's three languages: an example, shown whatever the site's language. */
const TICKETS = [
  { lang: "fr", name: "Français", lines: [["Sous-total", "24,000"], ["Remise", "-4,000"], ["Total", "20,000"]] },
  { lang: "en", name: "English", lines: [["Subtotal", "24.000"], ["Discount", "-4.000"], ["Total", "20.000"]] },
  { lang: "ar", name: "العربية", lines: [["المجموع الفرعي", "24.000"], ["التخفيض", "-4.000"], ["المجموع", "20.000"]] },
];

/** The home page. Its text is in src/content/site.ts; its photos and screens are made by scripts/home. */
export default function Index() {
  const { i18n } = useTranslation();
  const language = i18n.resolvedLanguage === "en" ? "en" : "fr";
  const text = siteText(language);
  const screens = SCREENS[language];
  const module = (group: number, item: number) => text.features.groups[group].items[item].title;
  const { hash } = useLocation();
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash]);

  return (
    <main>
      <section className="relative flex min-h-svh items-center justify-center overflow-hidden pb-16 pt-28 text-center">
        <Waves />
        <div className="relative mx-auto max-w-4xl px-5 sm:px-6">
          <h1 className="text-balance text-5xl font-bold leading-[1.08] md:text-7xl">{text.hero.title}</h1>
          <p className="mx-auto mt-6 max-w-2xl text-balance text-lg leading-relaxed md:text-xl">{text.hero.text}</p>
          <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
            <Button asChild size="lg"><Link to="/register">{text.hero.start}<ArrowRight /></Link></Button>
            <Button asChild size="lg" variant="outline"><Link to="/features">{text.hero.see}</Link></Button>
          </div>
        </div>
      </section>

      <section className="overflow-hidden border-t px-5 pb-14 pt-14 sm:pb-16 sm:pt-20">
        <div className="flex items-end justify-center gap-3 lg:gap-5">
          {PEOPLE.map(([src, x, size], i) => (
            <div key={src} className={cn("relative shrink-0", i === 2 && "z-10", size)}>
              <img src={src} alt="" style={{ objectPosition: `${x} center` }} className="size-full rounded-2xl object-cover shadow-[0_30px_60px_-30px_rgba(20,22,28,0.55)] lg:rounded-3xl" />
              {i === 2 && (
                <>
                  <PieceCard piece={{ lines: text.hero.ticket }} className="absolute -bottom-5 -left-10 w-48 text-left last:[&>span]:font-semibold sm:-left-16 sm:w-56" />
                  <span aria-hidden className="absolute -right-6 bottom-10 flex items-center gap-2.5 rounded-xl bg-white px-4 py-2.5 font-semibold text-neutral-900 shadow-[0_18px_44px_-16px_rgba(20,22,28,0.5)]">
                    <span className="flex size-8 items-center justify-center rounded-full bg-emerald-600 text-white"><Check className="size-4" /></span>{text.hero.paid}
                  </span>
                </>
              )}
            </div>
          ))}
        </div>
      </section>
      <ul className="flex flex-col items-center gap-2 border-y bg-card px-5 py-5 text-sm font-medium sm:flex-row sm:flex-wrap sm:justify-center sm:gap-x-8">
        {text.hero.notes.map((note) => <li key={note} className="flex items-center gap-2"><Check className="size-4 shrink-0 text-primary" />{note}</li>)}
      </ul>

      <Film key={language} language={language} text={{ ...text.film, start: text.hero.start }} />

      <Section large title={text.shops.title} text={text.shops.text}>
        <ShopPicker shops={text.shops.list} />
      </Section>

      <Section large title={text.steps.title} className="border-y bg-card">
        <ol className="grid gap-10 lg:grid-cols-[1fr_1.45fr_1fr] lg:gap-8">
          {text.steps.list.map((step, i) => (
            <li key={step.title}>
              <div aria-hidden className={cn("flex h-72 flex-col justify-center overflow-hidden rounded-2xl sm:h-80", ["site-warm-band p-6", "justify-start bg-[#dfe3ea]", "bg-neutral-900 text-white dark:bg-neutral-800"][i])}>
                {i === 0 && (
                  <>
                    <p className="mb-3 text-lg font-semibold">{text.steps.modules}</p>
                    {[module(2, 0), module(2, 1), module(2, 2), module(3, 1), module(1, 5)].map((name, n) => (
                      <p key={name} className="mt-2 flex items-center justify-between rounded-lg bg-card px-3.5 py-2 font-medium">
                        {name}<span className={cn("flex h-5 w-9 rounded-full p-0.5", n < 3 ? "site-warm-fill justify-end" : "bg-neutral-400")}><span className="size-4 rounded-full bg-white" /></span>
                      </p>
                    ))}
                  </>
                )}
                {i === 1 && <img src={screens.editor} alt="" loading="lazy" className="block w-full" />}
                {i === 2 && (
                  <div className="mx-auto w-52 text-center">
                    <span className="site-warm-fill mx-auto flex size-20 items-center justify-center rounded-3xl"><Download className="size-9" /></span>
                    <p className="mt-5 text-lg font-semibold">{text.steps.installing}</p>
                    <div className="mt-4 h-2.5 rounded-full bg-neutral-700"><div className="site-warm-fill h-2.5 w-3/4 rounded-full" /></div>
                  </div>
                )}
              </div>
              <h3 className="mt-6 text-xl">{step.title}</h3>
              <p className="mt-2 text-base leading-relaxed text-muted-foreground">{step.text}</p>
            </li>
          ))}
        </ol>
      </Section>

      <Section>
        <div className="space-y-20 sm:space-y-28">
          {text.show.map((block, i) => (
            <div key={block.title} className={cn("grid items-center gap-8 lg:gap-16", i % 2 ? "lg:grid-cols-[3fr_2fr]" : "lg:grid-cols-[2fr_3fr]")}>
              <Pitch {...block} className={i % 2 ? "lg:order-2" : ""} />
              <div className={cn("relative", i % 2 && "lg:order-1", i === 2 && "mb-8")}>
                <Shot src={screens.show[i]} alt="" />
                {i === 2 && <PieceCard piece={text.lowStock} className="absolute -bottom-8 right-3 w-56 lg:-right-6" />}
              </div>
            </div>
          ))}
        </div>
      </Section>

      <section className="site-warm-band px-5 pt-14 sm:px-6 lg:pt-10">
        <div className="mx-auto grid max-w-6xl gap-10 lg:grid-cols-[1fr_24rem] lg:gap-20">
          <Pitch {...text.analysis} className="self-center lg:pb-10" />
          <div className="mx-auto h-[27rem] w-72 overflow-hidden rounded-t-[2.75rem] border-[10px] border-b-0 border-neutral-900 bg-white shadow-[0_30px_70px_-25px_rgba(60,20,5,0.5)] sm:h-[35rem] sm:w-80">
            <img src={screens.phone} alt="" loading="lazy" className="block w-full" />
          </div>
        </div>
      </section>

      <Section large title={text.modules.title} text={text.modules.text} className="bg-card">
        <ul className="grid grid-cols-2 gap-x-5 gap-y-10 sm:gap-x-7 lg:grid-cols-5">
          {text.features.groups.map((group) => {
            const Icon = GROUP_ICONS[group.id];
            return (
              <li key={group.id} className="border-t-2 border-primary pt-5">
                <Icon className="size-7" />
                <h3 className="mt-3.5 text-lg">{group.title}</h3>
                <ul className="mt-3 space-y-2 text-muted-foreground">
                  {group.items.map((item) => <li key={item.title}>{item.title}</li>)}
                </ul>
              </li>
            );
          })}
        </ul>
        <div className="mt-10 flex flex-col items-start justify-between gap-5 sm:flex-row sm:items-center">
          <p className="max-w-xl leading-relaxed text-muted-foreground">{text.features.note}</p>
          <Button asChild variant="outline"><Link to="/features">{text.modules.cta}<ArrowRight /></Link></Button>
        </div>
      </Section>

      <Section>
        <div className="grid gap-10 lg:grid-cols-[1fr_2fr] lg:gap-16">
          <div>
            <h2 className="text-balance text-3xl font-bold sm:text-4xl">{text.daily.title}</h2>
            <p className="mt-4 text-base leading-relaxed text-muted-foreground sm:text-lg">{text.daily.text}</p>
          </div>
          <ul className="grid gap-x-10 gap-y-9 sm:grid-cols-2">
            {text.daily.list.map((item, i) => {
              const Icon = DAILY_ICONS[i];
              return (
                <li key={item.title} className="flex gap-4">
                  <Icon className="site-warm-text mt-0.5 size-7 shrink-0" />
                  <div>
                    <h3 className="text-lg">{item.title}</h3>
                    <p className="mt-1.5 leading-relaxed text-muted-foreground">{item.text}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </Section>

      <Section large title={text.hardware.title} text={text.hardware.text} className="border-y bg-card">
        <ul className="grid divide-y rounded-2xl bg-background lg:grid-cols-5 lg:divide-x lg:divide-y-0">
          {text.hardware.list.map((item, i) => {
            const Icon = HARDWARE_ICONS[i];
            return (
              <li key={item.title} className="flex items-center gap-5 px-5 py-5 lg:flex-col lg:gap-4 lg:py-9 lg:text-center">
                <Icon className="size-9 shrink-0 lg:size-11" strokeWidth={1.6} />
                <div>
                  <h3 className="text-base">{item.title}</h3>
                  <p className="mt-1 text-sm text-muted-foreground">{item.text}</p>
                </div>
              </li>
            );
          })}
        </ul>
      </Section>

      <Section large title={text.languages.title} text={text.languages.text}>
        <ul className="grid gap-4 md:grid-cols-3">
          {TICKETS.map((ticket) => (
            <li key={ticket.lang} lang={ticket.lang} dir={ticket.lang === "ar" ? "rtl" : "ltr"} className="rounded-xl border bg-card p-6">
              <h3 className="text-lg">{ticket.name}</h3>
              <dl className="mt-4 space-y-2.5">
                {ticket.lines.map(([label, value]) => (
                  <div key={label} className="flex justify-between gap-4 border-b border-dashed border-input pb-2.5 last:border-0 last:pb-0 last:font-semibold">
                    <dt>{label}</dt><dd className="tabular-nums"><bdi dir="ltr">{value}</bdi></dd>
                  </div>
                ))}
              </dl>
            </li>
          ))}
        </ul>
      </Section>

      <Section id="prix" className="pt-0 sm:pt-0">
        <div className="grid overflow-hidden rounded-3xl bg-neutral-900 text-white dark:bg-neutral-800 lg:grid-cols-[1fr_1.15fr]">
          <div className="p-7 sm:p-12">
            <h2 className="text-balance text-3xl font-bold sm:text-4xl">{text.price.title}</h2>
            <p className="mt-4 text-base leading-relaxed text-white/80 sm:text-lg">{text.price.text}</p>
            <ul className="mt-6 space-y-3">
              {text.price.points.map((point) => <li key={point} className="flex items-start gap-2.5 font-medium"><Check className="mt-1 size-4 shrink-0" />{point}</li>)}
            </ul>
            <Button asChild size="lg" className="mt-8 bg-white text-neutral-950 hover:bg-white/90"><Link to="/contact?sujet=prix">{text.price.cta}</Link></Button>
          </div>
          <img src={menu} alt="" loading="lazy" className="h-64 w-full object-cover sm:h-80 lg:h-full lg:min-h-[30rem]" />
        </div>
      </Section>

      <Section large id="questions" title={text.faq.title} className="border-t bg-card">
        <div className="max-w-3xl divide-y border-y">
          {text.faq.list.map((item) => (
            <details key={item.title} className="group">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 font-medium [&::-webkit-details-marker]:hidden">
                {item.title}<ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
              </summary>
              <p className="pb-5 pr-8 leading-relaxed text-muted-foreground">{item.text}</p>
            </details>
          ))}
        </div>
      </Section>

      <section className="relative flex min-h-[34rem] items-end overflow-hidden bg-neutral-950 px-5 pb-14 pt-72 text-center text-white sm:min-h-[44rem] sm:px-6">
        <img src={market} alt="" loading="lazy" className="absolute inset-0 size-full object-cover object-[50%_10%]" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/55 to-transparent to-65%" />
        <div className="relative mx-auto max-w-3xl">
          <h2 className="text-balance text-4xl font-bold sm:text-6xl">{text.end.title}</h2>
          <p className="mx-auto mt-4 max-w-xl text-balance text-base text-white/90 sm:text-lg">{text.end.text}</p>
          <Button asChild size="lg" className="film-button mt-7"><Link to="/register">{text.end.cta}<ArrowRight /></Link></Button>
        </div>
      </section>
    </main>
  );
}

/** A title, a sentence and its points, beside a picture. */
function Pitch({ title, text, points, className }: { title: string; text: string; points: string[]; className?: string }) {
  return (
    <div className={className}>
      <h2 className="text-balance text-3xl font-bold sm:text-4xl">{title}</h2>
      <p className="mt-4 text-base leading-relaxed text-muted-foreground sm:text-lg">{text}</p>
      <ul className="mt-6 space-y-3">
        {points.map((point) => <li key={point} className="flex items-start gap-2.5"><Check className="mt-1 size-4 shrink-0 text-primary" />{point}</li>)}
      </ul>
    </div>
  );
}
