import { savedConfiguration } from "@/lib/savedConfiguration";
import { useEffect, useState, useCallback, useRef } from "react";
import { useTranslation } from "react-i18next";
import {
  Plus,
  Download,
  Eye,
  Settings2,
  Copy,
} from "lucide-react";
import { Button } from "@/components/portal/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useOnPc } from "@/hooks/useOnPc";
import { posStatusMeta } from "@/lib/posStatus";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import PageHeader from "@/components/portal/PageHeader";
import { sectorLabel } from "@/lib/sectorLabel";
import { getAuthUser, getAuthClient, authFetch, signedDownloadUrl } from "@/lib/auth";
import posService from "@/services/posService";
import licenseService from "@/services/licenseService";
import POSGenerationProgress from "@/components/pos/generation/POSGenerationProgress";
import { toast } from "sonner";

const API_BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:3001/api";

type PortalUser = { id?: string; email?: string };

type LicenseModule = {
  id: string;
  module?: { id?: string; displayName?: string; category?: string; isCore?: boolean };
};

type License = {
  id: string;
  clientId: string;
  licenseKey: string;
  sector: string;
  licenseType?: string;
  bindingType?: string;
  buildStatus?: string | null;
  buildProjectPath?: string | null;
  buildProjectName?: string | null;
  createdAt: string;
  updatedAt?: string;
  isActive: boolean;
  modules?: LicenseModule[];
  client?: { name?: string; email?: string };
  configuration?: {
    businessName?: string;
    currency?: string;
    language?: string;
    posConfigVersion?: number | null;
    rawConfig?: {
      sector?: string;
      licenseType?: string;
      bindingType?: string;
      expirationDate?: string | null;
      modules?: string[];
      configuration?: Record<string, unknown>;
      posConfigVersion?: number;
    } | null;
  } | null;
};

type PosSystem = {
  id: string;
  licenseId: string;
  name: string;
  type: string;
  modules: number;
  createdAt: string;
  status: string;
  buildProjectPath: string | null;
  version: number;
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
  if (license.buildStatus === "cleaned") return "cleaned";
  return license.isActive ? "active" : "inactive";
};

