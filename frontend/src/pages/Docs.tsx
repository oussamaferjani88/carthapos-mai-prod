import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/portal/button";
import { PageTop, Section } from "@/components/site/Section";
import { siteText } from "@/content/site";

/** « Aide »: the first steps, from the account to the BI dashboard. */
export default function Docs() {
  const { i18n } = useTranslation();
  const { help } = siteText(i18n.resolvedLanguage ?? "fr");
  return (
    <main>
      <PageTop title={help.title} text={help.text} />
      <Section>
        <div className="grid gap-5 md:grid-cols-2">
          {help.list.map((guide) => (
            <article key={guide.title} className="rounded-xl border bg-card p-6">
              <h2 className="text-lg">{guide.title}</h2>
              <ol className="mt-4 space-y-3">
                {guide.steps.map((step, i) => (
                  <li key={step} className="flex gap-3 leading-relaxed">
                    <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-semibold text-accent-foreground">{i + 1}</span>{step}
                  </li>
                ))}
              </ol>
            </article>
          ))}
        </div>
        <div className="mt-10 flex flex-col gap-4 border-t pt-8 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg">{help.more}</h2>
            <p className="mt-1 text-muted-foreground">{help.moreText}</p>
          </div>
          <Button asChild className="self-start"><Link to="/contact">{help.contact}</Link></Button>
        </div>
      </Section>
    </main>
  );
}
