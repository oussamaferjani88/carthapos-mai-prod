import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Minus, Plus, ScanLine, X } from 'lucide-react';
import { toast } from 'sonner';

import { PageHeader } from '../../components/PageKit';
import { PaymentMethod } from '../../components/PaySupplierDialog';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../components/ui/select';
import { usePermissions } from '../../contexts/PermissionsContext';
import { centsFromText, textFromCents, useMoney } from '../../hooks/useMoney';
import { fold, localDay, quantityOf, readDelivery, reasonOf } from '../../lib/stockWork';
import { cn } from '../../lib/utils';
import { lineCents, quantityText, roundQuantity } from '../../lib/units';
import { tr } from '@/lib/i18n';

const EMPTY = { supplierId: '', reference: '', date: '', lines: [], pay: 'later', amount: '', method: 'cash' };
/** A long delivery survives a visit to another page; it goes once it is recorded or abandoned. */
let draft = null;
const nextKey = (lines) => Math.max(0, ...lines.map((line) => line.key)) + 1;

const PAY_CHOICES = [
  { id: 'later', label: tr('Plus tard') },
  { id: 'part', label: tr('Une partie') },
  { id: 'all', label: tr('Tout payé') },
];

/**
 * One form for a delivery: who, what, how much, what is paid now. `batches`: each line may say
 * its batch and expiry date, and a product may come in several.
 */
