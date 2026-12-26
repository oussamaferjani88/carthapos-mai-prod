import { useEffect, useState } from 'react';

import { plainError } from '../lib/loyalty';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { Input } from './ui/input';
import { tr } from '@/lib/i18n';

/** The customer's code, typed or scanned. `onCode(code)` → { ok, message }. */
export default function CouponDialog({ open, onCode, onClose }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setCode(''); setError(''); } }, [open]);
  const submit = async (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (!code.trim()) { setError(tr('Tapez le code du client')); return; }
    setBusy(true);
    try {
      const result = await onCode(code);
      if (!result.ok) setError(result.message);
    } catch (failure) {
      setError(plainError(failure));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent className="sm:max-w-sm" data-testid="coupon-dialog">
        <DialogHeader>
          <DialogTitle>{tr('Code promo')}</DialogTitle>
          <DialogDescription>{tr('Tapez le code du client, ou passez-le au lecteur.')}</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={submit}>
          <Input aria-label={tr('Code promo')} data-testid="coupon-code" autoFocus autoComplete="off" maxLength={40} className="h-14 text-center text-xl font-semibold uppercase" value={code} onChange={(event) => { setCode(event.target.value); setError(''); }} />
          {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="outline" className="h-12" onClick={onClose}>{tr('Annuler')}</Button>
            <Button type="submit" className="h-12" data-testid="coupon-use" disabled={busy}>{tr('Utiliser')}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
