import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowLeft, type LucideIcon } from "lucide-react";
import { Card } from "@/components/ui/card";
import LanguageSwitcher from "@/components/LanguageSwitcher";

/** One short step around signing in (forgotten password, new password, check your inbox). */
export default function AuthCard({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <div className="relative flex min-h-screen items-center justify-center bg-background p-4">
      <Link
        to="/login"
        className="absolute left-6 top-6 flex items-center gap-2 text-sm font-medium text-foreground/80 transition-colors hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" />
        {t("auth.backToLogin")}
      </Link>
      <div className="absolute right-6 top-6">
        <LanguageSwitcher />
      </div>
      <Card className="w-full max-w-md space-y-6 p-8 shadow-xl">
        <div className="text-center">
          <div className="mb-4 inline-flex h-12 w-12 items-center justify-center rounded-full bg-primary/10">
            <Icon className="h-6 w-6 text-primary" />
          </div>
          <h1 className="text-2xl font-bold">{title}</h1>
        </div>
        {children}
      </Card>
    </div>
  );
}