export default function DeliveryForm({ supplierId, batches = false, onDone, onCancel }) {
  const { canCreate: stockCreate } = usePermissions('inventory');
  const { canCreate: supplierCreate } = usePermissions('suppliers');
  const { moneyCents, currency } = useMoney();
  const [form, setForm] = useState(() => draft ?? { ...EMPTY, date: localDay() });
  const [products, setProducts] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [query, setQuery] = useState('');
  const [newSupplier, setNewSupplier] = useState(null);
  const [busy, setBusy] = useState(false);
  const search = useRef(null);
  const set = (change) => setForm((now) => ({ ...now, ...change }));
  useEffect(() => { draft = form.lines.length > 0 ? form : null; }, [form]);
  useEffect(() => { if (supplierId) set({ supplierId: String(supplierId) }); }, [supplierId]);
  useEffect(() => {
    Promise.all([window.electronAPI.posStockList(), window.electronAPI.getSuppliers()])
      .then(([list, known]) => {
        setProducts(list.filter((product) => product.manageStock));
        setSuppliers(known.filter((supplier) => supplier.is_active));
      })
      .catch((error) => toast.error(tr('Les produits ne se chargent pas'), { description: reasonOf(error) }));
  }, []);

  const needle = fold(query);
  const found = needle === '' ? [] : products.filter((product) => product.barcode === query.trim() || fold(`${product.name} ${product.category}`).includes(needle)).slice(0, 8);

  const add = (product) => {
    setForm((now) => {
      // Scanned again: one more of the batch being unpacked, the last one.
      const known = now.lines.findLast((line) => line.productId === product.id)?.key;
      return {
        ...now,
        lines: known
          ? now.lines.map((line) => (line.key === known ? { ...line, quantity: line.unit ? line.quantity : String((quantityOf(line.quantity) ?? 0) + 1) } : line))
          : [...now.lines, { key: nextKey(now.lines), productId: product.id, name: product.name, stock: product.stock, unit: product.unit, quantity: product.unit ? '' : '1', cost: textFromCents(product.costCents), number: '', expiresOn: '' }],
      };
    });
    setQuery('');
    search.current?.focus();
  };
  const onSearchKey = (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    const code = query.trim();
    const product = products.find((item) => item.barcode && item.barcode === code) ?? found[0];
    if (product) add(product);
    else if (code) toast.error(tr('Aucun produit suivi en stock pour « {code} »', { code }), { id: 'delivery-search' });
  };
  const change = (key, values) => set({ lines: form.lines.map((line) => (line.key === key ? { ...line, ...values } : line)) });
  const addBatch = (line) => set({ lines: form.lines.flatMap((item) => (item.key === line.key ? [item, { ...item, key: nextKey(form.lines), quantity: line.unit ? '' : '1', number: '', expiresOn: '' }] : [item])) });
  const step = (line, by) => change(line.key, { quantity: String(Math.max(1, roundQuantity((quantityOf(line.quantity, line.unit) ?? 0) + by))) });

  const { read, valid, totalCents } = readDelivery(form.lines, centsFromText);
  const paidCents = form.pay === 'all' ? totalCents : form.pay === 'part' ? centsFromText(form.amount) : 0;
  const paidOk = paidCents !== null && paidCents <= totalCents && (form.pay !== 'part' || paidCents > 0);
  const missing = form.lines.length === 0 ? tr('Ajoutez les produits livrés.') : !valid ? tr('Vérifiez les quantités et les prix.') : !form.supplierId ? tr('Choisissez le fournisseur.') : !paidOk ? tr('Vérifiez le montant payé.') : null;

  const addSupplier = async () => {
    const name = newSupplier.trim();
    if (!name) return;
    try {
      const { id } = await window.electronAPI.addSupplier({ name });
      setSuppliers((now) => [...now, { id, name, is_active: 1 }]);
      set({ supplierId: String(id) });
      setNewSupplier(null);
    } catch (error) {
      toast.error(tr('Fournisseur non ajouté'), { description: reasonOf(error) });
    }
  };
  const save = async () => {
    setBusy(true);
    try {
      const result = await window.electronAPI.posPurchaseReceive({
        supplierId: Number(form.supplierId), reference: form.reference, date: form.date, paidCents, method: form.method,
        lines: read.map((line) => ({ productId: Number(line.productId), quantity: line.units, costCents: line.cents, ...(batches ? { number: line.number, expiresOn: line.expiresOn } : {}) })),
      });
      if (!result.ok) { toast.error(result.message); return; }
      draft = null;
      toast.success(tr('Réception enregistrée, le stock est à jour'));
      onDone();
    } catch (error) {
      toast.error(tr('Réception non enregistrée'), { description: reasonOf(error) });
    } finally {
      setBusy(false);
    }
  };
  const abandon = () => { draft = null; setForm({ ...EMPTY }); onCancel(); };

  return (
    <div className="space-y-4" data-testid="delivery-form">
      <PageHeader title={tr('Nouvelle réception')} subtitle={tr('Scannez ou cherchez chaque produit livré')}>
        <Button variant="outline" className="h-11" onClick={abandon}><ArrowLeft className="me-1.5 h-4 w-4" />{' '}{tr('Abandonner')}</Button>
      </PageHeader>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-3">
          <div className="relative">
            <ScanLine className="pointer-events-none absolute start-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
            <Input ref={search} autoFocus aria-label={tr('Ajouter un produit')} className="h-12 bg-card ps-11 text-base" placeholder={tr('Scanner un code-barres ou taper un nom')} value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={onSearchKey} />
            {needle ? (
              <div className="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-xl border bg-card shadow-lg" data-testid="delivery-results">
                {found.map((product) => (
                  <button key={product.id} type="button" className="flex h-12 w-full items-center gap-3 border-b px-4 text-start last:border-b-0 hover:bg-muted" onClick={() => add(product)}>
                    <span className="min-w-0 flex-1 truncate font-medium">{product.name}</span>
                    <span className="shrink-0 text-sm text-muted-foreground">{tr('{v} en stock', { v: quantityText(product.stock, product.unit) })}</span>
                  </button>
                ))}
                {found.length === 0 ? <p className="px-4 py-3 text-sm text-muted-foreground">{tr('Aucun produit suivi en stock à ce nom. Un nouveau produit se crée d\'abord dans Produits.')}</p> : null}
              </div>
            ) : null}
          </div>

          <div data-pg="list" className="overflow-hidden rounded-xl border bg-card">
            {form.lines.length === 0 ? <p className="px-6 py-14 text-center text-muted-foreground">{tr('Les produits livrés s\'affichent ici.')}</p> : (
              <>
                <div className="flex items-center gap-3 border-b bg-muted/50 px-4 py-2 text-[13px] font-medium text-muted-foreground">
                  <span className="min-w-0 flex-1">{tr('Produit')}</span>
                  <span className="w-[152px] text-center">{tr('Quantité')}</span>
                  <span className="w-28 text-end">{tr('Prix d\'achat')}</span>
                  <span className="w-28 text-end">{tr('Total')}</span>
                  <span className="w-9" />
                </div>
                {read.map((line) => (
                  <div key={line.key} className="border-b px-4 py-2.5 last:border-b-0" data-testid="delivery-line">
                  <div className="flex items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{line.name}{line.unit ? <span className="font-normal text-muted-foreground"> ({line.unit})</span> : null}</p>
                      <p className="text-[13px] text-muted-foreground">{tr('{v} en stock{v2}', { v: quantityText(line.stock, line.unit), v2: line.units ? tr(', {v} après', { v: quantityText(line.stock + line.units, line.unit) }) : '' })}</p>
                    </div>
                    <div className="flex w-[152px] shrink-0 items-center gap-1">
                      <Button type="button" variant="outline" size="icon" className="h-11 w-11 shrink-0" aria-label={tr('Moins de {name}', { name: line.name })} onClick={() => step(line, -1)}><Minus className="h-4 w-4" /></Button>
                      <Input aria-label={tr('Quantité de {name}', { name: line.name })} aria-invalid={!line.units} inputMode="decimal" placeholder={line.unit} className={cn('h-11 px-1 text-center text-base font-semibold', !line.units && 'border-destructive')} value={line.quantity} onChange={(event) => change(line.key, { quantity: event.target.value })} onFocus={(event) => event.target.select()} />
                      <Button type="button" variant="outline" size="icon" className="h-11 w-11 shrink-0" aria-label={tr('Plus de {name}', { name: line.name })} onClick={() => step(line, 1)}><Plus className="h-4 w-4" /></Button>
                    </div>
                    <Input aria-label={tr('Prix d\'achat de {name}', { name: line.name })} aria-invalid={line.cents === null} inputMode="decimal" placeholder="0.00" className={cn('h-11 w-28 shrink-0 text-end text-base', line.cents === null && 'border-destructive')} value={line.cost} onChange={(event) => change(line.key, { cost: event.target.value })} onFocus={(event) => event.target.select()} />
                    <span className="w-28 shrink-0 text-end font-semibold tabular-nums">{moneyCents(lineCents({ unitPriceCents: line.cents ?? 0, quantity: line.units ?? 0 }))}</span>
                    <Button type="button" variant="ghost" size="icon" className="h-9 w-9 shrink-0" aria-label={tr('Retirer {name}', { name: line.name })} onClick={() => set({ lines: form.lines.filter((item) => item.key !== line.key) })}><X className="h-4 w-4" /></Button>
                  </div>
                  {batches ? (
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                      <Input aria-label={tr('Lot de {name}', { name: line.name })} placeholder={tr('N° de lot')} maxLength={60} autoComplete="off" className="h-11 w-40" value={line.number} onChange={(event) => change(line.key, { number: event.target.value })} />
                      <label className="flex items-center gap-2">{tr('Périme le')}{' '}<Input aria-label={tr('Péremption de {name}', { name: line.name })} type="date" className="h-11 w-40" value={line.expiresOn} onChange={(event) => change(line.key, { expiresOn: event.target.value })} /></label>
                      <Button type="button" variant="ghost" className="h-11" onClick={() => addBatch(line)}><Plus className="me-1 h-4 w-4" />{' '}{tr('Autre lot')}</Button>
                    </div>
                  ) : null}
                  </div>
                ))}
              </>
            )}
          </div>
        </div>

        <aside data-pg="box" className="space-y-4 rounded-xl border bg-card p-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="delivery-supplier">{tr('Fournisseur')}</Label>
              {newSupplier === null && (stockCreate || supplierCreate) ? <button type="button" className="text-sm font-medium text-primary-text hover:underline" onClick={() => setNewSupplier('')}>{tr('Nouveau')}</button> : null}
            </div>
            {newSupplier === null ? (
              <Select value={form.supplierId} onValueChange={(id) => set({ supplierId: id })}>
                <SelectTrigger id="delivery-supplier" className="w-full data-[size=default]:h-11"><SelectValue placeholder={tr('Choisir')} /></SelectTrigger>
                <SelectContent>{suppliers.map((supplier) => <SelectItem key={supplier.id} value={String(supplier.id)}>{supplier.name}</SelectItem>)}</SelectContent>
              </Select>
            ) : (
              <div className="flex gap-2">
                <Input id="delivery-supplier" autoFocus className="h-11" placeholder={tr('Nom du fournisseur')} maxLength={80} value={newSupplier} onChange={(event) => setNewSupplier(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') addSupplier(); if (event.key === 'Escape') setNewSupplier(null); }} />
                <Button type="button" className="h-11" disabled={!newSupplier.trim()} onClick={addSupplier}>{tr('Ajouter')}</Button>
              </div>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="delivery-reference">{tr('N° de facture')}</Label>
              <Input id="delivery-reference" className="h-11" maxLength={60} placeholder={tr('Facultatif')} value={form.reference} onChange={(event) => set({ reference: event.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="delivery-date">{tr('Reçu le')}</Label>
              <Input id="delivery-date" type="date" className="h-11" max={localDay()} value={form.date} onChange={(event) => set({ date: event.target.value })} />
            </div>
          </div>
          <div className="border-t pt-3">
            <p className="text-sm text-muted-foreground">{tr('Total de la facture')}</p>
            <p className="text-3xl font-bold tabular-nums" data-testid="delivery-total">{moneyCents(totalCents)}</p>
          </div>
          <div className="space-y-2">
            <p className="text-sm font-medium">{tr('Payé au livreur')}</p>
            <div data-pg="tabs" className="grid grid-cols-3 gap-1 rounded-lg border p-1" role="radiogroup" aria-label={tr('Payé au livreur')}>
              {PAY_CHOICES.map(({ id, label }) => (
                <button key={id} type="button" role="radio" aria-checked={form.pay === id} onClick={() => set({ pay: id })} className={cn('h-10 rounded-md text-sm font-medium', form.pay === id ? 'bg-primary text-primary-foreground' : 'hover:bg-muted')}>{label}</button>
              ))}
            </div>
            {form.pay === 'part' ? <Input aria-label={tr('Montant payé ({currency})', { currency })} inputMode="decimal" className="h-11 text-base" placeholder={tr('Montant payé ({currency})', { currency })} value={form.amount} onChange={(event) => set({ amount: event.target.value })} /> : null}
            {form.pay !== 'later' ? <PaymentMethod value={form.method} onChange={(method) => set({ method })} /> : null}
            {paidOk && totalCents > paidCents ? <p className="text-sm text-muted-foreground">{tr('Reste à payer :')}{' '}<strong className="text-foreground">{moneyCents(totalCents - paidCents)}</strong></p> : null}
          </div>
          <Button className="h-12 w-full text-base" disabled={busy || Boolean(missing)} onClick={save}>{tr('Enregistrer la réception')}</Button>
          {missing ? <p className="text-center text-sm text-muted-foreground">{missing}</p> : null}
        </aside>
      </div>
    </div>
  );
}
