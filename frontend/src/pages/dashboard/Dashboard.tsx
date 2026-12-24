import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { ArrowRight, BarChart3, ChevronRight, Gift, LifeBuoy, Plus, Settings2 } from "lucide-react";
import { Button } from "@/components/portal/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import PageHeader from "@/components/portal/PageHeader";
import { useOnPc } from "@/hooks/useOnPc";
import { sectorLabel } from "@/lib/sectorLabel";
import { posStatusMeta } from "@/lib/posStatus";
import { getAuthUser, getAuthClient, authFetch } from "@/lib/auth";

const API_BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:3001/api";

type License = {
  id: string;
  sector: string;
  buildStatus?: string | null;
  createdAt: string;
  isActive: boolean;
  modules?: { id: string }[];
  client?: { name?: string };
  configuration?: { businessName?: string };
};

const statusOf = (license: License) =>
  ({ building: "building", completed: "ready", failed: "failed" })[license.buildStatus ?? ""] ?? (license.isActive ? "active" : "inactive");

/** The portal's first page: the latest tills, and what to do next. Everything about a till is in « Mes caisses ». */
export default function Dashboard() {
  const { t, i18n } = useTranslation();
  const onPc = useOnPc();
  const user = getAuthUser();
  const client = getAuthClient();
  const [licenses, setLicenses] = useState<License[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    const id = getAuthClient()?.id || getAuthUser()?.id;
    if (!id) return setLicenses([]);
    setFailed(false);
    try {
      const email = getAuthClient()?.email || getAuthUser()?.email;
      const params = new URLSearchParams({ userId: id, ...(email ? { userEmail: email } : {}) });
      const response = await authFetch(`${API_BASE_URL}/licenses?${params}`, {
        headers: { "X-User-Id": id, ...(email ? { "X-User-Email": email } : {}) },
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const body = (await response.json()) as { data?: License[] };
      setLicenses(Array.isArray(body?.data) ? body.data : []);
    } catch (error) {
      console.error(error);
      setFailed(true);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const building = licenses?.some((license) => license.buildStatus === "building");
  useEffect(() => {
    if (!building) return;
    const timer = setInterval(load, 8000);
    return () => clearInterval(timer);
  }, [building, load]);

  const latest = [...(licenses ?? [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 3);
  const next = [
    { to: "/dashboard/bi", icon: BarChart3, title: t("dashboard.biTitle"), text: t("dashboard.biText") },
    { to: "/dashboard/affiliate", icon: Gift, title: t("dashboard.affiliateTitle"), text: t("dashboard.affiliateText") },
    { to: "/docs", icon: LifeBuoy, title: t("dashboard.helpTitle"), text: t("dashboard.helpText") },
  ];

  return (
    <div className="space-y-8">
      <PageHeader title={t("dashboard.hello", { name: client?.name || user?.username || "" })} text={t("dashboard.subtitle")}>
        {onPc && latest.length > 0 && <Button asChild><Link to="/pos-generator"><Plus />{t("dashboard.createNew")}</Link></Button>}
      </PageHeader>

      {failed ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-5">
          {t("dashboard.loadFailed")}<Button variant="outline" onClick={load}>{t("dashboard.retry")}</Button>
        </div>
      ) : !licenses ? (
        <Skeleton className="h-44 w-full rounded-xl" />
      ) : latest.length === 0 ? (
        <section className="rounded-xl border bg-card p-6 sm:p-8">
          <h2 className="text-xl">{t("dashboard.startTitle")}</h2>
          <p className="mt-1 text-muted-foreground">{t("dashboard.startText")}</p>
          <ol className="mt-6 grid gap-5 md:grid-cols-3">
            {(t("dashboard.steps", { returnObjects: true }) as string[]).map((step, i) => (
              <li key={step} className="flex items-start gap-3 md:border-t-2 md:border-primary md:pt-4">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-semibold text-accent-foreground">{i + 1}</span>{step}
              </li>
            ))}
          </ol>
          {onPc ? (
            <Button asChild size="lg" className="mt-7"><Link to="/pos-generator">{t("dashboard.createNew")}<ArrowRight /></Link></Button>
          ) : (
            <p className="mt-6 font-medium">{t("needsPc.short")}</p>
          )}
        </section>
      ) : (
        <section>
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="text-lg">{t("dashboard.myTills")}</h2>
            <Link to="/dashboard/projects" className="inline-flex items-center gap-1 py-1 text-sm font-medium text-primary hover:underline">{t("dashboard.allTills")}<ChevronRight className="size-4" /></Link>
          </div>
          <ul className="divide-y overflow-hidden rounded-xl border bg-card">
            {latest.map((license) => {
              const status = posStatusMeta(statusOf(license));
              return (
                <li key={license.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate font-semibold">{license.configuration?.businessName || license.client?.name || "CarthaPOS"}</span>
                      <Badge variant={status.variant}>{status.label}</Badge>
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {[sectorLabel(license.sector, i18n.resolvedLanguage), t("dashboard.modules", { count: license.modules?.length ?? 0 }), t("dashboard.created", { date: new Date(license.createdAt).toLocaleDateString(i18n.resolvedLanguage) })].join(" · ")}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    {onPc && <Button asChild variant="outline"><a href={`/pos-generator?licenseId=${encodeURIComponent(license.id)}`}><Settings2 />{t("dashboard.edit")}</a></Button>}
                    <Button asChild variant="outline"><Link to="/dashboard/projects">{t("dashboard.install")}</Link></Button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section>
        <h2 className="mb-3 text-lg">{t("dashboard.more")}</h2>
        <ul className="grid gap-3 md:grid-cols-3">
          {next.map(({ to, icon: Icon, title, text }) => (
            <li key={to}>
              <Link to={to} className="flex h-full items-start gap-3.5 rounded-xl border bg-card p-5 transition-colors hover:border-primary/50">
                <Icon className="mt-0.5 size-5 shrink-0 text-primary" />
                <span><span className="block font-semibold">{title}</span><span className="mt-1 block text-sm leading-relaxed text-muted-foreground">{text}</span></span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
