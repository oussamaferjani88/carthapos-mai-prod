import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, CalendarClock, Pencil, Plus, ScanSearch, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import { ListFrame, PageHeader, SearchField, StatStrip } from '../../components/PageKit';
import { Button } from '../../components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { usePermissions } from '../../contexts/PermissionsContext';
import { useMoney } from '../../hooks/useMoney';
import { fromDb } from '../../lib/dbTime';
import { dayLabel, fold, quantityOf, reasonOf } from '../../lib/stockWork';
import { quantityText } from '../../lib/units';
import { tr, getLocale } from '@/lib/i18n';

const TONES = { expired: 'bg-destructive-soft text-destructive', soon: 'bg-warning-soft text-warning', good: 'bg-success-soft text-success', none: 'bg-muted text-muted-foreground' };

/** Where a batch stands: { tone, label }. */
export function batchState({ daysLeft }, warningDays) {
  if (daysLeft === null) return { tone: 'none', label: tr('Sans date') };
  if (daysLeft < 0) return { tone: 'expired', label: daysLeft === -1 ? tr('Périmé depuis hier') : tr('Périmé depuis {v} jours', { v: -daysLeft }) };
  if (daysLeft === 0) return { tone: 'soon', label: tr('Périme ce soir') };
  return { tone: daysLeft <= warningDays ? 'soon' : 'good', label: daysLeft === 1 ? tr('Périme demain') : tr('Encore {daysLeft} jours', { daysLeft }) };
}

/** Sends a change; the dialog stays open with the reason when it is refused. */
function useSending(onDone) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async (work) => {
    setBusy(true);
    setError('');
    try {
      const result = await work();
      if (result.ok) onDone(result);
      else setError(result.message);
    } catch (failure) {
      setError(reasonOf(failure));
    } finally {
      setBusy(false);
    }
  };
  return { error, setError, busy, send };
}
const Alert = ({ children }) => (children ? <p role="alert" className="text-sm text-destructive">{children}</p> : null);

