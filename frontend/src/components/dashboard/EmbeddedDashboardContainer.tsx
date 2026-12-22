import { useCallback, useEffect, useRef, useState } from "react";
import { RefreshCw, AlertCircle, LayoutDashboard, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { biFetch, businessTypeLabel } from "@/lib/bi-client";

type EmbedData = {
  dashboard: {
    id: string;
    clientId: string;
    name: string;
    description: string | null;
    status: string;
    businessType: string;
    createdAt: string;
    updatedAt: string;
    publishedAt: string | null;
  } | null;
  embedding: {
    available: boolean;
    enabled: boolean;
    iframeUrl: string | null;
    expiresAt: string | null;
    /** The signed link is short-lived: a new one is asked for after this many seconds. */
    refreshAfterSeconds?: number;
  };
};

type Props = {
  dashboardId: string;
};

export default function EmbeddedDashboardContainer({ dashboardId }: Props) {
  const [embedData, setEmbedData] = useState<EmbedData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // `quiet`: the renewal of the signed link, behind the dashboard already on screen.
  const fetchEmbedInfo = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    setError("");
    try {
      const res = await biFetch(`/bi/dashboards/${dashboardId}/embed`);
      if (!res.ok) throw new Error("Le tableau de bord ne s'est pas chargé.");
      const json = await res.json();
      const data: EmbedData = json.data || json;
      setEmbedData(data);
      if (refreshTimer.current) clearTimeout(refreshTimer.current);
      const seconds = data.embedding?.refreshAfterSeconds;
      if (seconds) refreshTimer.current = setTimeout(() => fetchEmbedInfo(true), seconds * 1000);
    } catch (err: any) {
      if (!quiet) setError(err.message || "Le tableau de bord ne s'est pas chargé.");
    } finally {
      if (!quiet) setLoading(false);
    }
  }, [dashboardId]);

  useEffect(() => {
    if (dashboardId) fetchEmbedInfo();
    return () => { if (refreshTimer.current) clearTimeout(refreshTimer.current); };
  }, [dashboardId, fetchEmbedInfo]);

  if (loading) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center justify-center py-16">
          <RefreshCw className="h-8 w-8 animate-spin text-muted-foreground mb-3" />
          <p className="text-sm text-muted-foreground">Chargement du tableau de bord…</p>
        </CardContent>
      </Card>
    );
  }

  if (error) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center justify-center py-12">
          <AlertCircle className="h-10 w-10 text-destructive mb-3" />
          <p className="text-sm text-destructive font-medium mb-2">{error}</p>
          <Button variant="outline" size="sm" onClick={() => fetchEmbedInfo()}>
            <RefreshCw className="mr-2 h-3 w-3" /> Réessayer
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (!embedData || !embedData.dashboard) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center justify-center py-12">
          <LayoutDashboard className="h-10 w-10 text-muted-foreground mb-3" />
          <p className="text-sm text-muted-foreground">Tableau de bord introuvable.</p>
        </CardContent>
      </Card>
    );
  }

  const { dashboard, embedding } = embedData;

  if (dashboard.status !== "PUBLISHED") {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Lock className="h-5 w-5 text-muted-foreground" />
            Tableau de bord en préparation
          </CardTitle>
          <CardDescription>
            Notre équipe le vérifie avant de le publier.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            Il s'ouvrira ici dès sa publication. Vous recevrez une notification.
          </p>
        </CardContent>
      </Card>
    );
  }

  if (embedding.enabled && embedding.iframeUrl) {
    return (
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <Badge variant="outline">{businessTypeLabel(dashboard.businessType)}</Badge>
        </div>
        <div className="w-full border rounded-lg overflow-hidden" style={{ height: "70vh" }}>
          <iframe
            src={embedding.iframeUrl}
            title={dashboard.name}
            width="100%"
            height="100%"
            style={{ border: "none" }}
            allow="fullscreen"
          />
        </div>
      </div>
    );
  }

  return (
    <Card>
      <CardContent className="flex flex-col items-center justify-center py-12">
        <LayoutDashboard className="h-10 w-10 text-muted-foreground mb-3" />
        <p className="text-sm font-medium text-center">Ce tableau de bord ne peut pas encore s'afficher.</p>
        <p className="text-xs text-muted-foreground mt-1 text-center max-w-md">
          Réessayez plus tard ou contactez-nous si cela continue.
        </p>
      </CardContent>
    </Card>
  );
}