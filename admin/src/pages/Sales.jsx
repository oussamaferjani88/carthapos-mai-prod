import { useCallback, useEffect, useMemo, useState } from "react";
import { Card, CardContent } from "../components/ui/card";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { Badge } from "../components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "../components/ui/dialog";
import PageHeader from "../components/shared/PageHeader";
import { Plus } from "lucide-react";
import toast from "react-hot-toast";
import { salesApi } from "../lib/api";
import { useAuth } from "../contexts/AuthContext";

const money = (n) => `${Number(n || 0).toLocaleString("fr-FR", { maximumFractionDigits: 3 })} DT`;
const percent = (n) => `${Number(n).toLocaleString("fr-FR")} %`;
const day = (iso) => new Date(iso).toLocaleDateString("fr-FR");
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const readNumber = (text) => Number(String(text).replace(/\s/g, "").replace(",", "."));
const asTyped = (n) => String(n).replace(".", ",");

const ERRORS = {
  BAD_AMOUNT: "Indiquez le montant payé, par exemple 1200.",
  BAD_DATE: "Cette date n'est pas valable.",
  BAD_RATE: "Le taux doit être entre 0 et 100.",
  COMMISSION_PAID: "La commission de cette vente est déjà payée. Remettez-la « à payer » avant d'annuler la vente.",
  NOT_FOUND: "Cette ligne a changé entre-temps. La liste a été actualisée.",
};
const errorText = (err) =>
  ERRORS[err.response?.data?.code]
  || (err.response?.status === 403 ? "Vous n'avez pas le droit de faire cela." : "L'opération n'a pas abouti. Réessayez.");

const STATUS = { APPROVED: ["À payer", "default"], PAID: ["Payée", "secondary"], CANCELLED: ["Annulée", "outline"] };

function Table({ head, rows, empty }) {
  if (!rows.length) return <p className="py-10 text-center text-sm text-muted-foreground">{empty}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="border-b bg-muted/40 text-left text-xs uppercase text-muted-foreground">
          <tr>{head.map((h, i) => <th key={i} className="whitespace-nowrap px-4 py-2 font-medium">{h}</th>)}</tr>
        </thead>
        <tbody>{rows}</tbody>
      </table>
    </div>
  );
}
const Row = ({ muted, children }) => <tr className={`border-b last:border-0 ${muted ? "text-muted-foreground" : ""}`}>{children}</tr>;
const Cell = ({ className = "", children }) => <td className={`px-4 py-2.5 ${className}`}>{children}</td>;

/** What the sale being typed will earn, and whom. */
function CommissionPreview({ client, amount }) {
  if (!client.sponsor) return "Aucun parrain : pas de commission.";
  if (client.bought) return `Envoyé par ${client.sponsor}, mais ce n'est pas son premier achat : pas de commission.`;
  if (client.sponsorRate === null) return `Envoyé par ${client.sponsor}, qui ne peut pas gagner de commission pour le moment.`;
  return (
    <>
      Envoyé par <strong>{client.sponsor}</strong> : commission de {percent(client.sponsorRate)}
      {amount > 0 && <>, soit <strong>{money(Math.round(amount * client.sponsorRate * 10) / 1000)}</strong></>}.
    </>
  );
}

