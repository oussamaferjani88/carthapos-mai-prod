import { useEffect, useMemo, useState } from 'react';

import { centsFromText, textFromCents } from '../hooks/useMoney';
import { fromDb } from '../lib/dbTime';
import { plainError } from '../lib/loyalty';
import { SearchField } from './PageKit';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { figures, tr, getLocale } from '@/lib/i18n';
import { trSaved } from '@/lib/savedText';

const TYPES = [
  { id: 'product', label: tr('Un produit offert') },
  { id: 'amount', label: tr('Un montant') },
  { id: 'percent', label: tr('Un pourcentage') },
];
const wholeFrom = (text) => (/^\d{1,7}$/.test(String(text).trim()) ? Number(text) : null);

function Field({ id, label, hint, children }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint ? <p className="text-sm text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

/** Saves through `onSave(values)` → { ok, message }; stays open with the reason when refused. */
function useSaving(onSave) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async (values) => {
    setBusy(true);
    setError('');
    try {
      const result = await onSave(values);
      if (!result.ok) setError(result.message);
    } catch (failure) {
      setError(plainError(failure));
    } finally {
      setBusy(false);
    }
  };
  return { error, setError, busy, save };
}

/** A reward: what the customer gets, and what it costs in points. */
export function RewardDialog({ reward, products, currency, onSave, onClose }) {
  const [name, setName] = useState(reward?.name ?? '');
  const [cost, setCost] = useState(reward ? String(reward.cost) : '');
  const [type, setType] = useState(reward?.type ?? 'product');
  const [amount, setAmount] = useState(reward?.type === 'amount' ? textFromCents(reward.value) : '');
  const [percent, setPercent] = useState(reward?.type === 'percent' ? String(reward.value) : '');
  const [productId, setProductId] = useState(reward?.productId ?? null);
  const [query, setQuery] = useState('');
  const { error, setError, busy, save } = useSaving(onSave);
  const product = products.find((candidate) => candidate.id === productId);
  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return products.filter((candidate) => candidate.name.toLowerCase().includes(needle)).slice(0, 50);
  }, [products, query]);
  // A name nobody had to type: « Café offert ».
  const suggested = type === 'product' ? (product ? tr('{name} offert', { name: product.name }) : '') : type === 'percent' ? (percent ? tr('Remise {percent} %', { percent }) : '') : amount ? tr('Remise {amount} {currency}', { amount, currency }) : '';

  const submit = (event) => {
    event.preventDefault();
    const value = type === 'amount' ? centsFromText(amount) : type === 'percent' ? wholeFrom(percent) : 0;
    if (type !== 'product' && !value) { setError(type === 'amount' ? tr('Indiquez le montant offert') : tr('Indiquez un pourcentage entre 1 et 100')); return; }
    save({ id: reward?.id, name: name.trim() || suggested, cost: wholeFrom(cost), type, value, productId: type === 'product' ? Number(productId) : null, active: reward?.active ?? true });
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg" data-testid="reward-dialog">
        <DialogHeader>
          <DialogTitle>{reward ? tr('Modifier la récompense') : tr('Nouvelle récompense')}</DialogTitle>
          <DialogDescription>{tr('La caisse la propose dès que le client a assez de points.')}</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={submit}>
          <div role="radiogroup" aria-label={tr('Ce que le client reçoit')} className="grid grid-cols-3 gap-2">
            {TYPES.map(({ id, label }) => (
              <button key={id} type="button" role="radio" aria-checked={type === id} onClick={() => setType(id)} className={`min-h-12 rounded-lg border px-2 text-sm font-medium ${type === id ? 'border-primary bg-primary-soft text-primary-text' : 'hover:bg-muted'}`}>{label}</button>
            ))}
          </div>
          {type === 'product' ? (
            <Field label={product ? tr('Produit offert : {name}', { name: product.name }) : tr('Produit offert')}>
              <SearchField value={query} onChange={setQuery} placeholder={tr('Chercher un produit…')} className="max-w-none" />
              <ul data-pg="box" className="max-h-44 overflow-y-auto rounded-lg border" data-testid="reward-products">
                {shown.map((candidate) => (
                  <li key={candidate.id}>
                    <button type="button" aria-pressed={candidate.id === productId} onClick={() => setProductId(candidate.id)} className={`flex min-h-11 w-full items-center px-3 text-start text-sm ${candidate.id === productId ? 'bg-primary-soft font-semibold text-primary-text' : 'hover:bg-muted'}`}>{candidate.name}</button>
                  </li>
                ))}
                {shown.length === 0 ? <li className="px-3 py-4 text-sm text-muted-foreground">{tr('Aucun produit')}</li> : null}
              </ul>
            </Field>
          ) : type === 'amount' ? (
            <Field id="reward-amount" label={tr('Montant ({currency})', { currency })}><Input id="reward-amount" inputMode="decimal" className="h-12 text-base" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="5.00" /></Field>
          ) : (
            <Field id="reward-percent" label={tr('Pourcentage du ticket')}><Input id="reward-percent" inputMode="numeric" className="h-12 text-base" value={percent} onChange={(event) => setPercent(event.target.value)} placeholder="10" /></Field>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="reward-cost" label={tr('Coût en points')}><Input id="reward-cost" inputMode="numeric" className="h-12 text-base" value={cost} onChange={(event) => setCost(event.target.value)} placeholder="100" /></Field>
            <Field id="reward-name" label={tr('Nom')}><Input id="reward-name" className="h-12 text-base" maxLength={60} value={name} onChange={(event) => setName(event.target.value)} placeholder={suggested || tr('Café offert')} /></Field>
          </div>
          {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
          <DialogFooter>
            <Button type="button" variant="outline" className="h-12" onClick={onClose}>{tr('Annuler')}</Button>
            <Button type="submit" className="h-12" data-testid="reward-save" disabled={busy}>{tr('Enregistrer')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const KINDS = { earn: tr('Achat'), refund: tr('Retour'), reward: tr('Récompense'), 'reward-back': tr('Récompense rendue'), adjust: tr('Correction') };

/** A customer's points: every movement, and the owner's correction. */
export function PointsDialog({ customer, canAdjust, onSave, onClose }) {
  const [movements, setMovements] = useState(null);
  const [points, setPoints] = useState('');
  const [reason, setReason] = useState('');
  const { error, setError, busy, save } = useSaving(onSave);
  useEffect(() => {
    let alive = true;
    window.electronAPI.posLoyaltyHistory(customer.id).then((result) => { if (alive) setMovements(result.movements || []); }, () => { if (alive) setMovements([]); });
    return () => { alive = false; };
  }, [customer.id, customer.loyalty_points]);
  const move = (sign) => {
    const count = wholeFrom(points);
    if (!count) { setError(tr('Indiquez combien de points')); return; }
    save({ customerId: customer.id, points: sign * count, reason: reason.trim() });
  };
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="flex max-h-[92vh] flex-col sm:max-w-lg" data-testid="points-dialog">
        <DialogHeader>
          <DialogTitle>{customer.name}</DialogTitle>
          <DialogDescription>{tr('Solde : {v} points', { v: customer.loyalty_points || 0 })}</DialogDescription>
        </DialogHeader>
        <ul data-pg="box" className="min-h-0 flex-1 divide-y overflow-y-auto rounded-lg border">
          {(movements || []).map((move_) => (
            <li key={move_.id} className="flex items-center gap-3 px-3 py-2.5 text-sm">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{[KINDS[move_.kind] || move_.kind, trSaved(move_.label)].filter(Boolean).join(' : ')}</span>
                <span className="block truncate text-muted-foreground">{[fromDb(move_.createdAt)?.toLocaleString(getLocale(), { dateStyle: 'short', timeStyle: 'short' }), move_.receiptNumber, move_.user].filter(Boolean).join(', ')}</span>
              </span>
              <span className={`shrink-0 font-semibold tabular-nums ${move_.points > 0 ? 'text-success' : 'text-foreground'}`}>{figures(move_.points > 0 ? `+${move_.points}` : `${move_.points}`)}</span>
            </li>
          ))}
          {movements?.length === 0 ? <li className="px-3 py-8 text-center text-sm text-muted-foreground">{tr('Aucun mouvement de points pour le moment')}</li> : null}
        </ul>
        {canAdjust ? (
          <div className="space-y-3 border-t pt-4">
            <div className="grid grid-cols-[7rem_1fr] gap-2">
              <Input aria-label={tr('Nombre de points')} inputMode="numeric" className="h-11" placeholder={tr('Points')} value={points} onChange={(event) => setPoints(event.target.value)} />
              <Input aria-label={tr('Raison')} className="h-11" maxLength={120} placeholder={tr('Raison (facultatif)')} value={reason} onChange={(event) => setReason(event.target.value)} />
            </div>
            {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" className="h-11" disabled={busy} onClick={() => move(-1)}>{tr('Retirer')}</Button>
              <Button className="h-11" data-testid="points-add" disabled={busy} onClick={() => move(1)}>{tr('Ajouter')}</Button>
            </div>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

/** What a sale earns, and the levels. */
export function LoyaltySettings({ program, currency, readOnly, onSave }) {
  const [points, setPoints] = useState(String(program.points));
  const [spend, setSpend] = useState(textFromCents(program.perCents));
  const [levels, setLevels] = useState(() => program.levels.map((level) => ({ ...level, min: String(level.min) })).reverse());
  const { error, setError, busy, save } = useSaving(onSave);
  const gain = wholeFrom(points);
  const per = centsFromText(spend);
  const example = gain && per ? Math.floor((5000 * gain) / per) : null;
  const change = (index, part) => setLevels((now) => now.map((level, i) => (i === index ? { ...level, ...part } : level)));
  const submit = (event) => {
    event.preventDefault();
    const cleaned = levels.map((level, i) => ({ name: level.name.trim(), min: i === 0 ? 0 : wholeFrom(level.min) }));
    if (!gain || !per) { setError(tr('La règle demande deux nombres plus grands que zéro')); return; }
    if (cleaned.some((level) => !level.name || level.min === null)) { setError(tr('Chaque niveau a un nom et un nombre de points')); return; }
    if (new Set(cleaned.map((level) => level.min)).size < cleaned.length) { setError(tr('Deux niveaux ne peuvent pas commencer au même nombre de points')); return; }
    save({ points: gain, perCents: per, levels: cleaned });
  };
  return (
    <form data-pg="box" className="max-w-2xl space-y-6 rounded-xl border bg-card p-5" onSubmit={submit}>
      <fieldset disabled={readOnly || busy} className="space-y-3">
        <legend className="mb-2 text-base font-semibold">{tr('Ce que le client gagne')}</legend>
        <div className="flex flex-wrap items-center gap-2 text-base">
          <Input aria-label={tr('Points gagnés')} data-testid="rule-points" inputMode="numeric" className="h-11 w-20 text-center" value={points} onChange={(event) => setPoints(event.target.value)} />
          <span>{tr('point(s) pour chaque')}</span>
          <Input aria-label={tr('Montant dépensé')} data-testid="rule-spend" inputMode="decimal" className="h-11 w-24 text-center" value={spend} onChange={(event) => setSpend(event.target.value)} />
          <span>{tr('{currency} dépensés', { currency })}</span>
        </div>
        {example !== null ? <p className="text-sm text-muted-foreground" data-testid="rule-example">{tr('Un ticket de 50 {currency} rapporte {example} point{v}.', { currency, example, v: example > 1 ? 's' : '' })}</p> : null}
      </fieldset>
      <fieldset disabled={readOnly || busy} className="space-y-2">
        <legend className="mb-1 text-base font-semibold">{tr('Les niveaux')}</legend>
        <p className="text-sm text-muted-foreground">{tr('Ils comptent tous les points gagnés : utiliser une récompense ne fait pas descendre un client.')}</p>
        {levels.map((level, index) => (
          <div key={index} className="flex items-center gap-2">
            <Input aria-label={tr('Nom du niveau {v}', { v: index + 1 })} className="h-11 flex-1" maxLength={30} value={level.name} onChange={(event) => change(index, { name: event.target.value })} />
            <span className="text-sm text-muted-foreground">{tr('dès')}</span>
            <Input aria-label={tr('Points du niveau {v}', { v: index + 1 })} inputMode="numeric" className="h-11 w-24 text-center" disabled={index === 0} value={index === 0 ? '0' : level.min} onChange={(event) => change(index, { min: event.target.value })} />
            <span className="w-8 text-sm text-muted-foreground">{tr('pts')}</span>
            <Button type="button" variant="ghost" className="h-11" disabled={index === 0} aria-label={tr('Supprimer le niveau {name}', { name: level.name })} onClick={() => setLevels((now) => now.filter((_, i) => i !== index))}>{tr('Supprimer')}</Button>
          </div>
        ))}
        <Button type="button" variant="outline" className="h-11" onClick={() => setLevels((now) => [...now, { name: '', min: '' }])}>{tr('Ajouter un niveau')}</Button>
      </fieldset>
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      {readOnly ? null : <Button type="submit" className="h-12" data-testid="rule-save" disabled={busy}>{tr('Enregistrer')}</Button>}
    </form>
  );
}
