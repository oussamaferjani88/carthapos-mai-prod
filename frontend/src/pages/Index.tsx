import { useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowRight, Check, ChevronDown } from "lucide-react";
import { Button } from "@/components/portal/button";
import { Section, Shot } from "@/components/site/Section";
import Film from "@/components/site/Film";
import Waves from "@/components/site/Waves";
import { DAILY_ICONS, GROUP_ICONS, HARDWARE_ICONS, SHOP_ICONS, siteText } from "@/content/site";
import dashboardShot from "@/assets/site/till-dashboard.webp";
import productionShot from "@/assets/site/till-production.webp";
import biShot from "@/assets/site/bi-dashboard.webp";

const SHOTS = [dashboardShot, productionShot, biShot];

/** The same ticket in the till's three languages: an example, shown whatever the site's language. */
const TICKETS = [
  { lang: "fr", name: "Français", lines: [["Sous-total", "24,000"], ["Remise", "-4,000"], ["Total", "20,000"]] },
  { lang: "en", name: "English", lines: [["Subtotal", "24.000"], ["Discount", "-4.000"], ["Total", "20.000"]] },
  { lang: "ar", name: "العربية", lines: [["المجموع الفرعي", "24.000"], ["التخفيض", "-4.000"], ["المجموع", "20.000"]] },
];

