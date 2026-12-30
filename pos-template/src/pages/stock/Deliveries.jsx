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
import { tr } from '@/lib/i18n';

function DeliveryState({ delivery, moneyCents }) {
  const [label, className] = delivery.cancelled ? [tr('Annulée'), 'bg-muted text-muted-foreground']
    : delivery.dueCents > 0 ? [tr('Reste {v}', { v: moneyCents(delivery.dueCents) }), 'bg-warning-soft text-warning']
      : [tr('Payée'), 'bg-success-soft text-success'];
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
      toast.error(tr('Les réceptions ne se chargent pas'), { description: reasonOf(error) });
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
      toast.success(tr('Réception annulée, le stock est corrigé'));
      close();
      load();
    } catch (error) {
      toast.error(tr('Réception non annulée'), { description: reasonOf(error) });
    }
  };

  return (
    <div className="space-y-4" data-testid="deliveries">
      <PageHeader title={tr('Réceptions')} subtitle={tr('Ce que vos fournisseurs ont livré')}>
        <Button variant="outline" className="h-11" onClick={onBack}><ArrowLeft className="me-1.5 h-4 w-4" />{' '}{tr('Stock')}</Button>
        {canUpdate ? <Button className="h-11" onClick={() => setAdding(true)}><Plus className="me-1.5 h-4 w-4" />{' '}{tr('Nouvelle réception')}</Button> : null}
      </PageHeader>

      <StatStrip
        items={[
          { label: tr('Reste à payer'), value: moneyCents(valid.reduce((sum, delivery) => sum + delivery.dueCents, 0)) },
          { label: tr('Achats ce mois-ci'), value: moneyCents(valid.filter((delivery) => delivery.date.startsWith(month)).reduce((sum, delivery) => sum + delivery.totalCents, 0)) },
          { label: tr('Réceptions'), value: valid.length },
        ]}
      />

      {all.length > 0 ? <SearchField value={query} onChange={setQuery} placeholder={tr('Fournisseur, facture, produit…')} /> : null}

      {deliveries && shown.length === 0 ? (
        <div data-pg="box" className="rounded-xl border bg-card px-6 py-14 text-center">
          <PackageCheck className="mx-auto mb-3 h-10 w-10 text-muted-foreground" />
          <p className="text-lg font-semibold">{all.length === 0 ? tr('Aucune réception pour le moment') : tr('Aucune réception ne correspond')}</p>
          {all.length === 0 ? <p className="mx-auto mt-1 max-w-md text-muted-foreground">{tr('Enregistrez ce que votre fournisseur vient de livrer : le stock monte et le prix d\'achat se met à jour tout seul.')}</p> : null}
        </div>
      ) : (
        <ListFrame>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{tr('Date')}</TableHead>
                <TableHead>{tr('Fournisseur')}</TableHead>
                <TableHead>{tr('Facture')}</TableHead>
                <TableHead className="text-end">{tr('Produits')}</TableHead>
                <TableHead className="text-end">{tr('Total')}</TableHead>
                <TableHead>{tr('Paiement')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((delivery) => (
                <TableRow key={delivery.id} className={cn('h-14 cursor-pointer', delivery.cancelled && 'opacity-60')} onClick={() => setOpenId(delivery.id)} data-testid="delivery-row">
                  <TableCell className="tabular-nums">{dayLabel(delivery.date)}</TableCell>
                  <TableCell>
                    <button type="button" className="text-start font-semibold hover:underline" onClick={(event) => { event.stopPropagation(); setOpenId(delivery.id); }}>{delivery.supplierName}</button>
                  </TableCell>
                  <TableCell className="text-muted-foreground">{delivery.reference || '—'}</TableCell>
                  <TableCell className="text-end tabular-nums">{delivery.lines.length}</TableCell>
                  <TableCell className="text-end font-semibold tabular-nums">{moneyCents(delivery.totalCents)}</TableCell>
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
                  {tr('Reçu le {v}{v2}{v3}', { v: dayLabel(open.date), v2: open.reference ? tr(', facture {reference}', { reference: open.reference }) : '', v3: open.by ? tr(', saisi par {by}', { by: open.by }) : '' })}
                </DialogDescription>
              </DialogHeader>
              <div data-pg="box" className="max-h-[45vh] overflow-y-auto rounded-lg border">
                {open.lines.map((line, index) => (
                  <div key={index} className="flex items-center gap-3 border-b px-3 py-2.5 last:border-b-0">
                    <span className="min-w-0 flex-1 truncate font-medium">{line.name}{line.batch ? <span className="block text-[13px] font-normal text-muted-foreground">{[line.batch.number && tr('Lot {number}', { number: line.batch.number }), line.batch.expiresOn && tr('périme le {v}', { v: dayLabel(line.batch.expiresOn) })].filter(Boolean).join(', ')}</span> : null}</span>
                    <span className="shrink-0 text-sm tabular-nums text-muted-foreground">{quantityText(line.quantity, line.unit)} × {moneyCents(line.costCents)}</span>
                    <span className="w-28 shrink-0 text-end font-semibold tabular-nums">{moneyCents(lineCents({ unitPriceCents: line.costCents, quantity: line.quantity }))}</span>
                  </div>
                ))}
              </div>
              {open.notes ? <p className="text-sm text-muted-foreground">{open.notes}</p> : null}
              <div className="flex items-center justify-between text-lg font-bold">
                <span>{tr('Total {v}', { v: moneyCents(open.totalCents) })}</span>
                <DeliveryState delivery={open} moneyCents={moneyCents} />
              </div>
              {cancelling ? (
                <div className="space-y-3 rounded-lg border border-destructive/40 p-3">
                  <p className="text-sm">{tr('Les produits sortent du stock et les prix d\'achat reviennent comme avant. Ce qui a déjà été payé reste à votre crédit chez ce fournisseur.')}</p>
                  <div className="grid grid-cols-2 gap-2">
                    <Button variant="outline" className="h-11" onClick={() => setCancelling(false)}>{tr('Garder')}</Button>
                    <Button variant="destructive" className="h-11" onClick={cancel}>{tr('Annuler la réception')}</Button>
                  </div>
                </div>
              ) : !open.cancelled ? (
                <div className="flex flex-wrap justify-end gap-2">
                  {canUpdate ? <Button variant="outline" className="h-11" onClick={() => setCancelling(true)}>{tr('Annuler cette réception')}</Button> : null}
                  {canPay && open.dueCents > 0 ? (
                    <Button className="h-11" onClick={() => { setDebt({ supplierId: open.supplierId, supplierName: open.supplierName, purchaseId: open.id, dueCents: open.dueCents }); close(); }}>
                      {tr('Payer {v}', { v: moneyCents(open.dueCents) })}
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
