import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Check, Copy, Gift, MessageCircle, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { API_BASE_URL, authFetch } from "@/lib/auth";

type Referral = {
  id: string;
  name: string | null;
  joinedAt: string;
  amount: number | null;
  status: "APPROVED" | "PAID" | null;
};

type AffiliateData =
  | { eligible: false }
  | { eligible: true; code: string; rate: number; owed: number; paid: number; referrals: Referral[] };

/** « Parrainage »: the client's own code and link, who used it and what it earned. */
export default function Affiliate() {
  const { t, i18n } = useTranslation();
  const [data, setData] = useState<AffiliateData | null>(null);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState<"link" | "code" | null>(null);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const res = await authFetch(`${API_BASE_URL}/affiliate/me`);
      if (!res.ok) throw new Error(String(res.status));
      setData((await res.json()).data);
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const locale = i18n.language?.startsWith("en") ? "en-GB" : "fr-FR";
  const money = (n: number) => `${n.toLocaleString(locale, { maximumFractionDigits: 3 })} DT`;
  const day = (iso: string) => new Date(iso).toLocaleDateString(locale);

  const copy = async (what: "link" | "code", text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      // No clipboard access: the field stays selectable.
    }
  };

  const header = (
    <div>
      <h1 className="text-xl font-semibold tracking-tight sm:text-[22px]">{t("affiliate.title")}</h1>
      <p className="mt-1 text-[13px] text-muted-foreground">{t("affiliate.subtitle")}</p>
    </div>
  );

  if (failed) {
    return (
      <div className="space-y-6">
        {header}
        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-3 py-6 text-sm">
            {t("affiliate.failed")}
            <Button size="sm" variant="outline" onClick={load}>{t("affiliate.retry")}</Button>
          </CardContent>
        </Card>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="space-y-6">
        {header}
        <p className="text-sm text-muted-foreground">{t("affiliate.loading")}</p>
      </div>
    );
  }

  if (data.eligible === false) {
    return (
      <div className="space-y-6">
        {header}
        <Card>
          <CardContent className="py-12 text-center">
            <Gift className="mx-auto mb-4 h-10 w-10 text-muted-foreground" />
            <h2 className="mb-2 text-base font-medium">{t("affiliate.lockedTitle")}</h2>
            <p className="mx-auto max-w-md text-sm text-muted-foreground">{t("affiliate.lockedText")}</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const link = `${window.location.origin}/register?ref=${data.code}`;
  const buyers = data.referrals.filter((r) => r.amount !== null).length;
  const rate = data.rate.toLocaleString(locale);

  return (
    <div className="space-y-6">
      {header}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("affiliate.shareTitle", { rate })}</CardTitle>
          <p className="text-sm text-muted-foreground">{t("affiliate.shareText")}</p>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <Input
              readOnly
              value={link}
              aria-label={t("affiliate.link")}
              onFocus={(e) => e.target.select()}
              className="min-w-0 flex-1 basis-64"
            />
            <Button onClick={() => copy("link", link)}>
              {copied === "link" ? <Check className="mr-2 h-4 w-4" /> : <Copy className="mr-2 h-4 w-4" />}
              {copied === "link" ? t("affiliate.copied") : t("affiliate.copyLink")}
            </Button>
            <Button variant="outline" asChild>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(t("affiliate.message", { link, interpolation: { escapeValue: false } }))}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <MessageCircle className="mr-2 h-4 w-4" />
                WhatsApp
              </a>
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted-foreground">{t("affiliate.code")}</span>
            <span className="rounded-md border bg-muted px-2.5 py-1 font-mono text-base font-semibold tracking-widest">{data.code}</span>
            <Button size="sm" variant="ghost" onClick={() => copy("code", data.code)}>
              {copied === "code" ? t("affiliate.copied") : t("affiliate.copy")}
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          [t("affiliate.signups"), String(data.referrals.length)],
          [t("affiliate.buyers"), String(buyers)],
          [t("affiliate.owed"), money(data.owed)],
          [t("affiliate.paid"), money(data.paid)],
        ].map(([label, value]) => (
          <Card key={label}>
            <CardContent className="pt-6">
              <p className="text-[13px] text-muted-foreground">{label}</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("affiliate.listTitle")}</CardTitle>
        </CardHeader>
        <CardContent>
          {data.referrals.length === 0 ? (
            <div className="py-8 text-center text-sm text-muted-foreground">
              <Users className="mx-auto mb-3 h-8 w-8" />
              {t("affiliate.empty")}
            </div>
          ) : (
            <ul className="divide-y">
              {data.referrals.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{r.name || t("affiliate.gone")}</p>
                    <p className="text-xs text-muted-foreground">{day(r.joinedAt)}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    {r.amount !== null && <span className="text-sm font-semibold tabular-nums">{money(r.amount)}</span>}
                    <Badge variant={r.status === "APPROVED" ? "default" : r.status === "PAID" ? "secondary" : "outline"}>
                      {t(`affiliate.status.${r.status || "NONE"}`)}
                    </Badge>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
