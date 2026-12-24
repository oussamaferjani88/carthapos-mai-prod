import { useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowRight, Check, ChevronDown } from "lucide-react";
import { Button } from "@/components/portal/button";
import { Section, Shot } from "@/components/site/Section";
import { SHOP_ICONS, siteText } from "@/content/site";
import saleShot from "@/assets/site/till-sale.webp";
import dashboardShot from "@/assets/site/till-dashboard.webp";
import productionShot from "@/assets/site/till-production.webp";
import biShot from "@/assets/site/bi-dashboard.webp";

const SHOTS = [dashboardShot, productionShot, biShot];

/** The home page. Its text is in src/content/site.ts; its pictures are the real product. */
export default function Index() {
  const { i18n } = useTranslation();
  const text = siteText(i18n.resolvedLanguage ?? "fr");
  const { hash } = useLocation();
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash]);

  return (
    <main>
      <section className="px-5 pb-14 pt-28 sm:px-6 sm:pb-20 sm:pt-36">
        <div className="mx-auto max-w-6xl">
          <div className="max-w-3xl">
            <h1 className="text-balance text-4xl font-bold leading-[1.1] sm:text-5xl lg:text-6xl">{text.hero.title}</h1>
            <p className="mt-5 max-w-2xl text-lg leading-relaxed text-muted-foreground">{text.hero.text}</p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Button asChild size="lg"><Link to="/register">{text.hero.start}<ArrowRight /></Link></Button>
              <Button asChild size="lg" variant="outline"><Link to="/features">{text.hero.see}</Link></Button>
            </div>
            <ul className="mt-7 flex flex-col gap-2 text-sm font-medium sm:flex-row sm:flex-wrap sm:gap-x-6">
              {text.hero.notes.map((note) => <li key={note} className="flex items-center gap-2"><Check className="size-4 shrink-0 text-primary" />{note}</li>)}
            </ul>
          </div>
          <Shot src={saleShot} alt={text.hero.alt} className="mt-12" />
        </div>
      </section>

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

      <section className="bg-[#0B4F4A] px-5 py-16 text-white sm:px-6 sm:py-20">
        <div className="mx-auto flex max-w-6xl flex-col gap-7 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-balance text-2xl font-bold sm:text-3xl">{text.end.title}</h2>
            <p className="mt-2 text-white/80">{text.end.text}</p>
          </div>
          <Button asChild size="lg" className="shrink-0 self-start bg-white text-[#0B4F4A] hover:bg-white/90"><Link to="/register">{text.end.cta}<ArrowRight /></Link></Button>
        </div>
      </section>
    </main>
  );
}
