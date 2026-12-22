import { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Check, Copy, Monitor } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

/** What a phone shows at the generator's address. */
export default function GeneratorNeedsPc() {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const address = `${window.location.origin}/pos-generator`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // No clipboard access: the address stays readable.
    }
  };

  return (
    <Card>
      <CardContent className="space-y-4 py-10 text-center">
        <Monitor className="mx-auto h-10 w-10 text-muted-foreground" />
        <h1 className="text-lg font-semibold">{t("needsPc.title")}</h1>
        <p className="mx-auto max-w-sm text-sm text-muted-foreground">{t("needsPc.text")}</p>
        <p className="break-all rounded-md border bg-muted px-3 py-2 font-mono text-sm">{address}</p>
        <div className="flex flex-wrap justify-center gap-2">
          <Button onClick={copy}>
            {copied ? <Check className="mr-2 h-4 w-4" /> : <Copy className="mr-2 h-4 w-4" />}
            {copied ? t("affiliate.copied") : t("affiliate.copyLink")}
          </Button>
          <Button variant="outline" asChild>
            <Link to="/dashboard/projects">{t("dashboard.nav.projects")}</Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
