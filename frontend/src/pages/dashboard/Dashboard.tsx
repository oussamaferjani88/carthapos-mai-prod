import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Plus, Package, Calendar, Download, Eye, RefreshCw, FileUp } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useOnPc } from "@/hooks/useOnPc";
import { posStatusMeta } from "@/lib/posStatus";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { useScrollAnimation } from "@/hooks/useScrollAnimation";
import { getAuthUser, getAuthClient, authFetch, openSignedDownload } from "@/lib/auth";

const API_BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:3001/api";

type PortalUser = {
  id?: string;
  email?: string;
};

type LicenseModule = {
  id: string;
  module?: {
    id?: string;
    displayName?: string;
    category?: string;
    isCore?: boolean;
  };
};

type License = {
  id: string;
  sector: string;
  buildStatus?: string | null;
  buildProjectPath?: string | null;
  licenseKey?: string;
  createdAt: string;
  isActive: boolean;
  modules?: LicenseModule[];
  client?: { name?: string; email?: string };
  configuration?: { businessName?: string; currency?: string; language?: string };
};

type PosSystem = {
  id: string;
  licenseId: string;
  name: string;
  type: string;
  modules: number;
  createdAt: string;
  status: string;
  raw: License;
};

const getPortalUser = (): PortalUser | null => {
  const authClient = getAuthClient();
  const authUser = getAuthUser();
  if (authClient?.id || authUser?.id) {
    return {
      id: authClient?.id || authUser?.id,
      email: authClient?.email || authUser?.email,
    };
  }

  try {
    const local = localStorage.getItem("user");
    if (local) return JSON.parse(local);
  } catch {
    // ignore
  }

  try {
    const session = sessionStorage.getItem("user");
    if (session) return JSON.parse(session);
  } catch {
    // ignore
  }

  return null;
};

const getStatusLabel = (license: License) => {
  if (license.buildStatus === "building") return "building";
  if (license.buildStatus === "completed") return "ready";
  if (license.buildStatus === "failed") return "failed";
  return license.isActive ? "active" : "inactive";
};

