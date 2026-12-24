import { useCallback, useEffect, useState } from "react";
import { Card, CardContent } from "../components/ui/card";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { Badge } from "../components/ui/badge";
import PageHeader from "../components/shared/PageHeader";
import { ScrollText, RefreshCw } from "lucide-react";
import { adminApi } from "../lib/api";
import { auditAction, ROLE_NAMES } from "../lib/labels";
import { Pager } from "../components/shared/ListTools";

const RESULT_VARIANT = { SUCCESS: "success", FAILURE: "danger", DENIED: "warning" };
const RESULT_LABEL = { SUCCESS: "Réussi", FAILURE: "Échec", DENIED: "Refusé" };

const fmt = (iso) => new Date(iso).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });

/**
 * The append-only admin audit log (GET /api/admin/audit-log, permission audit.view):
 * who did what, on which target, when, with which result. Filters: actor, action, result.
 */
const AuditLog = () => {
  const [rows, setRows] = useState([]);
  const [actions, setActions] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [filters, setFilters] = useState({ actor: "", action: "", result: "" });
  const pageSize = 50;

  const load = useCallback(async (p, f) => {
    setLoading(true);
    setError(null);
    try {
      const params = { page: p, pageSize };
      if (f.actor) params.actor = f.actor;
      if (f.action) params.action = f.action;
      if (f.result) params.result = f.result;
      const res = await adminApi.auditLog(params);
      setRows(res.data.rows || []);
      setTotal(res.data.total || 0);
      setActions(res.data.actions || []);
    } catch (err) {
      setError(err.response?.data?.error || "Impossible de charger le journal d'audit");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(1, { actor: "", action: "", result: "" });
  }, [load]);

  const apply = (e) => {
    e.preventDefault();
    setPage(1);
    load(1, filters);
  };
  const go = (p) => {
    setPage(p);
    load(p, filters);
  };
  const pages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Journal d'activité"
        description="Qui a fait quoi, et quand. Personne ne peut modifier ce journal."
        actions={
          <Button size="sm" variant="outline" onClick={() => load(page, filters)} aria-label="Actualiser">
            <RefreshCw className="mr-2 h-4 w-4" /> Actualiser
          </Button>
        }
      />

      <Card>
        <CardContent className="pt-6">
          <form onSubmit={apply} className="grid gap-4 md:grid-cols-4 md:items-end">
            <div className="space-y-1">
              <Label htmlFor="audit-actor">Personne</Label>
              <Input id="audit-actor" value={filters.actor} onChange={(e) => setFilters({ ...filters, actor: e.target.value })} placeholder="Nom d'utilisateur" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="audit-action">Action</Label>
              <select
                id="audit-action"
                className="h-9 w-full rounded-md border border-input bg-card max-lg:h-11 px-3 text-sm"
                value={filters.action}
                onChange={(e) => setFilters({ ...filters, action: e.target.value })}
              >
                <option value="">Toutes</option>
                {actions.map((a) => (
                  <option key={a} value={a}>{auditAction(a)}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="audit-result">Résultat</Label>
              <select
                id="audit-result"
                className="h-9 w-full rounded-md border border-input bg-card max-lg:h-11 px-3 text-sm"
                value={filters.result}
                onChange={(e) => setFilters({ ...filters, result: e.target.value })}
              >
                <option value="">Tous</option>
                <option value="SUCCESS">Réussi</option>
                <option value="FAILURE">Échec</option>
                <option value="DENIED">Refusé</option>
              </select>
            </div>
            <Button type="submit">Filtrer</Button>
          </form>
        </CardContent>
      </Card>

      {error && (
        <Card>
          <CardContent className="py-6 text-sm text-destructive">{error}</CardContent>
        </Card>
      )}

      {!error && !loading && rows.length === 0 && (
        <Card>
          <CardContent className="py-12 text-center">
            <ScrollText className="mx-auto mb-4 h-10 w-10 text-muted-foreground" />
            <h3 className="mb-2 text-base font-medium">Aucune entrée</h3>
            <p className="text-sm text-muted-foreground">Aucune action ne correspond à ces filtres.</p>
          </CardContent>
        </Card>
      )}

      {!error && rows.length > 0 && (
        <Card>
          <CardContent className="overflow-x-auto p-0">
            <table className="stack-phone w-full text-sm">
              <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2">Date</th>
                  <th className="px-4 py-2">Personne</th>
                  <th className="px-4 py-2">Action</th>
                  <th className="px-4 py-2">Cible</th>
                  <th className="px-4 py-2">Résultat</th>
                  <th className="px-4 py-2">Détails</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-b align-top last:border-0">
                    <td className="whitespace-nowrap px-4 py-2">{fmt(r.at)}</td>
                    <td className="px-4 py-2">
                      {r.actorUsername ? (
                        <>
                          <div className="font-medium">{r.actorUsername}</div>
                          <div className="text-xs text-muted-foreground">{ROLE_NAMES[r.actorRole] || r.actorRole}</div>
                        </>
                      ) : (
                        <span className="text-muted-foreground">Non connecté</span>
                      )}
                    </td>
                    <td className="px-4 py-2 font-medium" title={r.action}>{auditAction(r.action)}</td>
                    <td className="px-4 py-2 text-xs">
                      <span className="block max-w-40 truncate font-mono text-muted-foreground" title={r.targetId || ""}>{r.targetId || "—"}</span>
                    </td>
                    <td className="px-4 py-2">
                      <Badge variant={RESULT_VARIANT[r.result] || "outline"}>{RESULT_LABEL[r.result] || r.result}</Badge>
                      
                    </td>
                    <td className="max-w-xs px-4 py-2 text-xs text-muted-foreground">
                      {r.details && (
                        <details>
                          <summary className="cursor-pointer text-foreground">Voir</summary>
                          <dl className="mt-1 space-y-0.5">
                            {Object.entries(r.details).map(([key, value]) => (
                              <div key={key} className="break-all"><dt className="inline font-medium">{key} : </dt><dd className="inline">{typeof value === "object" ? JSON.stringify(value) : String(value)}</dd></div>
                            ))}
                          </dl>
                        </details>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      <Pager page={page} pages={pages} total={total} size={pageSize} onPage={go} label="actions" disabled={loading} />
    </div>
  );
};

export default AuditLog;
