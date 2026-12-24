import { useState, useEffect, useCallback, useMemo } from "react";
import { Button } from "../components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "../components/ui/card";
import { Badge } from "../components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "../components/ui/dialog";
import {
  FileText,
  Download,
  Eye,
  MoreHorizontal,
  Calendar,
  User,
  Package,
  Settings,
  Ban,
  PlayCircle,
  RefreshCw,
  Repeat,
  ShieldAlert,
  KeyRound,
  History,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../components/ui/dropdown-menu";
import { useSearchParams } from "react-router-dom";
import { cn } from "../lib/utils";
import { categoryName, plural, sectorName } from "../lib/labels";
import { askConfirm, askText } from "../components/shared/ask";
import { EmptyList, matches, Pager, SearchBox, usePaged } from "../components/shared/ListTools";
import PageHeader from "../components/shared/PageHeader";
import { licensesApi } from "../lib/api";
import toast from "react-hot-toast";

const STATUS_META = {
  CREATED: { label: "Créée", variant: "neutral" },
  ISSUED: { label: "Émise", variant: "secondary" },
  ACTIVATED: { label: "Activée", variant: "success" },
  ACTIVE: { label: "Active", variant: "success" },
  SUSPENDED: { label: "Suspendue", variant: "warning" },
  REVOKED: { label: "Révoquée", variant: "danger" },
  EXPIRED: { label: "Expirée", variant: "danger" },
  REPLACED: { label: "Remplacée", variant: "neutral" },
  RESET: { label: "Réinitialisée", variant: "neutral" },
};

const BINDING_LABELS = {
  MACHINE: "Un PC",
  USB: "Une clé USB",
  HYBRID: "PC et clé USB",
};

const HISTORY = {
  ACTIVATE: "Activation",
  ACTIVATED: "Activation",
  DEACTIVATE: "Désactivation",
  TRANSFER: "Transfert",
  RESET: "Appareil libéré",
  RESET_BINDING: "Appareil libéré",
  SUSPEND: "Suspension",
  RESUME: "Reprise",
  REVOKE: "Révocation",
  RENEW: "Renouvellement",
  EXTEND: "Prolongation",
};

const SELECT = "h-9 min-w-0 flex-1 rounded-md border border-input bg-card px-3 text-sm max-lg:h-11 sm:flex-none";

const STATUS_TO_LABEL = {
  CREATED: "Créée",
  ISSUED: "Émise",
  ACTIVATED: "Activée",
  ACTIVE: "Active",
  SUSPENDED: "Suspendue",
  REVOKED: "Révoquée",
  EXPIRED: "Expirée",
  REPLACED: "Remplacée",
  RESET: "Réinitialisée",
};

export default function Licenses() {
  const [licenses, setLicenses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedLicense, setSelectedLicense] = useState(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [history, setHistory] = useState(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [busyLicenseId, setBusyLicenseId] = useState(null);

  const loadLicenses = useCallback(async () => {
    try {
      setLoading(true);
      const response = await licensesApi.getAll();
      setLicenses(response.data);
    } catch (error) {
      console.error("Error loading licenses:", error);
      toast.error("Erreur lors du chargement des licences");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLicenses();
  }, [loadLicenses]);

  const loadHistory = useCallback(async (licenseId) => {
    try {
      setHistoryLoading(true);
      const response = await licensesApi.getHistory(licenseId);
      setHistory(response.data);
    } catch (error) {
      console.error("Error loading license history:", error);
      setHistory(null);
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  const handleViewDetails = (license) => {
    setSelectedLicense(license);
    setDetailsOpen(true);
    loadHistory(license.id);
  };

  const handleGenerateLicenseFile = async (license) => {
    try {
      const response = await licensesApi.generateFile(license.id);

      const blob = new Blob([response.data.content], { type: "text/plain" });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `license-${license.licenseKey}.key`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);

      toast.success("Fichier de licence téléchargé");
    } catch (error) {
      console.error("Error generating license file:", error);
      toast.error("Erreur lors de la génération du fichier");
    }
  };

  const handleLifecycle = async (license, action, payload = {}) => {
    try {
      setBusyLicenseId(license.id);
      const actionMeta = {
        suspend: () => licensesApi.suspend(license.id, payload),
        resume: () => licensesApi.resume(license.id),
        revoke: () => licensesApi.revoke(license.id, payload),
        renew: () => licensesApi.renew(license.id, payload),
        extend: () => licensesApi.extend(license.id, payload),
        transfer: () => licensesApi.transfer(license.id, payload),
        resetAppareil : () => licensesApi.resetBinding(license.id, payload),
        regenerate: () => licensesApi.regenerate(license.id),
        deactivate: () => licensesApi.deactivate(license.id, payload),
      };
      const op = actionMeta[action];
      if (!op) throw new Error(`Unknown action: ${action}`);
      await op();
      toast.success("Action effectuée avec succès");
      await loadLicenses();
      if (selectedLicense?.id === license.id) {
        setSelectedLicense({
          ...selectedLicense,
          status:
            action === "suspend"
              ? "SUSPENDED"
              : action === "revoke"
                ? "REVOKED"
                : action === "resume"
                  ? "ACTIVE"
                  : selectedLicense.status,
        });
        loadHistory(license.id);
      }
    } catch (error) {
      console.error(`Error executing ${action}:`, error);
      toast.error(error.response?.data?.message || error.message || "Erreur lors de l'action");
    } finally {
      setBusyLicenseId(null);
    }
  };

  const confirmAction = async (license, action, message, payload = {}) => {
    if (await askConfirm(message, { danger: action === "revoke" })) {
      handleLifecycle(license, action, payload);
    }
  };

  const promptAndRun = async (license, action, message, payloadBuilder, options) => {
    const value = await askText(message, options);
    if (!value) return;
    handleLifecycle(license, action, payloadBuilder(value));
  };

  const [params, setParams] = useSearchParams();
  const query = params.get("q") || "";
  const setQuery = (value) => setParams(value ? { q: value } : {}, { replace: true });
  const [status, setStatus] = useState("");
  const [sector, setSector] = useState("");
  const statuses = useMemo(() => [...new Set(licenses.map((l) => l.status).filter(Boolean))], [licenses]);
  const sectors = useMemo(() => [...new Set(licenses.map((l) => sectorName(l.sector)))].sort(), [licenses]);
  const filtered = useMemo(
    () =>
      licenses.filter(
        (l) =>
          (!status || l.status === status) &&
          (!sector || sectorName(l.sector) === sector) &&
          matches(query, [l.client?.name, l.client?.email, l.licenseKey, l.configuration?.businessName]),
      ),
    [licenses, query, status, sector],
  );
  const paged = usePaged(filtered, 25, `${query}|${status}|${sector}`);

  const isDestructive = (status) =>
    ["REVOKED", "REPLACED", "EXPIRED"].includes(status);

  const getLicenseStatusBadge = (license) => {
    const meta = STATUS_META[license.status];
    if (meta) {
      return <Badge variant={meta.variant}>{meta.label}</Badge>;
    }
    if (!license.isActive) {
      return <Badge variant="neutral">Inactive</Badge>;
    }
    if (license.licenseType === "LIFETIME") {
      return <Badge variant="success">À vie</Badge>;
    }
    const expirationDate = new Date(license.expirationDate);
    const now = new Date();
    const daysUntilExpiration = Math.ceil(
      (expirationDate - now) / (1000 * 60 * 60 * 24),
    );
    if (daysUntilExpiration < 0) {
      return <Badge variant="danger">Expirée</Badge>;
    } else if (daysUntilExpiration <= 30) {
      return (
        <Badge variant="warning">Expire dans {daysUntilExpiration} jours</Badge>
      );
    } else {
      return <Badge variant="success">Active</Badge>;
    }
  };

  if (loading) {
    return (
      <div className="space-y-5">
        <PageHeader
          title="Licences"
          description="Chaque caisse a sa licence. Cherchez un client ou une clé, puis ouvrez la ligne pour le détail."
        />
        <Card className="divide-y py-0">
          {[...Array(8)].map((_, i) => (
            <div key={i} className="flex animate-pulse items-center gap-4 px-5 py-4">
              <div className="h-4 w-1/3 rounded bg-muted" />
              <div className="h-4 w-1/5 rounded bg-muted" />
            </div>
          ))}
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Licences"
        description="Chaque caisse a sa licence. Cherchez un client ou une clé, puis ouvrez la ligne pour le détail."
      />

      <Card className="gap-0 overflow-hidden py-0">
        <div className="flex flex-wrap items-center gap-2 border-b p-4">
          <SearchBox value={query} onChange={setQuery} placeholder="Client, e-mail ou clé de licence" />
          <select aria-label="Statut" className={SELECT} value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Tous les statuts</option>
            {statuses.map((id) => <option key={id} value={id}>{STATUS_META[id]?.label || id}</option>)}
          </select>
          <select aria-label="Activité" className={SELECT} value={sector} onChange={(e) => setSector(e.target.value)}>
            <option value="">Toutes les activités</option>
            {sectors.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </div>

        {licenses.length === 0 ? (
          <EmptyList icon={FileText} title="Aucune licence" text="Une licence apparaît ici dès qu'une caisse est créée." />
        ) : filtered.length === 0 ? (
          <EmptyList icon={FileText} title="Aucune licence ne correspond" text="Changez la recherche ou les filtres." />
        ) : (
          <ul className="divide-y">
            {paged.rows.map((license) => (
              <li key={license.id} className={cn("flex items-center gap-3 px-4 py-3 hover:bg-muted/40 sm:px-5", isDestructive(license.status) && "opacity-70")}>
                <button type="button" onClick={() => handleViewDetails(license)} className="grid min-w-0 flex-1 gap-x-4 gap-y-1 text-left md:grid-cols-[minmax(0,2fr)_minmax(0,1.3fr)_minmax(0,1.2fr)_7rem] md:items-center">
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{license.client?.name || "—"}</span>
                    <span className="block truncate font-mono text-xs text-muted-foreground">{license.licenseKey}</span>
                  </span>
                  <span className="min-w-0 text-sm">
                    <span className="block truncate">{sectorName(license.sector)}</span>
                    <span className="block text-xs text-muted-foreground">{plural(license.modules?.length, "module")}</span>
                  </span>
                  <span className="min-w-0 text-sm">
                    <span className="block truncate">{BINDING_LABELS[license.bindingType] || "Un PC"}</span>
                    <span className="block text-xs text-muted-foreground">{license.activationCount ? plural(license.activationCount, "activation") : "Pas encore activée"}</span>
                  </span>
                  <span className="flex items-center gap-2 md:block">
                    {getLicenseStatusBadge(license)}
                    <span className="text-xs text-muted-foreground md:mt-1 md:block">{new Date(license.createdAt).toLocaleDateString("fr-FR")}</span>
                  </span>
                </button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon" aria-label={`Actions pour la licence de ${license.client?.name}`} disabled={busyLicenseId === license.id}>
                      <MoreHorizontal className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-56">
                    <DropdownMenuLabel>Actions</DropdownMenuLabel>
                    <DropdownMenuItem
                      onClick={() => handleViewDetails(license)}
                    >
                      <Eye className="mr-2 h-4 w-4" />
                      Voir les détails
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => handleGenerateLicenseFile(license)}
                    >
                      <Download className="mr-2 h-4 w-4" />
                      Télécharger le fichier de licence
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onClick={() => handleLifecycle(license, "regenerate")}
                    >
                      <RefreshCw className="mr-2 h-4 w-4" />
                      Signer à nouveau le fichier
                    </DropdownMenuItem>
                    {license.status === "SUSPENDED" ? (
                      <DropdownMenuItem
                        onClick={() => handleLifecycle(license, "resume")}
                      >
                        <PlayCircle className="mr-2 h-4 w-4" />
                        Reprendre
                      </DropdownMenuItem>
                    ) : (
                      <DropdownMenuItem
                        onClick={() => handleLifecycle(license, "suspend", { reason: "Suspendu depuis l'admin" })}
                      >
                        <Ban className="mr-2 h-4 w-4" />
                        Suspendre
                      </DropdownMenuItem>
                    )}
                    {license.status === "SUBSCRIPTION" ||
                    license.licenseType === "SUBSCRIPTION" ? (
                      <>
                        <DropdownMenuItem
                          onClick={() =>
                            promptAndRun(
                              license,
                              "renew",
                              "Nouvelle date d'expiration",
                              (v) => ({ expirationDate: v }),
                              { type: "date" },
                            )
                          }
                        >
                          <Repeat className="mr-2 h-4 w-4" />
                          Renouveler
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() =>
                            promptAndRun(
                              license,
                              "extend",
                              "Nombre de jours à ajouter",
                              (v) => ({ days: parseInt(v, 10) }),
                              { type: "number", min: 1 },
                            )
                          }
                        >
                          <Calendar className="mr-2 h-4 w-4" />
                          Prolonger (jours)
                        </DropdownMenuItem>
                      </>
                    ) : null}
                    <DropdownMenuItem
                      onClick={() =>
                        promptAndRun(
                          license,
                          "transfer",
                          "Empreinte du nouveau PC",
                          (v) => ({ machineFingerprint: v || undefined }),
                        )
                      }
                    >
                      <Repeat className="mr-2 h-4 w-4" />
                      Transférer vers un autre PC
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() =>
                        confirmAction(
                          license,
                          "resetBinding",
                          "Libérer l'appareil de cette licence ? Elle pourra être activée sur un autre PC.",
                        )
                      }
                    >
                      <KeyRound className="mr-2 h-4 w-4" />
                      Libérer l'appareil
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      className="text-destructive focus:text-destructive"
                      onClick={() =>
                        confirmAction(
                          license,
                          "revoke",
                          "Révoquer définitivement cette licence ?",
                          { reason: "Révoquée depuis l'admin" },
                        )
                      }
                    >
                      <ShieldAlert className="mr-2 h-4 w-4" />
                      Révoquer
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </li>
            ))}
          </ul>
        )}
        {filtered.length > 0 && <div className="border-t px-5 py-3"><Pager {...paged} onPage={paged.setPage} label="licences" /></div>}
      </Card>

      {/* Dialog des détails de licence */}
      <Dialog open={detailsOpen} onOpenChange={setDetailsOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Détails de la licence</DialogTitle>
            <DialogDescription>
              Informations complètes sur la licence sélectionnée
            </DialogDescription>
          </DialogHeader>

          {selectedLicense && (
            <div className="space-y-4">
              {/* Informations générales */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <h3 className="font-medium mb-2 flex items-center">
                    <User className="mr-2 h-4 w-4" />
                    Client
                  </h3>
                  <div className="space-y-1 text-sm">
                    <p className="font-medium">{selectedLicense.client.name}</p>
                    <p className="text-muted-foreground">
                      {selectedLicense.client.email}
                    </p>
                    {selectedLicense.client.phone && (
                      <p className="text-muted-foreground">
                        {selectedLicense.client.phone}
                      </p>
                    )}
                  </div>
                </div>

                <div>
                  <h3 className="font-medium mb-2 flex items-center">
                    <FileText className="mr-2 h-4 w-4" />
                    Licence
                  </h3>
                  <div className="space-y-1 text-sm">
                    <p>
                      <span className="font-medium">Clé:</span>{" "}
                      {selectedLicense.licenseKey}
                    </p>
                    <p>
                      <span className="font-medium">Statut:</span>{" "}
                      {STATUS_TO_LABEL[selectedLicense.status] || selectedLicense.status}
                    </p>
                    <p>
                      <span className="font-medium">Type:</span>{" "}
                      {selectedLicense.licenseType === "LIFETIME"
                        ? "À vie"
                        : "Abonnement"}
                    </p>
                    <p>
                      <span className="font-medium">Secteur:</span>{" "}
                      {sectorName(selectedLicense.sector)}
                    </p>
                    <p>
                      <span className="font-medium">Appareil :</span>{" "}
                      {BINDING_LABELS[selectedLicense.bindingType] ||
                        selectedLicense.bindingType}
                    </p>
                    {selectedLicense.expirationDate && (
                      <p>
                        <span className="font-medium">Expiration:</span>{" "}
                        {new Date(selectedLicense.expirationDate).toLocaleDateString("fr-FR")}
                      </p>
                    )}
                    <p>
                      <span className="font-medium">Activations:</span>{" "}
                      {selectedLicense.activationCount || 0}
                    </p>
                    <p>
                      <span className="font-medium">Transferts:</span>{" "}
                      {selectedLicense.transferCount || 0} /{" "}
                      {selectedLicense.maxTransfers || 3}
                    </p>
                    {selectedLicense.machineFingerprint && (
                      <p className="break-all">
                        <span className="font-medium">Machine:</span>{" "}
                        <span className="font-mono text-xs">
                          {selectedLicense.machineFingerprint}
                        </span>
                      </p>
                    )}
                    {selectedLicense.usbDeviceId && (
                      <p className="break-all">
                        <span className="font-medium">USB:</span>{" "}
                        <span className="font-mono text-xs">
                          {selectedLicense.usbDeviceId}
                        </span>
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* Configuration */}
              {selectedLicense.configuration && (
                <div>
                  <h3 className="font-medium mb-2 flex items-center">
                    <Settings className="mr-2 h-4 w-4" />
                    Configuration
                  </h3>
                  <div className="grid grid-cols-2 gap-4 text-sm">
                    <div>
                      <p>
                        <span className="font-medium">Nom commercial:</span>{" "}
                        {selectedLicense.configuration.businessName}
                      </p>
                      <p>
                        <span className="font-medium">Devise:</span>{" "}
                        {selectedLicense.configuration.currency}
                      </p>
                      <p>
                        <span className="font-medium">TVA:</span>{" "}
                        {selectedLicense.configuration.taxRate}%
                      </p>
                    </div>
                    <div>
                      <p>
                        <span className="font-medium">Langue:</span>{" "}
                        {selectedLicense.configuration.language}
                      </p>
                      <p>
                        <span className="font-medium">Fuseau:</span>{" "}
                        {selectedLicense.configuration.timezone}
                      </p>
                    </div>
                  </div>

                  <div className="mt-3">
                    <p className="font-medium mb-2">Couleurs:</p>
                    <div className="flex space-x-2">
                      <div className="flex items-center space-x-1">
                        <div
                          className="w-4 h-4 rounded border"
                          style={{
                            backgroundColor:
                              selectedLicense.configuration.primaryColor,
                          }}
                        ></div>
                        <span className="text-xs">Principale</span>
                      </div>
                      <div className="flex items-center space-x-1">
                        <div
                          className="w-4 h-4 rounded border"
                          style={{
                            backgroundColor:
                              selectedLicense.configuration.accentColor,
                          }}
                        ></div>
                        <span className="text-xs">Accent</span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Modules */}
              <div>
                <h3 className="font-medium mb-2 flex items-center">
                  <Package className="mr-2 h-4 w-4" />
                  Modules activés ({selectedLicense.modules?.length || 0})
                </h3>
                <div className="grid gap-2 sm:grid-cols-2">
                  {selectedLicense.modules?.map((licenseModule) => (
                    <div
                      key={licenseModule.id}
                      className="flex items-center space-x-2 p-2 border rounded"
                    >
                      <div className="flex-1">
                        <p className="text-sm font-medium">
                          {licenseModule.module.displayName}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {categoryName(licenseModule.module.category)}
                        </p>
                      </div>
                      {licenseModule.module.isCore && (
                        <Badge variant="neutral" className="text-xs">
                          Obligatoire
                        </Badge>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Historique */}
              <div>
                <h3 className="font-medium mb-2 flex items-center">
                  <History className="mr-2 h-4 w-4" />
                  Historique
                </h3>
                {historyLoading ? (
                  <p className="text-sm text-muted-foreground">
                    Chargement de l'historique...
                  </p>
                ) : history ? (
                  <div className="space-y-3 max-h-72 overflow-y-auto">
                    <div>
                      <p className="text-sm font-medium mb-1">
                        Activations ({history.activationHistories?.length || 0})
                      </p>
                      <div className="space-y-1">
                        {history.activationHistories?.length ? (
                          history.activationHistories.map((entry) => (
                            <div
                              key={entry.id}
                              className="flex items-center justify-between text-xs border rounded px-2 py-1"
                            >
                              <span className="font-medium">
                                {HISTORY[entry.action] || entry.action}
                              </span>
                              <span className="text-muted-foreground">
                                {new Date(entry.performedAt).toLocaleString("fr-FR")}
                                {entry.performedBy ? ` · ${entry.performedBy}` : ""}
                              </span>
                            </div>
                          ))
                        ) : (
                          <p className="text-xs text-muted-foreground">
                            Aucune activation
                          </p>
                        )}
                      </div>
                    </div>

                    <div>
                      <p className="text-sm font-medium mb-1">
                        Validations ({history.validationLogs?.length || 0})
                      </p>
                      <div className="space-y-1">
                        {history.validationLogs?.length ? (
                          history.validationLogs.map((entry) => (
                            <div
                              key={entry.id}
                              className="flex items-center justify-between text-xs border rounded px-2 py-1"
                            >
                              <span>
                                <Badge
                                  variant={entry.isValid ? "success" : "danger"}
                                  className="mr-2"
                                >
                                  {entry.isValid ? "Acceptée" : "Refusée"}
                                </Badge>
                                {entry.reason || "Validé"}
                              </span>
                              <span className="text-muted-foreground">
                                {new Date(entry.validatedAt).toLocaleString("fr-FR")}
                              </span>
                            </div>
                          ))
                        ) : (
                          <p className="text-xs text-muted-foreground">
                            Aucune validation
                          </p>
                        )}
                      </div>
                    </div>

                    <div>
                      <p className="text-sm font-medium mb-1">
                        Transferts ({history.transferHistories?.length || 0})
                      </p>
                      <div className="space-y-1">
                        {history.transferHistories?.length ? (
                          history.transferHistories.map((entry) => (
                            <div
                              key={entry.id}
                              className="flex items-center justify-between text-xs border rounded px-2 py-1"
                            >
                              <span className="font-medium">
                                {entry.action || "Transfert"}
                              </span>
                              <span className="text-muted-foreground">
                                {new Date(entry.authorizedAt).toLocaleString("fr-FR")}
                              </span>
                            </div>
                          ))
                        ) : (
                          <p className="text-xs text-muted-foreground">
                            Aucun transfert
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    Historique indisponible
                  </p>
                )}
              </div>

              <div className="flex justify-end space-x-2">
                <Button variant="outline" onClick={() => setDetailsOpen(false)}>
                  Fermer
                </Button>
                <Button
                  onClick={() => handleGenerateLicenseFile(selectedLicense)}
                >
                  <Download className="mr-2 h-4 w-4" />
                  Télécharger le fichier de licence
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
