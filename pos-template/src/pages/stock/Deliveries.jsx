import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, PackageCheck, Plus } from 'lucide-react';
import { toast } from 'sonner';

import { ListFrame, PageHeader, SearchField, StatStrip } from '../../components/PageKit';
import PaySupplierDialog from '../../components/PaySupplierDialog';
import { Button } from '../../components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/ui/table';
import { usePermissions } from '../../contexts/PermissionsContext';
import { useMoney } from '../../hooks/useMoney';
import { dayLabel, fold, localDay, reasonOf } from '../../lib/stockWork';
import { cn } from '../../lib/utils';
import DeliveryForm from './DeliveryForm';
import { lineCents, quantityText } from '../../lib/units';

function DeliveryState({ delivery, moneyCents }) {
  const [label, className] = delivery.cancelled ? ['Annulée', 'bg-muted text-muted-foreground']
    : delivery.dueCents > 0 ? [`Reste ${moneyCents(delivery.dueCents)}`, 'bg-warning-soft text-warning']
      : ['Payée', 'bg-success-soft text-success'];
  return <span className={cn('whitespace-nowrap rounded-md px-2 py-1 text-[13px] font-semibold', className)}>{label}</span>;
}

/** Supplier deliveries: what came, what it cost, what is still owed. */
export default function Deliveries({ supplierId = null, startNew = false, batches = false, onBack }) {
  const { canUpdate } = usePermissions('inventory');
  const { canUpdate: canPay } = usePermissions('suppliers');
  const { moneyCents } = useMoney();
  const [deliveries, setDeliveries] = useState(null);
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(startNew && canUpdate);
  const [openId, setOpenId] = useState(null);
  const [cancelling, setCancelling] = useState(false);
  const [debt, setDebt] = useState(null);

  const load = useCallback(async () => {
    try {
      setDeliveries(await window.electronAPI.posPurchases());
    } catch (error) {
      setDeliveries((now) => now ?? []);
      toast.error('Les réceptions ne se chargent pas', { description: reasonOf(error) });
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  if (adding) {
    return <DeliveryForm supplierId={supplierId} batches={batches} onDone={() => { setAdding(false); load(); }} onCancel={() => setAdding(false)} />;
  }

  const all = deliveries ?? [];
  const valid = all.filter((delivery) => !delivery.cancelled);
  const month = localDay().slice(0, 7);
  const needle = fold(query);
  const shown = all.filter((delivery) => needle === '' || fold(`${delivery.supplierName} ${delivery.reference} ${delivery.lines.map((line) => line.name).join(' ')}`).includes(needle));
  const open = all.find((delivery) => delivery.id === openId) ?? null;
  const close = () => { setOpenId(null); setCancelling(false); };

  const cancel = async () => {
    try {
      const result = await window.electronAPI.posPurchaseCancel(open.id);
      if (!result.ok) { toast.error(result.message); return; }
      toast.success('Réception annulée, le stock est corrigé');
      close();
      load();
    } catch (error) {
      toast.error('Réception non annulée', { description: reasonOf(error) });
    }
  };

  return (
    <div className="space-y-4" data-testid="deliveries">
      <PageHeader title="Réceptions" subtitle="Ce que vos fournisseurs ont livré">
        <Button variant="outline" className="h-11" onClick={onBack}><ArrowLeft className="mr-1.5 h-4 w-4" /> Stock</Button>
        {canUpdate ? <Button className="h-11" onClick={() => setAdding(true)}><Plus className="mr-1.5 h-4 w-4" /> Nouvelle réception</Button> : null}
      </PageHeader>

      <StatStrip
        items={[
          { label: 'Reste à payer', value: moneyCents(valid.reduce((sum, delivery) => sum + delivery.dueCents, 0)) },
          { label: 'Achats ce mois-ci', value: moneyCents(valid.filter((delivery) => delivery.date.startsWith(month)).reduce((sum, delivery) => sum + delivery.totalCents, 0)) },
          { label: 'Réceptions', value: valid.length },
        ]}
      />

      {all.length > 0 ? <SearchField value={query} onChange={setQuery} placeholder="Fournisseur, facture, produit…" /> : null}

      {deliveries && shown.length === 0 ? (
        <div className="rounded-xl border bg-card px-6 py-14 text-center">
          <PackageCheck className="mx-auto mb-3 h-10 w-10 text-muted-foreground" />
          <p className="text-lg font-semibold">{all.length === 0 ? 'Aucune réception pour le moment' : 'Aucune réception ne correspond'}</p>
          {all.length === 0 ? <p className="mx-auto mt-1 max-w-md text-muted-foreground">Enregistrez ce que votre fournisseur vient de livrer : le stock monte et le prix d'achat se met à jour tout seul.</p> : null}
        </div>
      ) : (
        <ListFrame>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Fournisseur</TableHead>
                <TableHead>Facture</TableHead>
                <TableHead className="text-right">Produits</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead>Paiement</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((delivery) => (
                <TableRow key={delivery.id} className={cn('h-14 cursor-pointer', delivery.cancelled && 'opacity-60')} onClick={() => setOpenId(delivery.id)} data-testid="delivery-row">
                  <TableCell className="tabular-nums">{dayLabel(delivery.date)}</TableCell>
                  <TableCell>
                    <button type="button" className="text-left font-semibold hover:underline" onClick={(event) => { event.stopPropagation(); setOpenId(delivery.id); }}>{delivery.supplierName}</button>
                  </TableCell>
                  <TableCell className="text-muted-foreground">{delivery.reference || '—'}</TableCell>
                  <TableCell className="text-right tabular-nums">{delivery.lines.length}</TableCell>
                  <TableCell className="text-right font-semibold tabular-nums">{moneyCents(delivery.totalCents)}</TableCell>
                  <TableCell><DeliveryState delivery={delivery} moneyCents={moneyCents} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </ListFrame>
      )}

      <Dialog open={Boolean(open)} onOpenChange={(next) => { if (!next) close(); }}>
        <DialogContent className="sm:max-w-xl" data-testid="delivery-detail">
          {open ? (
            <>
              <DialogHeader>
                <DialogTitle>{open.supplierName}</DialogTitle>
                <DialogDescription>
                  Reçu le {dayLabel(open.date)}{open.reference ? `, facture ${open.reference}` : ''}{open.by ? `, saisi par ${open.by}` : ''}
                </DialogDescription>
              </DialogHeader>
              <div className="max-h-[45vh] overflow-y-auto rounded-lg border">
                {open.lines.map((line, index) => (
                  <div key={index} className="flex items-center gap-3 border-b px-3 py-2.5 last:border-b-0">
                    <span className="min-w-0 flex-1 truncate font-medium">{line.name}{line.batch ? <span className="block text-[13px] font-normal text-muted-foreground">{[line.batch.number && `Lot ${line.batch.number}`, line.batch.expiresOn && `périme le ${dayLabel(line.batch.expiresOn)}`].filter(Boolean).join(', ')}</span> : null}</span>
                    <span className="shrink-0 text-sm tabular-nums text-muted-foreground">{quantityText(line.quantity, line.unit)} × {moneyCents(line.costCents)}</span>
                    <span className="w-28 shrink-0 text-right font-semibold tabular-nums">{moneyCents(lineCents({ unitPriceCents: line.costCents, quantity: line.quantity }))}</span>
                  </div>
                ))}
              </div>
              {open.notes ? <p className="text-sm text-muted-foreground">{open.notes}</p> : null}
              <div className="flex items-center justify-between text-lg font-bold">
                <span>Total {moneyCents(open.totalCents)}</span>
                <DeliveryState delivery={open} moneyCents={moneyCents} />
              </div>
              {cancelling ? (
                <div className="space-y-3 rounded-lg border border-destructive/40 p-3">
                  <p className="text-sm">Les produits sortent du stock et les prix d'achat reviennent comme avant. Ce qui a déjà été payé reste à votre crédit chez ce fournisseur.</p>
                  <div className="grid grid-cols-2 gap-2">
                    <Button variant="outline" className="h-11" onClick={() => setCancelling(false)}>Garder</Button>
                    <Button variant="destructive" className="h-11" onClick={cancel}>Annuler la réception</Button>
                  </div>
                </div>
              ) : !open.cancelled ? (
                <div className="flex flex-wrap justify-end gap-2">
                  {canUpdate ? <Button variant="outline" className="h-11" onClick={() => setCancelling(true)}>Annuler cette réception</Button> : null}
                  {canPay && open.dueCents > 0 ? (
                    <Button className="h-11" onClick={() => { setDebt({ supplierId: open.supplierId, supplierName: open.supplierName, purchaseId: open.id, dueCents: open.dueCents }); close(); }}>
                      Payer {moneyCents(open.dueCents)}
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </>
          ) : null}
        </DialogContent>
      </Dialog>
      <PaySupplierDialog debt={debt} onClose={() => setDebt(null)} onPaid={() => { setDebt(null); load(); }} />
    </div>
  );
}