/** « Ventes et parrainage »: who bought, who sent them, what is owed to whom. No money moves here. */
export default function Sales() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission("sales.manage");
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState("sales");
  const [busy, setBusy] = useState(false);
  const [sale, setSale] = useState(null); // the form of a new sale
  const [cancelling, setCancelling] = useState(null);
  const [rateOf, setRateOf] = useState(null); // { userId: null = the general rate, name, value }

  const load = useCallback(async () => {
    try {
      setData((await salesApi.getAll()).data);
      setError(null);
    } catch (err) {
      setError(errorText(err));
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const run = async (work, done) => {
    setBusy(true);
    try {
      const result = await work();
      toast.success(typeof done === "function" ? done(result) : done);
      return true;
    } catch (err) {
      toast.error(errorText(err));
      return false;
    } finally {
      setBusy(false);
      load();
    }
  };

  const client = useMemo(() => data?.clients.find((c) => c.id === sale?.clientId), [data, sale]);
  const amount = sale ? readNumber(sale.amount) : NaN;

  const saveSale = async (e) => {
    e.preventDefault();
    if (!sale.clientId) {
      toast.error("Choisissez le client.");
      return;
    }
    if (!(amount > 0)) {
      toast.error(ERRORS.BAD_AMOUNT);
      return;
    }
    const ok = await run(
      () => salesApi.create({ clientId: sale.clientId, amount, soldAt: sale.soldAt, note: sale.note }),
      (r) => (r.data.commission !== null ? `Vente enregistrée. Commission : ${money(r.data.commission)}` : "Vente enregistrée"),
    );
    if (ok) setSale(null);
  };

  const saveRate = async (e) => {
    e.preventDefault();
    const empty = !String(rateOf.value).trim();
    const rate = empty ? null : readNumber(rateOf.value);
    if (empty ? !rateOf.userId : !(rate >= 0 && rate <= 100)) {
      toast.error(ERRORS.BAD_RATE);
      return;
    }
    const ok = await run(() => (rateOf.userId ? salesApi.setAffiliateRate(rateOf.userId, rate) : salesApi.setRate(rate)), "Taux enregistré");
    if (ok) setRateOf(null);
  };

  const cancelSale = async () => {
    await run(() => salesApi.cancel(cancelling.id), "Vente annulée");
    setCancelling(null);
  };

  const header = (
    <PageHeader
      title="Ventes et parrainage"
      description="Enregistrez une vente quand le client a payé. Son parrain, s'il en a un, gagne une commission sur ce premier achat."
      actions={canManage && data && (
        <Button size="sm" onClick={() => setSale({ clientId: "", amount: "", soldAt: today(), note: "" })}>
          <Plus className="mr-2 h-4 w-4" /> Enregistrer une vente
        </Button>
      )}
    />
  );
  if (!data) {
    return (
      <div className="space-y-6">
        {header}
        <p className="text-sm text-muted-foreground">{error || "Chargement…"}</p>
      </div>
    );
  }

  const total = (rows) => rows.reduce((t, r) => t + r.amount, 0);
  const stats = [
    ["Ventes", money(total(data.sales.filter((s) => !s.cancelled)))],
    ["Commissions à payer", money(total(data.commissions.filter((c) => c.status === "APPROVED")))],
    ["Commissions payées", money(total(data.commissions.filter((c) => c.status === "PAID")))],
  ];
  const tabs = [
    ["sales", "Ventes", data.sales.length],
    ["commissions", "Commissions", data.commissions.length],
    ["affiliates", "Parrains", data.affiliates.length],
  ];

  return (
    <div className="space-y-6">
      {header}
      {error && <p className="text-sm text-destructive">{error}</p>}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map(([label, value]) => (
          <Card key={label}>
            <CardContent className="pt-6">
              <p className="text-[13px] text-muted-foreground">{label}</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
            </CardContent>
          </Card>
        ))}
        <Card>
          <CardContent className="pt-6">
            <p className="text-[13px] text-muted-foreground">Taux de commission</p>
            <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
              <p className="whitespace-nowrap text-2xl font-semibold tabular-nums">{percent(data.rate)}</p>
              {canManage && (
                <Button size="sm" variant="outline" onClick={() => setRateOf({ userId: null, name: null, value: asTyped(data.rate) })}>
                  Modifier
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <div className="flex gap-1 border-b px-3 pt-2" role="tablist">
          {tabs.map(([key, label, count]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={`-mb-px border-b-2 px-3 py-2 text-sm ${tab === key ? "border-primary font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}
            >
              {label} <span className="text-xs text-muted-foreground">{count}</span>
            </button>
          ))}
        </div>
        <CardContent className="p-0">
          {tab === "sales" && (
            <Table
              head={["Date", "Client", "Montant", "Commission", "Note", ""]}
              empty="Aucune vente enregistrée."
              rows={data.sales.map((s) => (
                <Row key={s.id} muted={s.cancelled}>
                  <Cell className="whitespace-nowrap">{day(s.soldAt)}</Cell>
                  <Cell className="font-medium">{s.clientName}</Cell>
                  <Cell className={`whitespace-nowrap tabular-nums ${s.cancelled ? "line-through" : ""}`}>{money(s.amount)}</Cell>
                  <Cell className={`whitespace-nowrap tabular-nums ${s.cancelled ? "line-through" : ""}`}>{s.commission === null ? "—" : money(s.commission)}</Cell>
                  <Cell className="max-w-xs truncate text-muted-foreground">{s.note}</Cell>
                  <Cell className="text-right">
                    {s.cancelled && <Badge variant="outline">Annulée</Badge>}
                    {!s.cancelled && canManage && (
                      <Button size="sm" variant="ghost" disabled={busy} onClick={() => setCancelling(s)}>Annuler</Button>
                    )}
                  </Cell>
                </Row>
              ))}
            />
          )}
          {tab === "commissions" && (
            <Table
              head={["Date", "Parrain", "Nouveau client", "Vente", "Taux", "Commission", "État", ""]}
              empty="Aucune commission pour l'instant."
              rows={data.commissions.map((c) => (
                <Row key={c.id} muted={c.status === "CANCELLED"}>
                  <Cell className="whitespace-nowrap">{day(c.createdAt)}</Cell>
                  <Cell className="font-medium">{c.affiliate}</Cell>
                  <Cell>{c.referred || "Compte supprimé"}</Cell>
                  <Cell className="whitespace-nowrap tabular-nums">{money(c.purchaseAmount)}</Cell>
                  <Cell className="whitespace-nowrap tabular-nums">{percent(c.rate)}</Cell>
                  <Cell className="whitespace-nowrap font-medium tabular-nums">{money(c.amount)}</Cell>
                  <Cell className="whitespace-nowrap">
                    <Badge variant={STATUS[c.status][1]}>{STATUS[c.status][0]}</Badge>
                    {c.paidAt && <span className="ml-2 text-xs text-muted-foreground">le {day(c.paidAt)}</span>}
                  </Cell>
                  <Cell className="text-right">
                    {canManage && c.status === "APPROVED" && (
                      <Button size="sm" variant="outline" disabled={busy} onClick={() => run(() => salesApi.setPaid(c.id, true), "Commission marquée payée")}>
                        Marquer payée
                      </Button>
                    )}
                    {canManage && c.status === "PAID" && (
                      <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => salesApi.setPaid(c.id, false), "Commission remise à payer")}>
                        Remettre à payer
                      </Button>
                    )}
                  </Cell>
                </Row>
              ))}
            />
          )}
          {tab === "affiliates" && (
            <Table
              head={["Parrain", "Code", "Taux", "Inscrits", "Acheteurs", "À payer", "Payé", ""]}
              empty="Un client reçoit son code dès sa première vente enregistrée."
              rows={data.affiliates.map((a) => (
                <Row key={a.userId}>
                  <Cell className="font-medium">
                    {a.name}
                    {a.reseller && <Badge variant="outline" className="ml-2">Revendeur</Badge>}
                  </Cell>
                  <Cell className="font-mono">{a.code}</Cell>
                  <Cell className={`whitespace-nowrap tabular-nums ${a.ownRate === null ? "text-muted-foreground" : "font-medium"}`}>{percent(a.ownRate ?? data.rate)}</Cell>
                  <Cell className="tabular-nums">{a.signups}</Cell>
                  <Cell className="tabular-nums">{a.buyers}</Cell>
                  <Cell className="whitespace-nowrap font-medium tabular-nums">{money(a.owed)}</Cell>
                  <Cell className="whitespace-nowrap tabular-nums">{money(a.paid)}</Cell>
                  <Cell className="text-right">
                    {canManage && (
                      <Button size="sm" variant="ghost" onClick={() => setRateOf({ userId: a.userId, name: a.name, value: a.ownRate === null ? "" : asTyped(a.ownRate) })}>
                        Changer le taux
                      </Button>
                    )}
                  </Cell>
                </Row>
              ))}
            />
          )}
        </CardContent>
      </Card>

      {sale && (
        <Dialog open onOpenChange={(open) => !open && setSale(null)}>
          <DialogContent>
            <form onSubmit={saveSale} className="space-y-4">
              <DialogHeader>
                <DialogTitle>Enregistrer une vente</DialogTitle>
                <DialogDescription>Une fois l&apos;argent reçu.</DialogDescription>
              </DialogHeader>
              <div className="space-y-1">
                <Label htmlFor="sale-client">Client</Label>
                <select
                  id="sale-client"
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                  value={sale.clientId}
                  onChange={(e) => setSale({ ...sale, clientId: e.target.value })}
                >
                  <option value="">Choisir…</option>
                  {data.clients.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.email})</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <Label htmlFor="sale-amount">Montant payé (DT)</Label>
                  <Input id="sale-amount" inputMode="decimal" value={sale.amount} onChange={(e) => setSale({ ...sale, amount: e.target.value })} placeholder="1200" />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="sale-date">Date</Label>
                  <Input id="sale-date" type="date" max={today()} value={sale.soldAt} onChange={(e) => setSale({ ...sale, soldAt: e.target.value })} />
                </div>
              </div>
              <div className="space-y-1">
                <Label htmlFor="sale-note">Note (facultatif)</Label>
                <Input id="sale-note" value={sale.note} maxLength={300} onChange={(e) => setSale({ ...sale, note: e.target.value })} placeholder="Espèces, virement…" />
              </div>
              {client && (
                <p className="rounded-md bg-muted px-3 py-2 text-sm"><CommissionPreview client={client} amount={amount} /></p>
              )}
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setSale(null)}>Fermer</Button>
                <Button type="submit" disabled={busy}>Enregistrer</Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      )}

      {cancelling && (
        <Dialog open onOpenChange={(open) => !open && setCancelling(null)}>
          <DialogContent>
              <DialogHeader>
                <DialogTitle>Annuler cette vente ?</DialogTitle>
                <DialogDescription>
                  {cancelling.clientName}, {money(cancelling.amount)}.
                  {cancelling.commission !== null && ` La commission de ${money(cancelling.commission)} est annulée aussi.`}
                  {" "}La vente reste visible, barrée.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button variant="outline" onClick={() => setCancelling(null)}>Garder la vente</Button>
                <Button variant="destructive" disabled={busy} onClick={cancelSale}>Annuler la vente</Button>
              </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {rateOf && (
        <Dialog open onOpenChange={(open) => !open && setRateOf(null)}>
          <DialogContent>
            <form onSubmit={saveRate} className="space-y-4">
              <DialogHeader>
                <DialogTitle>{rateOf.userId ? `Taux de ${rateOf.name}` : "Taux de commission"}</DialogTitle>
                <DialogDescription>
                  {rateOf.userId ? `Laissez vide pour le taux général (${percent(data.rate)}).` : "Pour tous les parrains qui n'ont pas leur propre taux."}
                  {" "}Les commissions déjà gagnées ne changent pas.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-1">
                <Label htmlFor="rate-value">Pourcentage de la vente</Label>
                <Input id="rate-value" inputMode="decimal" value={rateOf.value} onChange={(e) => setRateOf({ ...rateOf, value: e.target.value })} placeholder={asTyped(data.rate)} />
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setRateOf(null)}>Fermer</Button>
                <Button type="submit" disabled={busy}>Enregistrer</Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