/** A batch entered or corrected. `batch`: the one to correct. */
function BatchDialog({ batch, batches, onDone, onClose }) {
  const [products, setProducts] = useState([]);
  const [product, setProduct] = useState(null);
  const [query, setQuery] = useState('');
  const [number, setNumber] = useState(batch?.number ?? '');
  const [expiresOn, setExpiresOn] = useState(batch?.expiresOn ?? '');
  const [quantity, setQuantity] = useState('');
  const [arrival, setArrival] = useState(false);
  const { error, setError, busy, send } = useSending(onDone);
  useEffect(() => {
    if (!batch) window.electronAPI.posStockList().then((list) => setProducts(list.filter((one) => one.manageStock)), (failure) => setError(reasonOf(failure)));
  }, [batch, setError]);
  const needle = fold(query);
  const found = needle === '' ? [] : products.filter((one) => one.barcode === query.trim() || fold(one.name).includes(needle)).slice(0, 8);
  const free = product ? Math.max(0, product.stock - batches.filter((one) => one.productId === product.id).reduce((sum, one) => sum + one.quantity, 0)) : 0;
  const pick = (one) => { setProduct(one); setQuery(''); setError(''); };
  const submit = (event) => {
    event.preventDefault();
    if (batch) { send(() => window.electronAPI.posBatchSave({ id: batch.id, number, expiresOn })); return; }
    if (!product) { setError(tr('Choisissez un produit')); return; }
    const units = quantityOf(quantity, product.unit);
    if (!units) { setError(tr('Indiquez la quantité de ce lot')); return; }
    send(() => window.electronAPI.posBatchSave({ productId: Number(product.id), number, expiresOn, quantity: units, arrival }));
  };
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="sm:max-w-md" data-testid="batch-dialog">
        <DialogHeader>
          <DialogTitle>{batch ? batch.name : tr('Ajouter un lot')}</DialogTitle>
          <DialogDescription>{batch ? tr('Corrigez le numéro ou la date de ce lot.') : tr('Un numéro, une date, ou les deux : ce qui est écrit sur la boîte.')}</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={submit}>
          {batch ? null : product ? (
            <div data-pg="box" className="flex items-center gap-3 rounded-lg border px-3 py-2">
              <div className="min-w-0 flex-1"><p className="truncate font-semibold">{product.name}</p><p className="text-sm text-muted-foreground">{tr('{v} en stock, {free} sans lot', { v: quantityText(product.stock, product.unit), free: quantityText(free, product.unit) })}</p></div>
              <Button type="button" variant="outline" className="h-10" onClick={() => setProduct(null)}>{tr('Changer')}</Button>
            </div>
          ) : (
            <div>
              <Input autoFocus aria-label={tr('Produit')} className="h-12 text-base" placeholder={tr('Scanner ou chercher un produit')} value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); if (found[0]) pick(found[0]); } }} />
              {needle ? (
                <ul data-pg="box" className="mt-1 max-h-52 overflow-y-auto rounded-lg border" data-testid="batch-products">
                  {found.map((one) => <li key={one.id}><button type="button" onClick={() => pick(one)} className="flex min-h-11 w-full items-center px-3 text-start text-sm hover:bg-muted">{one.name}</button></li>)}
                  {found.length === 0 ? <li className="px-3 py-3 text-sm text-muted-foreground">{tr('Aucun produit suivi en stock à ce nom')}</li> : null}
                </ul>
              ) : null}
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5"><Label htmlFor="batch-number">{tr('N° de lot')}</Label><Input id="batch-number" className="h-12 text-base" maxLength={60} autoComplete="off" value={number} onChange={(event) => setNumber(event.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="batch-date">{tr('Périme le')}</Label><Input id="batch-date" type="date" className="h-12 text-base" value={expiresOn} onChange={(event) => setExpiresOn(event.target.value)} /></div>
          </div>
          {batch ? null : (
            <>
              <div className="space-y-1.5"><Label htmlFor="batch-quantity">{tr('Quantité{v}', { v: product?.unit ? ` (${product.unit})` : '' })}</Label><Input id="batch-quantity" inputMode="decimal" className="h-12 text-base" value={quantity} onChange={(event) => setQuantity(event.target.value)} /></div>
              <div role="radiogroup" aria-label={tr('Où sont ces unités')} className="grid grid-cols-2 gap-2">
                {[[false, tr('Déjà dans le stock')], [true, tr('Elles arrivent maintenant')]].map(([value, label]) => (
                  <button key={label} type="button" role="radio" aria-checked={arrival === value} onClick={() => setArrival(value)} className={`min-h-12 rounded-lg border px-2 text-sm font-medium ${arrival === value ? 'border-primary bg-primary-soft text-primary-text' : 'hover:bg-muted'}`}>{label}</button>
                ))}
              </div>
            </>
          )}
          <Alert>{error}</Alert>
          <DialogFooter>
            <Button type="button" variant="outline" className="h-12" onClick={onClose}>{tr('Annuler')}</Button>
            <Button type="submit" className="h-12" data-testid="batch-save" disabled={busy}>{tr('Enregistrer')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Units of a batch that leave as a loss. */
function RemoveDialog({ batch, onDone, onClose }) {
  const [quantity, setQuantity] = useState(String(batch.quantity));
  const { error, setError, busy, send } = useSending(onDone);
  const submit = (event) => {
    event.preventDefault();
    const units = quantityOf(quantity, batch.unit);
    if (!units) { setError(tr('Indiquez la quantité à retirer')); return; }
    send(() => window.electronAPI.posBatchRemove({ id: batch.id, quantity: units }));
  };
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="sm:max-w-sm" data-testid="batch-remove-dialog">
        <DialogHeader>
          <DialogTitle>{tr('Retirer du stock')}</DialogTitle>
          <DialogDescription>{tr('{name}{v}. Ces unités sortent du stock et comptent comme une perte.', { name: batch.name, v: batch.number ? tr(', lot {number}', { number: batch.number }) : '' })}</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={submit}>
          <div className="space-y-1.5"><Label htmlFor="remove-quantity">{tr('Quantité à retirer{v}', { v: batch.unit ? ` (${batch.unit})` : '' })}</Label><Input id="remove-quantity" autoFocus inputMode="decimal" className="h-12 text-base" value={quantity} onChange={(event) => setQuantity(event.target.value)} onFocus={(event) => event.target.select()} /></div>
          <Alert>{error}</Alert>
          <DialogFooter>
            <Button type="button" variant="outline" className="h-12" onClick={onClose}>{tr('Annuler')}</Button>
            <Button type="submit" variant="destructive" className="h-12" data-testid="batch-remove" disabled={busy}>{tr('Retirer')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** A recall: the number on the box, where it came from, who has it. */
function TraceDialog({ onClose }) {
  const [number, setNumber] = useState('');
  const [result, setResult] = useState(null);
  const { error, busy, send } = useSending(setResult);
  const when = (value) => fromDb(value).toLocaleString(getLocale(), { dateStyle: 'short', timeStyle: 'short' });
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-xl" data-testid="trace-dialog">
        <DialogHeader>
          <DialogTitle>{tr('Rappel d\'un lot')}</DialogTitle>
          <DialogDescription>{tr('Tapez le numéro annoncé par le fabricant : d\'où il vient, ce qu\'il en reste, et les tickets où il a été vendu.')}</DialogDescription>
        </DialogHeader>
        <form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); setResult(null); send(() => window.electronAPI.posBatchTrace(number)); }}>
          <Input autoFocus aria-label={tr('Numéro de lot')} className="h-12 text-base" autoComplete="off" value={number} onChange={(event) => setNumber(event.target.value)} />
          <Button type="submit" className="h-12" disabled={busy}>{tr('Chercher')}</Button>
        </form>
        <Alert>{error}</Alert>
        {result?.batches.map((batch) => (
          <div data-pg="box" key={batch.id} className="space-y-3 rounded-xl border p-4" data-testid="trace-batch">
            <div>
              <p className="font-semibold">{batch.name}{batch.expiresOn ? tr(', périme le {v}', { v: dayLabel(batch.expiresOn) }) : ''}</p>
              <p className="text-sm text-muted-foreground">{tr('{v} reçu{v2}, {v3} encore en stock', { v: quantityText(batch.received, batch.unit), v2: batch.received > 1 ? 's' : '', v3: quantityText(batch.left, batch.unit) })}</p>
              {batch.deliveries.map((delivery, index) => <p key={index} className="text-sm text-muted-foreground">{tr('Livré par {supplier} le {v}{v2} ({v3})', { supplier: delivery.supplier, v: dayLabel(delivery.date), v2: delivery.reference ? tr(', facture {reference}', { reference: delivery.reference }) : '', v3: quantityText(delivery.quantity, batch.unit) })}</p>)}
            </div>
            {batch.sales.length === 0 ? <p className="text-sm">{tr('Aucune vente de ce lot.')}</p> : (
              <ul data-pg="box" className="divide-y rounded-lg border text-sm">
                {batch.sales.map((sale, index) => (
                  <li key={index} className="flex flex-wrap items-center gap-x-3 px-3 py-2">
                    <span className="font-semibold tabular-nums">{sale.receipt}</span>
                    <span className="text-muted-foreground">{when(sale.at)}</span>
                    <span className="min-w-0 flex-1">{sale.customer ? `${sale.customer}${sale.phone ? `, ${sale.phone}` : ''}` : tr('Client inconnu')}</span>
                    <span className="tabular-nums">{quantityText(sale.quantity, batch.unit)}{sale.returned ? tr(' ({v} rendu)', { v: quantityText(sale.returned, batch.unit) }) : ''}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </DialogContent>
    </Dialog>
  );
}

/** Batch numbers and expiry dates (electron/stock/batches.cjs), opened from the Stock page. */
export default function Batches({ onBack }) {
  const { canUpdate } = usePermissions('inventory');
  const { moneyCents } = useMoney();
  const [data, setData] = useState(null); // { batches, warningDays }
  const [query, setQuery] = useState('');
  const [show, setShow] = useState('all');
  const [dialog, setDialog] = useState(null); // { kind, batch? }
  const [days, setDays] = useState('');
  const load = useCallback(async () => {
    try {
      const next = await window.electronAPI.posBatches();
      setData(next);
      setDays(String(next.warningDays));
    } catch (error) {
      toast.error(tr('Les lots ne se chargent pas'), { description: reasonOf(error) });
    }
  }, []);
  useEffect(() => { load(); }, [load]);
  const rows = useMemo(() => (data?.batches ?? []).map((batch) => ({ ...batch, state: batchState(batch, data.warningDays) })), [data]);
  if (!data) return null;
  const needle = fold(query);
  const shown = rows.filter((batch) => (show === 'all' || batch.state.tone === show) && (needle === '' || fold(`${batch.name} ${batch.number}`).includes(needle)));
  const expired = rows.filter((batch) => batch.state.tone === 'expired');
  const soon = rows.filter((batch) => batch.state.tone === 'soon');
  const filter = (id) => () => setShow((now) => (now === id ? 'all' : id));
  const close = () => setDialog(null);
  const done = (message) => () => { close(); load(); toast.success(message); };
  const saveDays = async () => {
    if (Number(days) === data.warningDays) return;
    const result = await window.electronAPI.posBatchWarning(Number(days)).catch((error) => ({ message: reasonOf(error) }));
    if (!result.ok) { toast.error(result.message); setDays(String(data.warningDays)); return; }
    load();
  };
  return (
    <div className="space-y-4" data-testid="batches">
      <PageHeader title={tr('Lots et dates')} subtitle={tr('La caisse vend d\'abord ce qui périme en premier, et refuse ce qui est périmé')}>
        <Button variant="outline" className="h-11" onClick={onBack}><ArrowLeft className="me-1.5 h-4 w-4" />{' '}{tr('Stock')}</Button>
        <Button variant="outline" className="h-11" data-testid="batch-trace" onClick={() => setDialog({ kind: 'trace' })}><ScanSearch className="me-1.5 h-4 w-4" />{' '}{tr('Rappel d\'un lot')}</Button>
        {canUpdate ? <Button className="h-11" data-testid="batch-add" onClick={() => setDialog({ kind: 'edit' })}><Plus className="me-1.5 h-4 w-4" />{' '}{tr('Ajouter un lot')}</Button> : null}
      </PageHeader>
      <StatStrip
        items={[
          { label: tr('Périmés'), value: expired.length, tone: 'danger', onClick: filter('expired'), active: show === 'expired' },
          { label: tr('Bientôt périmés'), value: soon.length, tone: 'warning', onClick: filter('soon'), active: show === 'soon' },
          { label: tr('Leur prix d\'achat'), value: moneyCents([...expired, ...soon].reduce((sum, batch) => sum + Math.round(batch.costCents * batch.quantity), 0)) },
          { label: tr('Lots en stock'), value: rows.length },
        ]}
      />
      {rows.length === 0 ? (
        <div className="rounded-xl border border-dashed px-6 py-12 text-center text-muted-foreground">
          <CalendarClock className="mx-auto mb-3 h-10 w-10" />
          <p>{tr('Aucun lot pour l\'instant. Ajoutez-les ici, ou pendant une réception de fournisseur. Seuls les produits qui en ont besoin en ont un.')}</p>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <SearchField value={query} onChange={setQuery} placeholder={tr('Produit ou numéro de lot')} />
            <label className="ms-auto flex items-center gap-2 text-sm text-muted-foreground">{tr('Prévenir')}
              <Input aria-label={tr('Jours avant la péremption')} inputMode="numeric" className="h-11 w-16 text-center text-base text-foreground" disabled={!canUpdate} value={days} onChange={(event) => setDays(event.target.value)} onBlur={saveDays} />
              {tr('jours avant')}
            </label>
          </div>
          <ListFrame>
            <ul className="divide-y">
              {shown.map((batch) => (
                <li key={batch.id} data-testid="batch-row" className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                  <div className="min-w-0 flex-1 basis-56">
                    <p className="truncate font-semibold">{batch.name}</p>
                    <p className="text-sm text-muted-foreground">{batch.number ? tr('Lot {number}', { number: batch.number }) : tr('Sans numéro')}{batch.expiresOn ? tr(', périme le {v}', { v: dayLabel(batch.expiresOn) }) : ''}</p>
                  </div>
                  <span className={`rounded-md px-2 py-1 text-[13px] font-semibold ${TONES[batch.state.tone]}`}>{batch.state.label}</span>
                  <span className="w-24 text-end font-bold tabular-nums">{quantityText(batch.quantity, batch.unit)}</span>
                  {canUpdate ? (
                    <div className="flex gap-2">
                      <Button variant="outline" size="icon" className="h-11 w-11" aria-label={tr('Corriger le lot de {name}', { name: batch.name })} onClick={() => setDialog({ kind: 'edit', batch })}><Pencil className="h-4 w-4" /></Button>
                      <Button variant={batch.state.tone === 'expired' ? 'destructive' : 'outline'} className="h-11" onClick={() => setDialog({ kind: 'remove', batch })}><Trash2 className="me-1.5 h-4 w-4" />{' '}{tr('Retirer')}</Button>
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
            {shown.length === 0 ? <p className="px-4 py-10 text-center text-muted-foreground">{tr('Aucun lot ne correspond')}</p> : null}
          </ListFrame>
        </>
      )}
      {dialog?.kind === 'edit' ? <BatchDialog batch={dialog.batch} batches={rows} onDone={done(tr('Lot enregistré'))} onClose={close} /> : null}
      {dialog?.kind === 'remove' ? <RemoveDialog batch={dialog.batch} onDone={done(tr('Retiré du stock'))} onClose={close} /> : null}
      {dialog?.kind === 'trace' ? <TraceDialog onClose={close} /> : null}
    </div>
  );
}
