import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Banknote, CheckCircle, CreditCard, Minus, Plus, Printer, Search, Wallet } from 'lucide-react';

import { Button } from './ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { Input } from './ui/input';
import { REFUND_REASONS, SALE_REFUNDED, refundCents } from '../lib/refund';
import { formatReceiptMoney, printSaleReceipt, settingOn } from '../lib/receiptPrint';
import { getCurrencySymbol } from '../utils/currency';
import { articlesOf, quantityText } from '../lib/units';
import { figures, tr } from '@/lib/i18n';

const METHODS = [
  { id: 'cash', label: tr('Espèces'), icon: <Banknote className="me-2 h-4 w-4" /> },
  { id: 'card', label: tr('Carte'), icon: <CreditCard className="me-2 h-4 w-4" /> },
  { id: 'other', label: tr('Autre'), icon: <Wallet className="me-2 h-4 w-4" /> },
];
const GIVE_BACK = { cash: tr('Rendez au client'), card: tr('À rembourser sur la carte du client'), other: tr('À rembourser au client') };
const plain = (error) => String(error?.message || error).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');

/**
 * A return, in three steps: find the ticket, choose what comes back, give the money.
 * Amounts, stock and the till are the main process's (electron/sales/refundSale.cjs); this
 * window sends quantities and the total the cashier saw.
 */
