import { useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { LEGAL_EMAIL, UPDATED, legalDocument } from "@/content/legal";

/** /terms and /privacy. The texts are in src/content/legal.ts. */
export default function Legal({ name }: { name: "terms" | "privacy" }) {
  const { t, i18n } = useTranslation();
  const { hash } = useLocation();
  const doc = legalDocument(i18n.resolvedLanguage, name);
  const other = name === "terms" ? "privacy" : "terms";

  // The router does not scroll by itself: to the section asked for, else to the top.
  useEffect(() => {
    const section = hash && document.getElementById(hash.slice(1));
    if (section) section.scrollIntoView();
    else window.scrollTo(0, 0);
  }, [hash, name]);

  return (
    <main className="mx-auto min-h-screen max-w-3xl px-5 pb-20 pt-28 sm:px-6">
      <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{doc.title}</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        {t("legal.updated", {
          date: new Date(`${UPDATED}T12:00:00`).toLocaleDateString(i18n.resolvedLanguage, { day: "numeric", month: "long", year: "numeric" }),
        })}
      </p>
      <p className="mt-6 text-lg leading-relaxed">{doc.intro}</p>

      {doc.sections.map((section) => (
        <section key={section.id} id={section.id} className="mt-10 scroll-mt-24">
          <h2 className="text-xl font-semibold">{section.title}</h2>
          {section.body.map((part, i) =>
            typeof part === "string" ? (
              <p key={i} className="mt-3 leading-relaxed text-muted-foreground">{part}</p>
            ) : (
              <ul key={i} className="mt-3 list-disc space-y-1.5 pl-5 leading-relaxed text-muted-foreground">
                {part.map((item) => <li key={item}>{item}</li>)}
              </ul>
            ),
          )}
        </section>
      ))}

      <p className="mt-12 border-t pt-6 leading-relaxed">
        {t("legal.contact")}{" "}
        <a href={`mailto:${LEGAL_EMAIL}`} className="break-words font-medium text-primary underline">{LEGAL_EMAIL}</a>
      </p>
      <p className="mt-3">
        <Link to={`/${other}`} className="font-medium text-primary underline">{t(`footer.legal.${other}`)}</Link>
      </p>
    </main>
  );
}
