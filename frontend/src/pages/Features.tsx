import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowRight, Check } from "lucide-react";
import { Button } from "@/components/portal/button";
import { PageTop, Section } from "@/components/site/Section";
import { GROUP_ICONS, siteText } from "@/content/site";

export default function Features() {
  const { i18n } = useTranslation();
  const { features, end } = siteText(i18n.resolvedLanguage ?? "fr");
  return (
    <main>
      <PageTop title={features.title} text={features.text} />
      <Section>
        <p className="mb-10 flex items-start gap-2.5 font-medium"><Check className="mt-1 size-4 shrink-0 text-primary" />{features.note}</p>
        <div className="divide-y border-t">
          {features.groups.map((group) => {
            const Icon = GROUP_ICONS[group.id];
            return (
              <section key={group.id} className="grid gap-6 py-10 lg:grid-cols-[1fr_3fr]">
                <h2 className="flex items-center gap-3 self-start text-xl">
                  <span className="flex size-10 items-center justify-center rounded-lg bg-accent text-primary"><Icon className="size-5" /></span>{group.title}
                </h2>
                <ul className="grid gap-x-10 gap-y-6 sm:grid-cols-2">
                  {group.items.map((item) => (
                    <li key={item.title}>
                      <h3 className="text-[15px]">{item.title}</h3>
                      <p className="mt-1 leading-relaxed text-muted-foreground">{item.text}</p>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
        <Button asChild size="lg"><Link to="/register">{end.cta}<ArrowRight /></Link></Button>
      </Section>
    </main>
  );
}
