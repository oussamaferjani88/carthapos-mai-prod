import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/portal/button";
import Logo from "@/components/Logo";

export default function NotFound() {
  const { t } = useTranslation();
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-background p-6 text-center">
      <Logo className="mb-4" />
      <h1 className="text-2xl font-bold">{t("common.notFound")}</h1>
      <p className="max-w-sm text-muted-foreground">{t("common.notFoundText")}</p>
      <Button asChild><Link to="/">{t("auth.backToHome")}</Link></Button>
    </main>
  );
}