const Dashboard = () => {
  const { t } = useTranslation();
  const onPc = useOnPc();
  const { ref: headerRef, isVisible: headerVisible } = useScrollAnimation({ threshold: 0.2 });
  const [licenses, setLicenses] = useState<License[]>([]);
  const [loading, setLoading] = useState(false);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [selectedLicense, setSelectedLicense] = useState<License | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);

  const loadHistory = async () => {
    const user = getPortalUser();
    if (!user?.id) {
      setLicenses([]);
      return;
    }

    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set("userId", user.id);
      if (user.email) params.set("userEmail", user.email);

      const response = await authFetch(`${API_BASE_URL}/licenses?${params.toString()}`, {
        headers: {
          "Content-Type": "application/json",
          "X-User-Id": user.id,
          ...(user.email ? { "X-User-Email": user.email } : {}),
        },
      });

      if (!response.ok) {
        throw new Error("Failed to load POS history");
      }

      const data = (await response.json()) as License[];
      // Backend wraps via ApiResponse.success(): { status, message, data }
      const body = data as unknown as { data?: License[] };
      setLicenses(Array.isArray(body?.data) ? body.data : []);
    } catch (error) {
      console.error(error);
      setLicenses([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHistory();
  }, []);

  // Poll build status while there are pending builds.
  useEffect(() => {
    const pending = licenses.filter((l) => l.buildStatus === "building");
    if (pending.length === 0) return;

    const interval = setInterval(async () => {
      const updates = await Promise.all(
        pending.map(async (license) => {
          try {
            const response = await authFetch(`${API_BASE_URL}/pos/build-status/${license.id}`);
            if (!response.ok) return null;
            const data = await response.json();
            return { id: license.id, status: data.status as string };
          } catch {
            return null;
          }
        })
      );

      setLicenses((prev) =>
        prev.map((license) => {
          const update = updates.find((u) => u?.id === license.id);
          if (!update) return license;
          return {
            ...license,
            buildStatus:
              update.status === "completed"
                ? "completed"
                : update.status === "failed"
                ? "failed"
                : "building",
          };
        })
      );
    }, 8000);

    return () => clearInterval(interval);
  }, [licenses]);

  const posSystems = useMemo<PosSystem[]>(() => {
    return licenses.map((license) => ({
      id: license.id,
      licenseId: license.id,
      name: license.configuration?.businessName || license.client?.name || "POS System",
      type: license.sector,
      modules: license.modules?.length || 0,
      createdAt: license.createdAt,
      status: getStatusLabel(license),
      raw: license,
    }));
  }, [licenses]);

  const regeneratePOS = async (licenseId: string) => {
    setActionLoadingId(licenseId);
    try {
      const response = await authFetch(`${API_BASE_URL}/pos/generate`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ licenseId }),
      });

      if (!response.ok) {
        throw new Error("Failed to regenerate POS");
      }

      await loadHistory();
    } catch (error) {
      console.error(error);
    } finally {
      setActionLoadingId(null);
    }
  };

  // A signed 5-minute link to this licence's installer: a new tab cannot carry the token.
  const downloadPOS = async (licenseId: string) => {
    try {
      await openSignedDownload(`/pos/download-url?licenseId=${encodeURIComponent(licenseId)}`);
    } catch (error) {
      console.error(error);
    }
  };

  const openDetails = (license: License) => {
    setSelectedLicense(license);
    setDetailsOpen(true);
  };

  const stats = [
    {
      label: t("dashboard.stats.totalSystems"),
      value: posSystems.length,
      icon: Package,
    },
    {
      label: t("dashboard.stats.activeSystems"),
      value: posSystems.filter((p) => p.status === "active" || p.status === "ready").length,
      icon: Eye,
    },
    {
      label: t("dashboard.stats.totalModules"),
      value: posSystems.reduce((acc, p) => acc + p.modules, 0),
      icon: Package,
    },
  ];

  return (
    <div className="space-y-6">
      <div
        ref={headerRef}
        className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 transition-all duration-700 ${
          headerVisible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4"
        }`}
      >
        <div>
          <h1 className="text-xl font-semibold tracking-tight sm:text-[22px]">{t("dashboard.title")}</h1>
          <p className="mt-1 text-[13px] text-muted-foreground">{t("dashboard.subtitle")}</p>
        </div>
        {onPc && (
          <Link to="/pos-generator">
            <Button className="gap-2">
              <Plus className="w-4 h-4" />
              {t("dashboard.createNew")}
            </Button>
          </Link>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        {stats.map((stat, index) => (
          <Card key={index} className="animate-fade-in" style={{ animationDelay: `${index * 100}ms` }}>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">{stat.label}</CardTitle>
              <stat.icon className="w-5 h-5 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-semibold">{stat.value}</div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
          <CardHeader>
            <CardTitle>{t("dashboard.myPOS")}</CardTitle>
            <CardDescription>{t("dashboard.myPOSDescription")}</CardDescription>
            <Link
              to="/dashboard/projects"
              className="text-sm text-primary hover:underline inline-flex items-center gap-1"
            >
              Voir tous mes projets →
            </Link>
          </CardHeader>
          <CardContent>
            {loading && <div className="text-sm text-muted-foreground mb-4">Loading history...</div>}
            {posSystems.length === 0 ? (
              <div className="text-center py-12">
                <Package className="w-16 h-16 mx-auto text-muted-foreground/50 mb-4" />
                <h3 className="text-lg font-semibold mb-2">{t("dashboard.noPOS")}</h3>
                <p className="text-muted-foreground mb-6">{t("dashboard.noPOSDescription")}</p>
                {onPc ? (
                  <Link to="/pos-generator">
                    <Button className="gap-2">
                      <Plus className="w-4 h-4" />
                      {t("dashboard.createFirst")}
                    </Button>
                  </Link>
                ) : (
                  <p className="text-sm font-medium">{t("needsPc.short")}</p>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                {posSystems.map((pos, index) => (
                  <div
                    key={pos.id}
                    className="flex flex-col md:flex-row md:items-center justify-between p-4 border border-border rounded-lg hover:shadow-md transition-all animate-slide-up"
                    style={{ animationDelay: `${index * 100}ms` }}
                  >
                    <div className="flex-1">
                      <div className="flex items-center gap-3 mb-2">
                        <h3 className="text-lg font-semibold">{pos.name}</h3>
                        <Badge variant={posStatusMeta(pos.status).variant}>
                          {posStatusMeta(pos.status).label}
                        </Badge>
                      </div>
                      <div className="flex flex-wrap gap-4 text-sm text-muted-foreground">
                        <span className="flex items-center gap-1">
                          <Package className="w-4 h-4" />
                          {pos.type}
                        </span>
                        <span className="flex items-center gap-1">
                          <Package className="w-4 h-4" />
                          {pos.modules} {t("dashboard.modules")}
                        </span>
                        <span className="flex items-center gap-1">
                          <Calendar className="w-4 h-4" />
                          {new Date(pos.createdAt).toLocaleDateString()}
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2 mt-4 md:mt-0">
                      <Button variant="outline" size="sm" className="gap-2" onClick={() => openDetails(pos.raw)}>
                        <Eye className="w-4 h-4" />
                        {t("dashboard.view")}
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="gap-2"
                        disabled={pos.status !== "ready"}
                        onClick={() => downloadPOS(pos.licenseId)}
                      >
                        <Download className="w-4 h-4" />
                        {t("dashboard.download")}
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="gap-2"
                        disabled={actionLoadingId === pos.licenseId || pos.status === "building"}
                        onClick={() => regeneratePOS(pos.licenseId)}
                      >
                        <RefreshCw
                          className={`w-4 h-4 ${actionLoadingId === pos.licenseId ? "animate-spin" : ""}`}
                        />
                        Régénérer
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

      <Dialog open={detailsOpen} onOpenChange={setDetailsOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Détails de la caisse</DialogTitle>
            <DialogDescription>La clé, les modules et les informations de cette caisse.</DialogDescription>
          </DialogHeader>
          {selectedLicense && (
            <div className="space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="text-muted-foreground">Commerce</div>
                  <div className="font-medium">{selectedLicense.configuration?.businessName || selectedLicense.client?.name || "-"}</div>
                </div>
                <div>
                  <div className="text-muted-foreground">Secteur</div>
                  <div className="font-medium capitalize">{selectedLicense.sector}</div>
                </div>
                <div>
                  <div className="text-muted-foreground">État</div>
                  <div className="font-medium">{posStatusMeta(getStatusLabel(selectedLicense)).label}</div>
                </div>
                <div>
                  <div className="text-muted-foreground">Créée le</div>
                  <div className="font-medium">{new Date(selectedLicense.createdAt).toLocaleString()}</div>
                </div>
              </div>

              {selectedLicense.licenseKey && (
                <div>
                  <div className="text-muted-foreground">Clé d’activation</div>
                  <div className="font-mono font-medium break-all">{selectedLicense.licenseKey}</div>
                </div>
              )}

              <div>
                <div className="text-muted-foreground mb-2">Modules ({selectedLicense.modules?.length || 0})</div>
                <div className="grid grid-cols-2 gap-2 max-h-56 overflow-auto">
                  {(selectedLicense.modules || []).map((m) => (
                    <div key={m.id} className="p-2 border border-border rounded">
                      <div className="font-medium">{m.module?.displayName || "Module"}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="border border-border rounded p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <FileUp className="w-4 h-4" />
                  <div className="font-medium">Tableau de bord d’analyse</div>
                </div>

                <p className="text-sm text-muted-foreground">
                  Demandez et suivez vos tableaux de bord dans votre espace BI.
                </p>

                <div className="flex justify-end">
                  <Button asChild size="sm">
                    <Link to="/dashboard/bi">Ouvrir mon espace BI</Link>
                  </Button>
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default Dashboard;
