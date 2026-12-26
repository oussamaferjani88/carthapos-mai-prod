import { useEffect, useState } from 'react';
import { toast } from 'sonner';

import { centsFromText, textFromCents, useMoney } from '../hooks/useMoney';
import { PAYMENT_METHODS, reasonOf } from '../lib/stockWork';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { tr } from '@/lib/i18n';

/** How the money left: the same choices everywhere. */
export function PaymentMethod({ value, onChange }) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="w-full data-[size=default]:h-11" aria-label={tr('Moyen de paiement')}><SelectValue /></SelectTrigger>
      <SelectContent>{PAYMENT_METHODS.map(({ id, label }) => <SelectItem key={id} value={id}>{label}</SelectItem>)}</SelectContent>
    </Select>
  );
}

/**
 * Pays a supplier what is owed, all or part of it.
 * @param {{ debt: { supplierId: number, supplierName: string, purchaseId?: number, dueCents: number } | null }} props
 */
export default function PaySupplierDialog({ debt, onPaid, onClose }) {
  const { moneyCents, currency } = useMoney();
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('cash');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (debt) setAmount(textFromCents(debt.dueCents)); }, [debt]);

  const cents = centsFromText(amount);
  const tooMuch = debt && cents > debt.dueCents;
  const pay = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      const result = await window.electronAPI.posSupplierPay({ supplierId: debt.supplierId, purchaseId: debt.purchaseId, amountCents: cents, method });
      if (!result.ok) { toast.error(result.message); return; }
      toast.success(tr('{cents} payés à {supplierName}', { cents: moneyCents(cents), supplierName: debt.supplierName }));
      onPaid();
    } catch (error) {
      toast.error(tr('Paiement non enregistré'), { description: reasonOf(error) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={Boolean(debt)} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="sm:max-w-md" data-testid="pay-supplier">
        <DialogHeader>
          <DialogTitle>{tr('Payer {supplierName}', { supplierName: debt?.supplierName })}</DialogTitle>
          <DialogDescription>{tr('Reste à payer : {v}', { v: moneyCents(debt?.dueCents ?? 0) })}</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={pay}>
          <div className="space-y-1.5">
            <Label htmlFor="pay-amount">{tr('Montant ({currency})', { currency })}</Label>
            <Input id="pay-amount" className="h-12 text-lg font-semibold" inputMode="decimal" autoFocus value={amount} onChange={(event) => setAmount(event.target.value)} />
            {tooMuch ? <p className="text-sm text-destructive">{tr('Le montant dépasse ce qui est dû.')}</p> : null}
          </div>
          <PaymentMethod value={method} onChange={setMethod} />
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="outline" className="h-12" onClick={onClose}>{tr('Annuler')}</Button>
            <Button type="submit" className="h-12" disabled={busy || !cents || tooMuch}>{tr('Enregistrer le paiement')}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
