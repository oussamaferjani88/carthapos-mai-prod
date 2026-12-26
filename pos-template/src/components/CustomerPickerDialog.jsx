import { useEffect, useRef, useState } from 'react';
import { UserPlus } from 'lucide-react';

import { plainError } from '../lib/loyalty';
import { SearchField } from './PageKit';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { tr } from '@/lib/i18n';

/** What was typed in the search is the new customer's phone, or their name. */
const draftFrom = (query) => (/^[\d\s+().-]+$/.test(query.trim()) ? { name: '', phone: query.trim() } : { name: query.trim(), phone: '' });

/** Who the ticket is for: found by name or phone in one touch, or added without leaving the sale. */
export default function CustomerPickerDialog({ open, api, loyalty, hint, onPick, onClose }) {
  const [query, setQuery] = useState('');
  const [found, setFound] = useState(null); // null: loading
  const [adding, setAdding] = useState(null); // { name, phone }
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const asked = useRef(0);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setAdding(null);
    setError('');
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const turn = ++asked.current;
    const timer = setTimeout(async () => {
      try {
        const customers = await api.posSaleCustomers(query);
        if (turn === asked.current) { setFound(customers); setError(''); }
      } catch (failure) {
        if (turn === asked.current) { setFound([]); setError(plainError(failure)); }
      }
    }, query ? 150 : 0);
    return () => clearTimeout(timer);
  }, [api, open, query]);

  if (!open) return null;

  const create = async (event) => {
    event.preventDefault();
    event.stopPropagation();
    setBusy(true);
    setError('');
    try {
      const { id } = await api.addCustomer({ name: adding.name.trim(), phone: adding.phone.trim() });
      onPick({ id, name: adding.name.trim(), phone: adding.phone.trim(), address: '', points: 0 });
    } catch (failure) {
      setError(plainError(failure));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent className="flex max-h-[92vh] flex-col gap-4 sm:max-w-lg" data-testid="customer-picker">
        <DialogHeader>
          <DialogTitle className="text-xl">{adding ? tr('Nouveau client') : tr('Choisir un client')}</DialogTitle>
          <DialogDescription>{adding ? tr('Le nom suffit. Le téléphone aide à le retrouver la prochaine fois.') : hint ? hint : loyalty ? tr('La vente lui rapporte des points.') : tr('La vente est gardée dans sa fiche.')}</DialogDescription>
        </DialogHeader>
        {adding ? (
          <form className="space-y-4" onSubmit={create}>
            {[['name', tr('Nom'), {}], ['phone', tr('Téléphone'), { inputMode: 'tel' }]].map(([id, label, props]) => (
              <div key={id} className="space-y-1.5">
                <Label htmlFor={`new-customer-${id}`}>{label}</Label>
                <Input id={`new-customer-${id}`} className="h-12 text-base" maxLength={80} autoFocus={id === (adding.name ? 'phone' : 'name')} value={adding[id]} onChange={(event) => setAdding((now) => ({ ...now, [id]: event.target.value }))} {...props} />
              </div>
            ))}
            {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
            <div className="grid grid-cols-2 gap-2">
              <Button type="button" variant="outline" className="h-12" onClick={() => { setAdding(null); setError(''); }}>{tr('Retour')}</Button>
              <Button type="submit" className="h-12" data-testid="customer-create" disabled={busy || !adding.name.trim()}>{tr('Ajouter et choisir')}</Button>
            </div>
          </form>
        ) : (
          <>
            {/* The first field of a dialog takes the focus: typing finds the customer at once. */}
            <div className="flex" onKeyDown={(event) => { if (event.key === 'Enter' && found?.length === 1) { event.preventDefault(); onPick(found[0]); } }}>
              <SearchField value={query} onChange={setQuery} placeholder={tr('Nom ou téléphone')} className="max-w-none" />
            </div>
            <ul className="-mx-2 min-h-[12rem] flex-1 space-y-1 overflow-y-auto px-2">
              {(found || []).map((customer) => (
                <li key={customer.id}>
                  <button type="button" data-testid={`customer-${customer.id}`} onClick={() => onPick(customer)} className="flex min-h-14 w-full items-center gap-3 rounded-lg border bg-card px-4 py-2 text-start transition-colors hover:border-primary hover:bg-primary-soft">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-base font-semibold">{customer.name}</span>
                      {customer.phone ? <span className="block text-sm text-muted-foreground"><bdi dir="ltr">{customer.phone}</bdi></span> : null}
                    </span>
                    {loyalty ? <span className="shrink-0 text-sm font-medium tabular-nums">{tr('{points} pts', { points: customer.points })}</span> : null}
                  </button>
                </li>
              ))}
              {found?.length === 0 && !error ? <li className="py-8 text-center text-muted-foreground">{query ? tr('Personne pour « {query} »', { query }) : tr('Aucun client pour le moment')}</li> : null}
              {error ? <li role="alert" className="py-8 text-center text-destructive">{error}</li> : null}
            </ul>
            <Button variant="outline" className="h-12" data-testid="customer-new" onClick={() => { setError(''); setAdding(draftFrom(query)); }}><UserPlus className="me-2 h-4 w-4" />{' '}{tr('Nouveau client')}</Button>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
