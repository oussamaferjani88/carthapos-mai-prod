import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { LucideIcon } from "lucide-react";
import AuthShell from "@/components/AuthShell";

/** One short step around signing in (forgotten password, new password, check your inbox). */
export default function AuthCard({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <AuthShell back="/login" backLabel={t("auth.backToLogin")} headline={t("auth.accountCreation")}>
      <div className="space-y-6 rounded-xl border bg-card p-6 shadow-sm sm:p-8">
        <div>
          <span className="inline-flex size-11 items-center justify-center rounded-lg bg-accent text-primary"><Icon className="size-5" /></span>
          <h1 className="mt-4 text-2xl font-bold">{title}</h1>
        </div>
        {children}
      </div>
    </AuthShell>
  );
}
