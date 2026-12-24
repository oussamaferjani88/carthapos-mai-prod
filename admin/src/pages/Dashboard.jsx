import { useState, useEffect } from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "../components/ui/card";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import {
  Users,
  FileText,
  Package,
  Activity,
  ArrowUpRight,
  Plus,
  RefreshCw,
  Calendar,
} from "lucide-react";
import { plural, sectorName } from "../lib/labels";
import PageHeader from "../components/shared/PageHeader";
import { adminApi, clientsApi, licensesApi } from "../lib/api";
import BiStatsSection from "../components/BiStatsSection";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";

export default function Dashboard() {
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const can = (permission) => hasPermission(permission);
  // Every number comes from GET /api/admin/stats; null while unknown, shown as « — ».
  const [stats, setStats] = useState(null);
  const [recentLicenses, setRecentLicenses] = useState([]);
  const [recentClients, setRecentClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState(new Date());

  useEffect(() => {
    loadDashboardData();
    const interval = setInterval(() => {
      loadDashboardData();
    }, 300000);
    return () => clearInterval(interval);
  }, []);

  const loadDashboardData = async () => {

    // RBAC-resilient: each section is fetched independently so a missing
    // permission (403) only blanks that section, not the whole dashboard.
    const safeGet = async (fn) => {
      try {
        const res = await fn();
        return res.data || [];
      } catch (error) {
        console.warn(
          "Dashboard: data skipped (insufficient permission?)",
          error?.response?.status,
        );
        return [];
      }
    };

    const [clients, licenses, figures] = await Promise.all([
      can("clients.view") ? safeGet(() => clientsApi.getAll()) : [],
      can("licenses.view") ? safeGet(() => licensesApi.getAll()) : [],
      adminApi.stats().then((res) => res.data).catch(() => null),
    ]);
    setStats(figures);

    setRecentLicenses(
      licenses
        .filter((l) => l.createdAt)
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
        .slice(0, 5),
    );
    setRecentClients(
      clients
        .filter((c) => c.createdAt)
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
        .slice(0, 5),
    );

    setLastUpdated(new Date());
    setLoading(false);
  };

  const licences = stats?.licences;
  const generations = stats?.generations;
  const biOrders = Object.values(stats?.biOrders ?? {}).reduce((sum, n) => sum + n, 0);
  const biWaiting = stats?.biOrders?.PENDING_REVIEW ?? 0;

  const statCards = [
    {
      title: "Clients",
      value: stats?.clients,
      description: "Comptes actifs",
      icon: Users,
      permission: "clients.view",
      action: () => navigate("/clients"),
    },
    {
      title: "Licences actives",
      value: licences?.active,
      description: licences
        ? `${licences.total} au total${licences.expiringIn30Days ? `, ${plural(licences.expiringIn30Days, "expire", "expirent")} sous 30 jours` : ""}`
        : "",
      icon: FileText,
      permission: "licenses.view",
      action: () => navigate("/licenses"),
    },
    {
      title: "Caisses générées ce mois-ci",
      value: generations?.thisMonth,
      description: generations
        ? generations.failedThisMonth ? `${plural(generations.failedThisMonth, "échec")} ce mois-ci` : "Aucun échec"
        : "",
      icon: Package,
      permission: "pos.view",
      action: () => navigate("/pos-projects"),
    },
    {
      title: "Demandes d'analyses",
      value: stats ? biOrders : undefined,
      description: stats ? `${biWaiting} en attente` : "",
      icon: Activity,
      permission: "bi.requests",
      action: () => navigate("/bi-requests"),
    },
  ].filter((stat) => can(stat.permission));

  const canViewClients = can("clients.view");
  const canViewLicenses = can("licenses.view");

  if (loading) {
    return (
      <div className="space-y-4">
        <PageHeader title="Tableau de bord" description="Chargement..." />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[...Array(4)].map((_, i) => (
            <Card key={i} className="animate-pulse">
              <CardHeader className="pb-2">
                <div className="h-2.5 bg-muted rounded w-2/3"></div>
              </CardHeader>
              <CardContent className="pt-0">
                <div className="h-6 bg-muted rounded w-1/2 mb-1"></div>
                <div className="h-2 bg-muted rounded w-full"></div>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Tableau de bord"
        description={`Mis à jour à ${lastUpdated.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`}
        actions={
          <>
            <Button variant="outline" onClick={loadDashboardData}>
              <RefreshCw className="size-3.5" /> Actualiser
            </Button>
            {can("pos.view") && (
              <Button onClick={() => navigate("/pos-generator")}>
                <Plus className="size-3.5" /> Créer une caisse
              </Button>
            )}
          </>
        }
      />

      {/* KPI cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {statCards.map((stat) => (
          <Card
            key={stat.title}
            className="cursor-pointer transition-colors hover:bg-accent/30"
            onClick={stat.action}
          >
            <CardHeader className="flex flex-row items-center justify-between pb-1">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                {stat.title}
              </CardTitle>
              <span className="grid size-7 place-items-center rounded-md bg-muted text-muted-foreground">
                <stat.icon className="size-4" />
              </span>
            </CardHeader>
            <CardContent className="pt-0">
              <span className="text-3xl font-semibold tracking-tight tabular-nums">
                {stat.value ?? "—"}
              </span>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {stat.description}
              </p>
            </CardContent>
          </Card>
        ))}
      </div>

      {stats && (stats.errors.last7Days > 0 || stats.errors.refusedLast7Days > 0) && (
        <p className="text-[13px] text-muted-foreground">
          7 derniers jours : {plural(stats.errors.last7Days, "action")} en échec, {plural(stats.errors.refusedLast7Days, "refusée")}.
        </p>
      )}

      {/* Recent activity */}
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        {canViewLicenses && (
        /* Recent Licenses */
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-sm font-semibold">
                Licences récentes
              </CardTitle>
              <CardDescription>5 dernières</CardDescription>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => navigate("/licenses")}
            >
              Tout voir
              <ArrowUpRight className="size-3.5" />
            </Button>
          </CardHeader>
          <CardContent className="space-y-1">
            {recentLicenses.length === 0 ? (
              <div className="py-6 text-center">
                <FileText className="mx-auto size-6 text-muted-foreground/50 mb-1.5" />
                <p className="mb-2 text-xs text-muted-foreground">
                  Aucune licence
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => navigate("/pos-generator")}
                >
                  Créer une licence
                </Button>
              </div>
            ) : (
              recentLicenses.map((license) => (
                <div
                  key={license.id}
                  className="group flex cursor-pointer items-center justify-between rounded-md p-2 hover:bg-accent/50"
                  onClick={() => navigate("/licenses")}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-[13px] font-medium">
                        {license.client?.name ||
                          license.clientName ||
                          "Client inconnu"}
                      </span>
                      <Badge
                        variant={license.isActive ? "success" : "neutral"}
                        className=""
                      >
                        {license.isActive ? "Active" : "Inactive"}
                      </Badge>
                    </div>
                    <div className="mt-0.5 text-xs text-muted-foreground">
                      {sectorName(license.sector)} ·{" "}
                      {license.licenseType === "LIFETIME"
                        ? "À vie"
                        : "Abonnement"}
                    </div>
                  </div>
                  <div className="ml-2 flex flex-shrink-0 items-center gap-1 text-xs text-muted-foreground">
                    <Calendar className="size-3" />
                    {new Date(license.createdAt).toLocaleDateString("fr-FR", {
                      day: "numeric",
                      month: "short",
                    })}
                    <ArrowUpRight className="size-3 opacity-0 transition-opacity group-hover:opacity-100" />
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        )}

        {canViewClients && (
        /* Recent Clients */
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-sm font-semibold">
                Clients récents
              </CardTitle>
              <CardDescription>5 derniers</CardDescription>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => navigate("/clients")}
            >
              Tout voir
              <ArrowUpRight className="size-3.5" />
            </Button>
          </CardHeader>
          <CardContent className="space-y-1">
            {recentClients.length === 0 ? (
              <div className="py-6 text-center">
                <Users className="mx-auto size-6 text-muted-foreground/50 mb-1.5" />
                <p className="mb-2 text-xs text-muted-foreground">
                  Aucun client
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => navigate("/clients")}
                >
                  Ajouter un client
                </Button>
              </div>
            ) : (
              recentClients.map((client) => (
                <div
                  key={client.id}
                  className="group flex cursor-pointer items-center justify-between rounded-md p-2 hover:bg-accent/50"
                  onClick={() => navigate("/clients")}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <div className="grid size-7 flex-shrink-0 place-items-center rounded-full bg-muted text-xs font-semibold text-muted-foreground">
                      {client.name?.charAt(0).toUpperCase() || "C"}
                    </div>
                    <div className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium">
                        {client.name}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {client.email}
                      </span>
                    </div>
                  </div>
                  <div className="ml-2 flex flex-shrink-0 items-center gap-1 text-xs text-muted-foreground">
                    <Calendar className="size-3" />
                    {new Date(client.createdAt).toLocaleDateString("fr-FR", {
                      day: "numeric",
                      month: "short",
                    })}
                    <ArrowUpRight className="size-3 opacity-0 transition-opacity group-hover:opacity-100" />
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
        )}
      </div>

      {/* BI Analytics Statistics */}
      {can("bi.view") && (
        <div className="border-t pt-5">
          <BiStatsSection />
        </div>
      )}
    </div>
  );
}