const PosProjects = () => {
  const { t } = useTranslation();
  const onPc = useOnPc();
  const [projects, setProjects] = useState<PosSystem[]>([]);
  const [loading, setLoading] = useState(false);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [selectedLicense, setSelectedLicense] = useState<License | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [downloadFlow, setDownloadFlow] = useState<{ licenseId: string; projectName: string } | null>(null);
  const [dlProgress, setDlProgress] = useState(0);
  const [dlStepId, setDlStepId] = useState<string>("preparing");
  const [dlAction, setDlAction] = useState("");
  const [dlError, setDlError] = useState<string | null>(null);
  const downloadLinkRef = useRef<HTMLAnchorElement>(null);

  const loadProjects = useCallback(async () => {
    const user = getPortalUser();
    if (!user?.id) {
      setProjects([]);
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
        throw new Error("Failed to load POS projects");
      }

      // The backend wraps every response via ApiResponse.success() as
      // { status, message, data }, so the array lives under `body.data` — it is
      // never a bare array. Reading it directly used to always yield [].
      const body = (await response.json()) as { data?: License[] };
      const list = Array.isArray(body?.data) ? body.data : [];

      setProjects(
        list.map((license) => ({
          id: license.id,
          licenseId: license.id,
          name: license.configuration?.businessName || license.client?.name || "POS",
          type: license.sector,
          modules: license.modules?.length || 0,
          createdAt: license.createdAt,
          status: getStatusLabel(license),
          buildProjectPath: license.buildProjectPath || null,
          version: license.configuration?.posConfigVersion ?? 1,
          raw: license,
        }))
      );
    } catch (error) {
      console.error(error);
      toast.error("Impossible de charger vos caisses");
      setProjects([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProjects();
  }, [loadProjects]);

  const triggerDownload = (url: string) => {
    if (downloadLinkRef.current) {
      downloadLinkRef.current.href = url;
      downloadLinkRef.current.click();
    } else {
      window.open(url, "_blank");
    }
  };

  // A signed 5-minute link to the licence's installer (a navigation cannot carry the token).
  const downloadUrlFor = async (licenseId: string): Promise<string | null> => {
    try {
      return await signedDownloadUrl(`/pos/download-url?licenseId=${encodeURIComponent(licenseId)}`);
    } catch {
      return null;
    }
  };

  // Verify an installer really exists behind the download endpoint. The build
  // can report "completed" even when no .exe was produced, so a plain
  // window.open would surface raw backend JSON errors to the user. A timeout
  // avoids hanging while the backend is busy with another build.
  const checkInstaller = async (url: string) => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    try {
      const res = await authFetch(url, { method: "HEAD", signal: controller.signal });
      return res.ok;
    } catch {
      return false;
    } finally {
      clearTimeout(timeout);
    }
  };

  const DL_STEPS = [
    { id: "preparing", label: "Préparation", description: "Rechargement de la configuration enregistrée" },
    { id: "generating", label: "Assemblage de votre caisse", description: "Vos modules et votre design sont ajoutés" },
    { id: "building", label: "Création de l'installateur", description: "Votre logiciel est assemblé" },
    { id: "packaging", label: "Finition", description: "L'installateur Windows est vérifié" },
    { id: "downloading", label: "Téléchargement", description: "L'installateur arrive sur votre PC" },
  ];

  const DL_STAGE_TIMING = [
    { after: 0, step: 0, pct: 10 },
    { after: 5000, step: 1, pct: 25 },
    { after: 120000, step: 2, pct: 70 },
    { after: 330000, step: 3, pct: 90 },
  ];

  const runDownload = async (project: PosSystem) => {
    // Fast path: the project claims a ready build. Verify an installer really
    // exists first; a build can be marked "completed" without an .exe (the
    // backend would otherwise return a raw JSON error on download).
    if (project.status === "ready") {
      const fastUrl = await downloadUrlFor(project.licenseId);
      if (fastUrl && (await checkInstaller(fastUrl))) {
        triggerDownload(fastUrl);
        return;
      }
    }

    setDownloadFlow({ licenseId: project.licenseId, projectName: project.name });
    setDlProgress(0);
    setDlStepId(DL_STEPS[0].id);
    setDlAction(DL_STEPS[0].label);
    setDlError(null);

    const startedAt = Date.now();
    const timer = setInterval(() => {
      const elapsed = Date.now() - startedAt;
      const stage = [...DL_STAGE_TIMING].reverse().find((s) => elapsed >= s.after);
      if (stage) {
        setDlStepId(DL_STEPS[stage.step].id);
        setDlProgress(stage.pct);
        setDlAction(DL_STEPS[stage.step].label);
      }
    }, 800);

    try {
      const result = await posService.generateAgain(project.licenseId);
      clearInterval(timer);
      const path = result?.path;
      if (!path) {
        setDlError("L'installateur n'a pas pu être créé");
        setTimeout(() => setDownloadFlow(null), 3000);
        return;
      }

      // Confirm the freshly built installer is actually available before
      // triggering the download. If the build did not produce an .exe, surface
      // a clear error instead of a raw backend JSON response.
      const url = await downloadUrlFor(project.licenseId);
      const available = !!url && (await checkInstaller(url));
      if (!available) {
        setDlError(
          "L'installateur n'a pas pu être créé. Réessayez dans quelques minutes, ou contactez-nous."
        );
        toast.error("L'installateur n'a pas pu être créé");
        setTimeout(() => setDownloadFlow(null), 4000);
        return;
      }

      setDlStepId(DL_STEPS[4].id);
      setDlProgress(100);
      setDlAction(DL_STEPS[4].label);
      setTimeout(() => {
        triggerDownload(url as string);
        toast.success("Téléchargement démarré");
        setDownloadFlow(null);
        loadProjects();
      }, 700);
    } catch (error: any) {
      clearInterval(timer);
      setDlError(error?.message || "L'installateur n'a pas pu être créé");
      setTimeout(() => setDownloadFlow(null), 4000);
    }
  };

  const duplicatePOS = async (project: PosSystem) => {
    setActionLoadingId(project.licenseId);
    try {
      const raw: License = await licenseService.getLicenseById(project.licenseId); // the list leaves the design out
      const snapshot = raw.configuration?.rawConfig || {};
      const licenseData = {
        clientId: raw.clientId,
        sector: snapshot.sector || raw.sector,
        licenseType: snapshot.licenseType || raw.licenseType || "LIFETIME",
        bindingType: snapshot.bindingType || raw.bindingType || "MACHINE",
        expirationDate:
          (snapshot.licenseType === "SUBSCRIPTION" && snapshot.expirationDate) || undefined,
        modules: snapshot.modules || raw.modules?.map((m) => m.module?.id).filter(Boolean) || [],
        configuration: savedConfiguration(raw),
      };
      await licenseService.createLicense(licenseData);
      toast.success("Caisse dupliquée");
      await loadProjects();
    } catch (error: any) {
      toast.error(error?.message || "La copie n'a pas pu être faite");
    } finally {
      setActionLoadingId(null);
    }
  };

  const openDetails = (license: License) => {
    setSelectedLicense(license);
    setDetailsOpen(true);
  };

  const modifyProject = (licenseId: string) => {
    window.location.href = `/pos-generator?licenseId=${encodeURIComponent(licenseId)}`;
  };

  const createNewProject = () => {
    window.location.href = "/pos-generator";
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Mes caisses" text="Chaque caisse que vous avez créée. Téléchargez-la, modifiez-la ou faites-en une copie.">
        {onPc && <Button onClick={createNewProject}><Plus />Créer une caisse</Button>}
      </PageHeader>

      {loading && projects.length === 0 ? (
        <div className="space-y-3">{[0, 1].map((i) => <Skeleton key={i} className="h-24 w-full rounded-xl" />)}</div>
      ) : projects.length === 0 ? (
        <div className="rounded-xl border bg-card px-6 py-14 text-center">
          <h2 className="text-lg">Aucune caisse pour l'instant</h2>
          <p className="mx-auto mt-2 max-w-md text-muted-foreground">Créez votre première caisse : vous la retrouverez ici pour la télécharger ou la modifier.</p>
          {onPc ? (
            <Button className="mt-6" onClick={createNewProject}><Plus />Créer ma première caisse</Button>
          ) : (
            <p className="mt-6 font-medium">{t("needsPc.short")}</p>
          )}
        </div>
      ) : (
        <ul className="space-y-3">
          {projects.map((project) => {
            const status = posStatusMeta(project.status);
            const busy = actionLoadingId === project.licenseId;
            return (
              <li key={project.id} className="flex flex-col gap-4 rounded-xl border bg-card p-5 lg:flex-row lg:items-center lg:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="truncate text-lg">{project.name}</h2>
                    <Badge variant={status.variant}>{status.label}</Badge>
                    {project.version > 1 && <Badge variant="neutral">Version {project.version}</Badge>}
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {[sectorLabel(project.type), t("dashboard.modules", { count: project.modules }), t("dashboard.created", { date: new Date(project.createdAt).toLocaleDateString("fr-FR") })].join(" · ")}
                  </p>
                </div>
                <div className="grid shrink-0 grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                  <Button className="col-span-2" disabled={busy} onClick={() => runDownload(project)}><Download />Télécharger</Button>
                  {onPc && <Button variant="outline" disabled={busy} onClick={() => modifyProject(project.licenseId)}><Settings2 />Modifier</Button>}
                  <Button variant="outline" onClick={() => openDetails(project.raw)}><Eye />Détails et clé</Button>
                  <Button variant="outline" disabled={busy} onClick={() => duplicatePOS(project)}><Copy />Dupliquer</Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <Dialog open={detailsOpen} onOpenChange={setDetailsOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Détails de la caisse</DialogTitle>
            <DialogDescription>La clé d'activation, les modules et les informations de cette caisse.</DialogDescription>
          </DialogHeader>
          {selectedLicense && (
            <div className="space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="text-muted-foreground">Commerce</div>
                  <div className="font-medium">
                    {selectedLicense.configuration?.businessName ||
                      selectedLicense.client?.name ||
                      "-"}
                  </div>
                </div>
                <div>
                  <div className="text-muted-foreground">Activité</div>
                  <div className="font-medium ">{sectorLabel(selectedLicense.sector)}</div>
                </div>
                <div>
                  <div className="text-muted-foreground">État</div>
                  <div className="font-medium">{posStatusMeta(getStatusLabel(selectedLicense)).label}</div>
                </div>
                <div>
                  <div className="text-muted-foreground">Version</div>
                  <div className="font-medium">
                    {selectedLicense.configuration?.posConfigVersion ?? 1}
                  </div>
                </div>
                <div>
                  <div className="text-muted-foreground">Créée le</div>
                  <div className="font-medium">
                    {new Date(selectedLicense.createdAt).toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short" })}
                  </div>
                </div>
                <div>
                  <div className="text-muted-foreground">Clé d'activation</div>
                  <div className="font-mono font-medium break-all">{selectedLicense.licenseKey}</div>
                </div>
              </div>

              <div>
                <div className="text-muted-foreground mb-1">Modules ({selectedLicense.modules?.length || 0})</div>
                <div className="flex flex-wrap gap-2">
                  {(selectedLicense.modules || []).map((m) => (
                    <span
                      key={m.id}
                      className="px-2 py-1 text-xs rounded-full bg-muted text-muted-foreground"
                    >
                      {m.module?.displayName || m.module?.id}
                    </span>
                  ))}
                  {(selectedLicense.modules || []).length === 0 && (
                    <span className="text-muted-foreground">Aucun module enregistré</span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-2"
                  onClick={() => {
                    const p = projects.find((x) => x.licenseId === selectedLicense.id);
                    if (p) runDownload(p);
                  }}
                >
                  <Download className="w-4 h-4" />
                  Télécharger
                </Button>
                {onPc && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-2"
                    onClick={() => {
                      setDetailsOpen(false);
                      modifyProject(selectedLicense.id);
                    }}
                  >
                    <Settings2 className="w-4 h-4" />
                    Modifier la configuration
                  </Button>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <a ref={downloadLinkRef} className="hidden" />

      <POSGenerationProgress
        isVisible={!!downloadFlow}
        steps={DL_STEPS}
        activeStepId={dlStepId}
        progress={dlProgress}
        currentAction={dlAction}
        error={dlError}
      />
    </div>
  );
};

export default PosProjects;