/** The home page. Its text is in src/content/site.ts; its pictures are the real product. */
export default function Index() {
  const { i18n } = useTranslation();
  const language = i18n.resolvedLanguage === "en" ? "en" : "fr";
  const text = siteText(language);
  const { hash } = useLocation();
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash]);

  return (
    <main>
      <section className="relative flex min-h-svh items-center justify-center overflow-hidden px-5 pb-16 pt-28 text-center sm:px-6">
        <Waves />
        <div className="relative mx-auto max-w-4xl">
            <h1 className="text-balance text-5xl font-bold leading-[1.08] md:text-7xl">{text.hero.title}</h1>
            <p className="mx-auto mt-7 max-w-2xl text-balance text-lg leading-relaxed md:text-xl">{text.hero.text}</p>
            <div className="mt-10 flex flex-col justify-center gap-3 sm:flex-row">
              <Button asChild size="lg"><Link to="/register">{text.hero.start}<ArrowRight /></Link></Button>
              <Button asChild size="lg" variant="outline"><Link to="/features">{text.hero.see}</Link></Button>
            </div>
            <ul className="mt-8 flex flex-col items-center gap-2 text-sm font-medium sm:flex-row sm:flex-wrap sm:justify-center sm:gap-x-6">
              {text.hero.notes.map((note) => <li key={note} className="flex items-center gap-2"><Check className="size-4 shrink-0 text-primary" />{note}</li>)}
            </ul>
        </div>
      </section>

      <Film key={language} language={language} text={{ ...text.film, start: text.hero.start }} />

      <Section title={text.shops.title} text={text.shops.text} className="border-y bg-card">
        <ul className="grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-4">
          {text.shops.list.map((shop, i) => {
            const Icon = SHOP_ICONS[i];
            return (
              <li key={shop.title} className="flex gap-3.5">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-accent text-primary"><Icon className="size-5" /></span>
                <div>
                  <h3 className="text-[15px]">{shop.title}</h3>
                  <p className="mt-0.5 text-sm text-muted-foreground">{shop.text}</p>
                </div>
              </li>
            );
          })}
        </ul>
      </Section>

      <Section title={text.steps.title}>
        <ol className="grid gap-8 md:grid-cols-3">
          {text.steps.list.map((step, i) => (
            <li key={step.title} className="border-t-2 border-primary pt-5">
              <span className="text-sm font-semibold tabular-nums text-primary">{i + 1}</span>
              <h3 className="mt-1 text-lg">{step.title}</h3>
              <p className="mt-2 leading-relaxed text-muted-foreground">{step.text}</p>
            </li>
          ))}
        </ol>
      </Section>

      <Section className="border-y bg-card">
        <div className="space-y-16 sm:space-y-24">
          {text.show.map((block, i) => (
            <div key={block.title} className="grid items-center gap-8 lg:grid-cols-[2fr_3fr] lg:gap-14">
              <div className={i % 2 ? "lg:order-2" : ""}>
                <h2 className="text-balance text-2xl font-bold sm:text-3xl">{block.title}</h2>
                <p className="mt-3 text-base leading-relaxed text-muted-foreground">{block.text}</p>
                <ul className="mt-5 space-y-2.5">
                  {block.points.map((point) => <li key={point} className="flex items-start gap-2.5"><Check className="mt-1 size-4 shrink-0 text-primary" />{point}</li>)}
                </ul>
              </div>
              <Shot src={SHOTS[i]} alt={block.title} className={i % 2 ? "lg:order-1" : ""} />
            </div>
          ))}
        </div>
      </Section>

      <Section title={text.modules.title} text={text.modules.text}>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {text.features.groups.map((group) => {
            const Icon = GROUP_ICONS[group.id];
            return (
              <li key={group.id} className="rounded-xl border bg-card p-6">
                <h3 className="flex items-center gap-3 text-lg"><Icon className="size-5 shrink-0" />{group.title}</h3>
                <ul className="mt-4 space-y-2 text-muted-foreground">
                  {group.items.map((item) => <li key={item.title} className="flex items-start gap-2.5"><Check className="mt-1 size-4 shrink-0 text-foreground" />{item.title}</li>)}
                </ul>
              </li>
            );
          })}
          <li className="flex flex-col items-start justify-between gap-6 rounded-xl border border-dashed border-input p-6">
            <p className="leading-relaxed text-muted-foreground">{text.features.note}</p>
            <Button asChild variant="outline"><Link to="/features">{text.modules.cta}<ArrowRight /></Link></Button>
          </li>
        </ul>
      </Section>

      <Section title={text.daily.title} text={text.daily.text} className="border-y bg-card">
        <ul className="grid gap-x-10 gap-y-9 sm:grid-cols-2 lg:grid-cols-3">
          {text.daily.list.map((item, i) => {
            const Icon = DAILY_ICONS[i];
            return (
              <li key={item.title}>
                <Icon className="size-6" />
                <h3 className="mt-3 text-lg">{item.title}</h3>
                <p className="mt-1.5 leading-relaxed text-muted-foreground">{item.text}</p>
              </li>
            );
          })}
        </ul>
      </Section>

      <Section>
        <div className="grid gap-8 lg:grid-cols-[2fr_3fr] lg:gap-14">
          <div>
            <h2 className="text-balance text-2xl font-bold sm:text-3xl">{text.hardware.title}</h2>
            <p className="mt-3 text-base leading-relaxed text-muted-foreground sm:text-lg">{text.hardware.text}</p>
          </div>
          <ul className="divide-y border-y">
            {text.hardware.list.map((item, i) => {
              const Icon = HARDWARE_ICONS[i];
              return (
                <li key={item.title} className="flex items-start gap-4 py-4">
                  <Icon className="mt-0.5 size-5 shrink-0" />
                  <div>
                    <h3 className="text-[15px]">{item.title}</h3>
                    <p className="mt-0.5 text-sm text-muted-foreground">{item.text}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </Section>

      <Section title={text.languages.title} text={text.languages.text} className="border-y bg-card">
        <ul className="grid gap-4 md:grid-cols-3">
          {TICKETS.map((ticket) => (
            <li key={ticket.lang} lang={ticket.lang} dir={ticket.lang === "ar" ? "rtl" : "ltr"} className="rounded-xl border bg-background p-6">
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

      <Section id="prix">
        <div className="grid gap-8 rounded-2xl border bg-card p-6 sm:p-10 lg:grid-cols-[3fr_2fr] lg:items-center">
          <div>
            <h2 className="text-balance text-2xl font-bold sm:text-3xl">{text.price.title}</h2>
            <p className="mt-3 max-w-xl text-base leading-relaxed text-muted-foreground">{text.price.text}</p>
            <Button asChild size="lg" className="mt-6"><Link to="/contact?sujet=prix">{text.price.cta}</Link></Button>
          </div>
          <ul className="space-y-3">
            {text.price.points.map((point) => <li key={point} className="flex items-start gap-2.5 font-medium"><Check className="mt-1 size-4 shrink-0 text-primary" />{point}</li>)}
          </ul>
        </div>
      </Section>

      <Section id="questions" title={text.faq.title} className="border-t bg-card">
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

      <section className="bg-neutral-950 px-5 py-16 text-white sm:px-6 sm:py-20">
        <div className="mx-auto flex max-w-6xl flex-col gap-7 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-balance text-2xl font-bold sm:text-3xl">{text.end.title}</h2>
            <p className="mt-2 text-white/80">{text.end.text}</p>
          </div>
          <Button asChild size="lg" className="shrink-0 self-start bg-white text-neutral-950 hover:bg-white/90"><Link to="/register">{text.end.cta}<ArrowRight /></Link></Button>
        </div>
      </section>
    </main>
  );
}
