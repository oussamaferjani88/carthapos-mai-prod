import { useState, useEffect, useCallback } from "react";
import { Link, Navigate, useParams, useNavigate } from "react-router-dom";
import { AlertCircle, ArrowLeft, RefreshCw, History, ChevronDown, PenLine } from "lucide-react";
import { Button } from "@/components/portal/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import PageHeader from "@/components/portal/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Collapsible, CollapsibleTrigger, CollapsibleContent } from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";
import { biFetch, resolveClientId, businessTypeLabel, DASHBOARD_STATUS_LABELS, type BiDashboard } from "@/lib/bi-client";
import { StatusBadge } from "@/components/bi/StatusBadge";
import EmbeddedDashboardContainer from "@/components/dashboard/EmbeddedDashboardContainer";

function formatDate(iso?: string): string {
  if (!iso) return "\u2014";
  return new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
}

function versionStatusLabel(status: string): string {
  if (status === "ACTIVE") return "Actif";
  if (status === "SUPERSEDED") return "Ancienne version";
  if (status === "PUBLISHED") return "Publié";
  return DASHBOARD_STATUS_LABELS[status] || status;
}

export default function BIDashboardViewer() {
  const { dashboardId } = useParams();
  const navigate = useNavigate();
  const [dashboard, setDashboard] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [versionHistory, setVersionHistory] = useState<BiDashboard[]>([]);
  const [versionHistoryOpen, setVersionHistoryOpen] = useState(false);

  const loadData = useCallback(async () => {
    if (!dashboardId || dashboardId === "list") return;
    setLoading(true);
    setError("");

    try {
      const dashRes = await biFetch(`/bi/dashboards/${dashboardId}`);
      if (!dashRes.ok) throw new Error("Ce tableau de bord n'existe plus.");
      const dashJson = await dashRes.json();
      setDashboard(dashJson.data || dashJson);

      const clientId = await resolveClientId();
      try {
        if (clientId) {
          const vhRes = await biFetch(`/bi/dashboards?clientId=${encodeURIComponent(clientId)}&pageSize=50`);
          if (vhRes.ok) {
            const vhJson = await vhRes.json();
            const items = Array.isArray(vhJson?.data?.items) ? (vhJson.data.items as BiDashboard[]) : [];
            setVersionHistory([...items].sort((a, b) => (b.version ?? 0) - (a.version ?? 0)));
          }
        }
      } catch { }
    } catch (err: any) {
      setError(err.message || "Impossible de charger ce tableau de bord.");
    } finally {
      setLoading(false);
    }
  }, [dashboardId]);

  useEffect(() => { loadData(); }, [loadData]);

  if (!dashboardId || dashboardId === "list") return <Navigate to="/dashboard/bi?tab=dashboards" replace />;

  if (loading) {
    return (
      <div className="flex items-center justify-center h-96">
        <div className="text-center">
          <RefreshCw className="h-8 w-8 animate-spin mx-auto text-muted-foreground" />
          <p className="mt-2 text-muted-foreground text-sm">Chargement du tableau de bord…</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center justify-center h-96">
        <Card>
          <CardContent className="pt-6 text-center">
            <AlertCircle className="h-12 w-12 mx-auto text-destructive mb-2" />
            <p className="text-destructive font-medium">{error}</p>
            <Button variant="outline" className="mt-4" onClick={loadData}>
              <RefreshCw className="mr-2 h-4 w-4" /> Réessayer
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!dashboard) return null;

  return (
    <div className="space-y-5 px-4 py-6 sm:px-8">
      <Link to="/dashboard/bi?tab=dashboards" className="inline-flex items-center gap-2 py-1 text-sm font-medium text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />Mes analyses</Link>
      <PageHeader
        title={dashboard.name}
        text={[businessTypeLabel(dashboard.businessType), dashboard.generatedAt && `Créé le ${formatDate(dashboard.generatedAt)}`, dashboard.assignment?.status === "SUPERSEDED" && "Ancienne version"].filter(Boolean).join(" · ")}
      >
        <Button variant="outline" onClick={loadData}><RefreshCw />Actualiser</Button>
        <Button variant="outline" onClick={() => navigate("/dashboard/bi/requests/new")}><PenLine />Demander un changement</Button>
      </PageHeader>

      <EmbeddedDashboardContainer dashboardId={dashboard.id} />

      {versionHistory.length > 1 && (
          <Card>
            <Collapsible open={versionHistoryOpen} onOpenChange={setVersionHistoryOpen}>
              <CardHeader className="pb-2">
                <CollapsibleTrigger asChild>
                  <button
                    type="button"
                    className="flex items-center justify-between w-full gap-2 text-left"
                    aria-label="Historique des versions"
                  >
                    <CardTitle className="text-base flex items-center gap-2">
                      <History className="h-4 w-4" />
                      Historique des versions
                    </CardTitle>
                    <ChevronDown className={cn("h-4 w-4 text-muted-foreground transition-transform", versionHistoryOpen ? "" : "-rotate-90")} />
                  </button>
                </CollapsibleTrigger>
              </CardHeader>
              <CollapsibleContent>
                <CardContent className="space-y-2">
                  {versionHistory.length === 0 ? (
                    <p className="text-xs text-muted-foreground text-center py-2">Aucune version disponible.</p>
                  ) : (
                    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {versionHistory.map((v) => {
                        const status = v.assignment?.status || v.status;
                        const isCurrent = v.id === dashboardId;
                        return (
                          <button
                            key={v.id}
                            type="button"
                            onClick={() => navigate(`/dashboard/bi-dashboard/${v.id}`)}
                            className={cn(
                              "w-full text-left rounded-lg border p-3 flex items-center gap-2 transition-colors hover:border-primary/50",
                              isCurrent ? "border-primary/50 bg-primary/5" : "border-border"
                            )}
                          >
                            <Badge variant="outline" className="text-xs shrink-0">Version {v.version}</Badge>
                            <StatusBadge status={status} label={versionStatusLabel(status)} className="text-xs shrink-0" />
                            <span className="text-xs text-muted-foreground ml-auto shrink-0">{formatDate(v.createdAt)}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </CardContent>
              </CollapsibleContent>
            </Collapsible>
          </Card>
      )}
    </div>
  );
}
