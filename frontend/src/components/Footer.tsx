import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Mail } from "lucide-react";
import { LEGAL_EMAIL } from "@/content/legal";
import Logo from "./Logo";

/** Only pages that exist. */
const Footer = () => {
  const { t } = useTranslation();
  const columns = [
    { title: t("footer.product.title"), links: [["/features", t("nav.features")], ["/#prix", t("footer.product.pricing")], ["/register", t("nav.getStarted")]] },
    { title: t("footer.resources.title"), links: [["/docs", t("nav.help")], ["/#questions", t("footer.resources.faq")], ["/contact", t("nav.contact")]] },
    { title: t("footer.legal.title"), links: [["/terms", t("footer.legal.terms")], ["/privacy", t("footer.legal.privacy")], ["/privacy#cookies", t("footer.legal.cookies")]] },
  ];

  return (
    <footer className="border-t bg-card px-5 sm:px-6">
      <div className="mx-auto max-w-6xl py-12">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1.3fr]">
          <div>
            <Logo />
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-muted-foreground">{t("footer.description")}</p>
            <a href={`mailto:${LEGAL_EMAIL}`} className="mt-4 inline-flex items-center gap-2 py-1 text-sm font-medium hover:text-primary">
              <Mail className="size-4" />{LEGAL_EMAIL}
            </a>
          </div>
          {columns.map((column) => (
            <div key={column.title}>
              <h3 className="text-sm font-semibold">{column.title}</h3>
              <ul className="mt-3 space-y-1">
                {column.links.map(([href, label]) => (
                  <li key={href}><Link to={href} className="inline-block py-1 text-sm text-muted-foreground hover:text-foreground">{label}</Link></li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <p className="mt-10 border-t pt-6 text-sm text-muted-foreground">© {new Date().getFullYear()} CarthaPOS. {t("footer.copyright")}</p>
      </div>
    </footer>
  );
};

export default Footer;