export default function RefundDialog({ config, query: initialQuery = '', onClose, api = window.electronAPI, print = printSaleReceipt }) {
  const locale = config?.layout?.document?.tokens?.locale ?? {};
  const currency = getCurrencySymbol(locale.currency || config?.theme?.currency || 'TND');
  const currencyPosition = locale.currencyPosition || config?.theme?.currencyPosition || 'after';
  const money = (cents) => figures(formatReceiptMoney(cents, currency, currencyPosition));

  const [query, setQuery] = useState(initialQuery);
  const [found, setFound] = useState(null);
  const [sale, setSale] = useState(null);
  const [picked, setPicked] = useState({});
  const [restock, setRestock] = useState({});
  const [method, setMethod] = useState('cash');
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState(null);
  const direct = useRef(initialQuery);

  const pick = useCallback(async (saleId) => {
    setError('');
    try {
      const result = await api.posRefundSale(saleId);
      if (!result.ok) { setError(result.message); return; }
      setSale(result);
      setPicked({});
      setRestock(Object.fromEntries(result.lines.map((line) => [line.itemId, line.restockByDefault])));
      setMethod(result.method);
      setReason('');
      setNote('');
    } catch (failure) {
      setError(plain(failure));
    }
  }, [api]);

  useEffect(() => {
    let stale = false;
    const timer = setTimeout(async () => {
      try {
        const sales = await api.posRefundSearch(query);
        if (stale) return;
        setFound(sales);
        // Opened on one ticket (history, report): straight to it.
        if (direct.current && query === direct.current) {
          const one = sales.find((candidate) => candidate.receiptNumber === direct.current);
          direct.current = '';
          if (one) pick(one.saleId);
        }
      } catch (failure) {
        if (!stale) { setFound([]); setError(plain(failure)); }
      }
    }, query === initialQuery ? 0 : 200);
    return () => { stale = true; clearTimeout(timer); };
  }, [api, initialQuery, pick, query]);

  const quantityOf = (line) => picked[line.itemId] || 0;
  const setQuantity = (line, quantity) => setPicked((now) => ({ ...now, [line.itemId]: Math.max(0, Math.min(line.remaining, quantity)) }));
  const totalCents = useMemo(
    () => (sale ? sale.lines.reduce((sum, line) => sum + (picked[line.itemId] ? refundCents(line, picked[line.itemId]) : 0), 0) : 0),
    [picked, sale]);
  const count = sale ? sale.lines.reduce((sum, line) => sum + articlesOf(quantityOf(line), line.unit), 0) : 0;
  const open = sale ? sale.lines.filter((line) => line.remaining > 0) : [];
  const everything = open.length > 0 && open.every((line) => quantityOf(line) === line.remaining);
  let missing = '';
  if (!sale?.registerOpen) missing = tr('Ouvrez la caisse avant de rendre de l\'argent.');
  else if (count === 0) missing = tr('Choisissez ce que le client rend.');
  else if (!reason) missing = tr('Choisissez la raison du retour.');

  const printReceipt = (result) => Promise.resolve(print(api, result, { currency, currencyPosition })).catch((failure) => setError(tr('Le ticket n\'est pas sorti : {failure}', { failure: plain(failure) })));

  /** The shop's own print and drawer settings, as after a sale; they never undo the return. */
  const afterRefund = async (result) => {
    const settings = (await api.getAllSettings?.()) || {};
    if (settingOn(settings.printReceipts, config?.layout?.document?.tokens?.receipt?.printAuto === true)) printReceipt(result);
    if (result.method === 'cash' && settingOn(settings.cashDrawerEnabled, false) && settingOn(settings.cashDrawerAutoOpen, true)) {
      const drawer = await api.openCashDrawer?.().catch(() => ({ success: false }));
      if (drawer?.success === false) setError(tr('Le tiroir-caisse ne s\'est pas ouvert.'));
    }
  };

  const confirm = async () => {
    if (missing || busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await api.posRefund({
        saleId: sale.saleId,
        lines: sale.lines.filter((line) => quantityOf(line) > 0).map((line) => ({ itemId: line.itemId, quantity: quantityOf(line), restock: Boolean(restock[line.itemId]) })),
        method,
        reason,
        note,
        expectedTotalCents: totalCents,
      });
      if (!result.ok) { setError(result.message); return; }
      setReceipt(result.receipt);
      window.dispatchEvent(new CustomEvent(SALE_REFUNDED, { detail: { saleId: result.receipt.saleId } }));
      afterRefund(result.receipt).catch((failure) => console.warn('After return:', failure));
    } catch (failure) {
      setError(plain(failure));
    } finally {
      setBusy(false);
    }
  };

  const problem = error && <p role="alert" data-testid="refund-error" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>;
  const short = sale?.registerOpen && method === 'cash' && totalCents > sale.drawerCents;

  const doneStep = () => (
    <>
      <DialogHeader>
        <DialogTitle>{tr('Retour enregistré')}</DialogTitle>
        <DialogDescription>{tr('{receiptNumber}, pour le ticket {refundOf}', { receiptNumber: receipt.receiptNumber, refundOf: receipt.refundOf })}</DialogDescription>
      </DialogHeader>
      <div className="flex flex-col items-center gap-2 rounded-xl bg-muted/50 px-4 py-8 text-center">
        <CheckCircle className="h-10 w-10 text-success" />
        <p className="text-muted-foreground">{GIVE_BACK[receipt.method]}</p>
        <p className="text-4xl font-bold tabular-nums" data-testid="refund-given">{money(receipt.totalCents)}</p>
      </div>
      {problem}
      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" className="h-12" onClick={() => printReceipt(receipt)}><Printer className="me-2 h-4 w-4" />{' '}{tr('Imprimer')}</Button>
        <Button className="h-12" data-testid="refund-done" onClick={onClose}>{tr('Terminé')}</Button>
      </div>
    </>
  );

  const lineRow = (line) => {
    const quantity = quantityOf(line);
    return (
      <li key={line.itemId} data-testid="refund-line" className={`px-3 py-2.5 ${line.remaining === 0 ? 'opacity-55' : ''}`}>
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium">{line.name}</p>
            <p className="text-sm text-muted-foreground">
              {tr('{v} pour {v2}{v3}', { v: quantityText(line.quantity, line.unit), v2: money(line.paidCents), v3: line.returned > 0 ? tr(', {v} déjà rendu{v2}', { v: quantityText(line.returned, line.unit), v2: line.returned > 1 ? 's' : '' }) : '' })}
            </p>
          </div>
          {line.remaining > 0 && (
            <div className="flex items-center gap-1">
              <Button variant="outline" size="icon" className="h-11 w-11" aria-label={tr('Un {name} de moins', { name: line.name })} disabled={quantity === 0} onClick={() => setQuantity(line, line.unit ? 0 : quantity - 1)}><Minus className="h-4 w-4" /></Button>
              <span className={`text-center text-lg font-semibold tabular-nums ${line.unit ? 'min-w-20' : 'w-9'}`} data-testid="refund-quantity">{quantityText(quantity, line.unit)}</span>
              <Button variant="outline" size="icon" className="h-11 w-11" aria-label={tr('Un {name} de plus', { name: line.name })} disabled={quantity === line.remaining} onClick={() => setQuantity(line, line.unit ? line.remaining : quantity + 1)}><Plus className="h-4 w-4" /></Button>
            </div>
          )}
        </div>
        {quantity > 0 && line.managesStock && (
          <label className="mt-1 flex min-h-9 items-center gap-2 text-sm">
            <input type="checkbox" className="h-5 w-5 accent-primary" checked={Boolean(restock[line.itemId])} onChange={(event) => setRestock((now) => ({ ...now, [line.itemId]: event.target.checked }))} />
            {tr('Remettre en stock')}
          </label>
        )}
      </li>
    );
  };

  const saleStep = () => (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <Button variant="ghost" size="icon" className="-ms-2 h-9 w-9" aria-label={tr('Choisir un autre ticket')} onClick={() => { setSale(null); setError(''); }}><ArrowLeft className="h-5 w-5" /></Button>
          {tr('Ticket {receiptNumber}', { receiptNumber: sale.receiptNumber })}
        </DialogTitle>
        <DialogDescription>{[sale.time, sale.cashier, tr('payé {v}', { v: money(sale.totalCents) })].filter(Boolean).join(' · ')}</DialogDescription>
      </DialogHeader>
      {open.length === 0 ? (
        <p className="rounded-lg bg-muted/50 px-4 py-6 text-center text-muted-foreground">{tr('Tout ce ticket a déjà été rendu.')}</p>
      ) : (
        <>
          <div className="-mx-2 min-h-0 flex-1 space-y-4 overflow-y-auto px-2">
            <section>
              <div className="mb-2 flex items-center justify-between">
                <h3 className="font-semibold">{tr('Que rend le client ?')}</h3>
                <Button variant="outline" className="h-10" data-testid="refund-all" onClick={() => setPicked(everything ? {} : Object.fromEntries(open.map((line) => [line.itemId, line.remaining])))}>{everything ? tr('Tout enlever') : tr('Tout rendre')}</Button>
              </div>
              <ul className="divide-y rounded-xl border">{sale.lines.map(lineRow)}</ul>
            </section>
            <section>
              <h3 className="mb-2 font-semibold">{tr('Pourquoi ?')}</h3>
              <div className="flex flex-wrap gap-2" role="group" aria-label={tr('Raison du retour')}>
                {REFUND_REASONS.map(({ id, label }) => (
                  <Button key={id} variant={reason === id ? 'default' : 'outline'} className="h-10" aria-pressed={reason === id} onClick={() => setReason(id)}>{label}</Button>
                ))}
              </div>
              {reason === 'other' && <Input className="mt-2 h-11" value={note} maxLength={300} placeholder={tr('Précisez (facultatif)')} onChange={(event) => setNote(event.target.value)} />}
            </section>
            <section>
              <h3 className="mb-2 font-semibold">{tr('Rembourser en')}</h3>
              <div className="grid grid-cols-3 gap-2" role="group" aria-label={tr('Moyen de remboursement')}>
                {METHODS.map(({ id, label, icon }) => (
                  <Button key={id} variant={method === id ? 'default' : 'outline'} className="h-11" aria-pressed={method === id} onClick={() => setMethod(id)}>{icon}{label}</Button>
                ))}
              </div>
              {short && <p className="mt-2 text-sm text-warning" data-testid="refund-short">{tr('Il n\'y a que {v} dans le tiroir d\'après la caisse.', { v: money(sale.drawerCents) })}</p>}
            </section>
          </div>
          {problem}
          <div className="border-t pt-4">
            <Button className="h-14 w-full text-lg" data-testid="refund-confirm" disabled={Boolean(missing) || busy} onClick={confirm}>{tr('Rembourser {totalCents}', { totalCents: money(totalCents) })}</Button>
            {missing && <p className="mt-2 text-center text-sm text-muted-foreground" data-testid="refund-missing">{missing}</p>}
          </div>
        </>
      )}
    </>
  );

  const findStep = () => (
    <>
      <DialogHeader>
        <DialogTitle>{tr('Retour client')}</DialogTitle>
        <DialogDescription>{tr('Trouvez le ticket à rembourser.')}</DialogDescription>
      </DialogHeader>
      <div className="relative">
        <Search className="pointer-events-none absolute start-3 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
        <Input autoFocus data-testid="refund-search" className="h-12 ps-10 text-base" value={query} placeholder={tr('Numéro du ticket, produit ou client')} onChange={(event) => { setError(''); setQuery(event.target.value); }} />
      </div>
      {problem}
      <ul className="-mx-2 min-h-0 flex-1 overflow-y-auto px-2">
        {found?.map((row) => (
          <li key={row.saleId} className="border-b last:border-0">
            <button type="button" data-testid="refund-ticket" disabled={row.returned === 'all'} onClick={() => pick(row.saleId)} className="flex w-full items-center gap-3 rounded-lg px-2 py-3 text-start hover:bg-muted/60 disabled:opacity-55">
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline gap-2">
                  <span className="font-semibold">{row.receiptNumber}</span>
                  <span className="text-sm text-muted-foreground">{[row.day, row.time].filter(Boolean).join(' ')}</span>
                  {row.returned !== 'none' && <span className="rounded-full bg-muted px-2 text-xs font-medium">{row.returned === 'all' ? tr('Rendu') : tr('Rendu en partie')}</span>}
                </span>
                <span className="block truncate text-sm text-muted-foreground">{row.content}</span>
              </span>
              <span className="font-semibold tabular-nums">{money(row.totalCents)}</span>
            </button>
          </li>
        ))}
        {found?.length === 0 && <li className="py-8 text-center text-muted-foreground">{query.trim() ? tr('Aucun ticket ne correspond.') : tr('Aucune vente pour le moment.')}</li>}
      </ul>
    </>
  );

  return (
    <>
      <div className="fixed inset-0 z-50 bg-black/50" aria-hidden="true" />
      <Dialog open onOpenChange={(next) => { if (!next && !busy) onClose(); }}>
        <DialogContent data-testid="refund-dialog" className="flex max-h-[92vh] flex-col gap-4 sm:max-w-xl">
          {receipt ? doneStep() : sale ? saleStep() : findStep()}
        </DialogContent>
      </Dialog>
    </>
  );
}
