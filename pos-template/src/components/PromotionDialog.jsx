import { useMemo, useState } from 'react';

import { centsFromText, textFromCents } from '../hooks/useMoney';
import { plainError } from '../lib/loyalty';
import { DAYS, offerText } from '../lib/promotions';
import { SearchField } from './PageKit';
import { Button } from './ui/button';
import { Checkbox } from './ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { tr } from '@/lib/i18n';

/** What the owner chooses first. `kind` alone does not tell « 3 pour 2 » from « le 2e à −50 % ». */
const OFFERS = [
  { id: 'percent', kind: 'percent', label: tr('Remise en %'), example: tr('20 % sur les boissons') },
  { id: 'amount', kind: 'amount', label: tr('Remise en montant'), example: tr('5.00 de moins par article') },
  { id: 'free', kind: 'bundle', label: tr('Articles offerts'), example: tr('3 pour le prix de 2') },
  { id: 'second', kind: 'bundle', label: tr('Le 2e moins cher'), example: tr('Le 2e à −50 %') },
  { id: 'lot', kind: 'lot', label: tr('Lot à prix fixe'), example: tr('3 pour 10.00') },
  { id: 'ticket', kind: 'ticket_percent', label: tr('Sur le ticket'), example: tr('10 % dès 50.00') },
];
const offerOf = (promotion) => {
  if (!promotion) return 'percent';
  if (promotion.kind.startsWith('ticket_')) return 'ticket';
  if (promotion.kind === 'bundle') return promotion.value === 100 ? 'free' : 'second';
  return promotion.kind;
};
const SCOPES = [{ id: 'all', label: tr('Tout le magasin') }, { id: 'family', label: tr('Des familles') }, { id: 'product', label: tr('Des produits') }];
const LISTED = 60;
const wholeFrom = (text) => (/^\d{1,6}$/.test(String(text).trim()) ? Number(text) : null);

function Field({ id, label, hint, children }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint ? <p className="text-sm text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

/** Buttons of which one is chosen. */
function Choices({ label, options, value, onChange, className }) {
  return (
    <div role="radiogroup" aria-label={label} className={`grid gap-2 ${className}`}>
      {options.map(({ id, label: text, example }) => (
        <button key={id} type="button" role="radio" aria-checked={value === id} data-testid={`choice-${id}`} onClick={() => onChange(id)} className={`min-h-12 rounded-lg border px-3 py-2 text-start text-sm ${value === id ? 'border-primary bg-primary-soft text-primary-text' : 'hover:bg-muted'}`}>
          <span className="block font-semibold">{text}</span>
          {example ? <span className={`block ${value === id ? '' : 'text-muted-foreground'}`}>{example}</span> : null}
        </button>
      ))}
    </div>
  );
}

/**
 * A promotion: what it gives, on what, and when. `onSave(values)` → { ok, message }.
 * `products`: the items (a size follows its item), `families`: their names.
 */
export default function PromotionDialog({ promotion, products, families, currency, money, onSave, onClose }) {
  const [offer, setOffer] = useState(offerOf(promotion));
  const [name, setName] = useState(promotion?.name ?? '');
  const [percent, setPercent] = useState(['percent', 'bundle', 'ticket_percent'].includes(promotion?.kind) ? String(promotion.value) : '');
  const [amount, setAmount] = useState(['amount', 'lot', 'ticket_amount'].includes(promotion?.kind) ? textFromCents(promotion.value) : '');
  const [inMoney, setInMoney] = useState(promotion?.kind === 'ticket_amount');
  const [buy, setBuy] = useState(promotion?.buy ? String(promotion.buy) : '');
  const [free, setFree] = useState(promotion?.free ? String(promotion.free) : '1');
  const [minimum, setMinimum] = useState(textFromCents(promotion?.minCents));
  const [scope, setScope] = useState(promotion?.scope ?? 'all');
  const [targets, setTargets] = useState(promotion?.targets ?? []);
  const [query, setQuery] = useState('');
  const [when, setWhen] = useState({ startsOn: promotion?.startsOn ?? '', endsOn: promotion?.endsOn ?? '', fromTime: promotion?.fromTime ?? '', toTime: promotion?.toTime ?? '' });
  const [days, setDays] = useState(promotion?.days ?? []);
  const [withCode, setWithCode] = useState(Boolean(promotion?.code));
  const [code, setCode] = useState(promotion?.code ?? '');
  const [maxUses, setMaxUses] = useState(promotion?.maxUses ? String(promotion.maxUses) : '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const kind = offer === 'ticket' ? (inMoney ? 'ticket_amount' : 'ticket_percent') : OFFERS.find((one) => one.id === offer).kind;
  const usesMoney = ['amount', 'lot', 'ticket_amount'].includes(kind);
  const isBundle = kind === 'bundle';
  const onTicket = offer === 'ticket';
  const draft = {
    kind,
    value: offer === 'free' ? 100 : usesMoney ? centsFromText(amount) : wholeFrom(percent),
    buy: wholeFrom(buy) ?? (offer === 'second' ? 2 : null),
    free: offer === 'free' ? wholeFrom(free) : 1,
    minCents: centsFromText(minimum),
  };
  const ready = draft.value > 0 && (!(isBundle || kind === 'lot') || (draft.buy >= 2 && (!isBundle || draft.free < draft.buy)));
  const suggested = ready ? offerText(draft, money) : '';

  const pickScope = (next) => { setScope(next); setTargets([]); setQuery(''); };
  const choices = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const all = scope === 'family' ? families.map((family) => ({ id: family, name: family })) : products.map((product) => ({ id: String(product.id), name: product.name, detail: product.category }));
    return all.filter((one) => one.name.toLowerCase().includes(needle));
  }, [families, products, query, scope]);
  const toggle = (id) => setTargets((now) => (now.includes(id) ? now.filter((other) => other !== id) : [...now, id]));

  const submit = async (event) => {
    event.preventDefault();
    if (withCode && !code.trim()) { setError(tr('Écrivez le code à donner au client')); return; }
    if (withCode && maxUses.trim() && !wholeFrom(maxUses)) { setError(tr('Le nombre d\'utilisations est un nombre entier')); return; }
    setBusy(true);
    setError('');
    try {
      const result = await onSave({
        id: promotion?.id, name: name.trim() || suggested, ...draft, free: isBundle ? draft.free : 0, minCents: onTicket ? draft.minCents : 0,
        scope: onTicket ? 'all' : scope, targets, ...when, days, code: withCode ? code : '', maxUses: withCode ? wholeFrom(maxUses) : null, active: promotion?.active ?? true,
      });
      if (!result.ok) setError(result.message);
    } catch (failure) {
      setError(plainError(failure));
    } finally {
      setBusy(false);
    }
  };
  const input = (id, value, set, props) => <Input id={id} className="h-12 text-base" value={value} onChange={(event) => set(event.target.value)} {...props} />;

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl" data-testid="promotion-dialog">
        <DialogHeader>
          <DialogTitle>{promotion ? tr('Modifier la promotion') : tr('Nouvelle promotion')}</DialogTitle>
          <DialogDescription>{tr('La caisse l\'applique toute seule, sur les articles et aux heures que vous choisissez.')}</DialogDescription>
        </DialogHeader>
        <form className="space-y-5" onSubmit={submit}>
          <Choices label={tr('Type de promotion')} options={OFFERS} value={offer} onChange={setOffer} className="grid-cols-2 sm:grid-cols-3" />

          {onTicket ? <Choices label={tr('Remise du ticket')} options={[{ id: 'percent-off', label: tr('En pourcentage') }, { id: 'money-off', label: tr('En montant') }]} value={inMoney ? 'money-off' : 'percent-off'} onChange={(id) => setInMoney(id === 'money-off')} className="grid-cols-2" /> : null}
          <div className="grid gap-4 sm:grid-cols-2">
            {offer === 'free' || offer === 'lot' ? <Field id="promo-buy" label={tr('Nombre d\'articles à prendre')}>{input('promo-buy', buy, setBuy, { inputMode: 'numeric', placeholder: '3' })}</Field> : null}
            {offer === 'free' ? <Field id="promo-free" label={tr('Dont offerts (les moins chers)')}>{input('promo-free', free, setFree, { inputMode: 'numeric', placeholder: '1' })}</Field> : null}
            {usesMoney ? <Field id="promo-amount" label={offer === 'lot' ? tr('Prix du lot ({currency})', { currency }) : onTicket ? tr('Remise ({currency})', { currency }) : tr('Remise par article ({currency})', { currency })}>{input('promo-amount', amount, setAmount, { inputMode: 'decimal', placeholder: '5.00' })}</Field>
              : offer !== 'free' ? <Field id="promo-percent" label={offer === 'second' ? tr('Remise sur le 2e article (%)') : tr('Remise (%)')}>{input('promo-percent', percent, setPercent, { inputMode: 'numeric', placeholder: offer === 'second' ? '50' : '20' })}</Field> : null}
            {onTicket ? <Field id="promo-minimum" label={tr('Dès un ticket de ({currency})', { currency })} hint={tr('Vide : tous les tickets.')}>{input('promo-minimum', minimum, setMinimum, { inputMode: 'decimal', placeholder: '50.00' })}</Field> : null}
          </div>
          {kind === 'lot' || isBundle ? <p className="text-sm text-muted-foreground">{tr('Le client peut mélanger les articles choisis ci-dessous. Les produits vendus au poids et les suppléments n\'entrent pas dans un lot.')}</p> : null}

          {onTicket ? null : (
            <div className="space-y-2">
              <Label>{tr('Sur quoi')}</Label>
              <Choices label={tr('Sur quoi')} options={SCOPES} value={scope} onChange={pickScope} className="grid-cols-3" />
              {scope === 'all' ? null : (
                <>
                  {scope === 'product' || families.length > 12 ? <SearchField value={query} onChange={setQuery} placeholder={scope === 'family' ? tr('Chercher une famille…') : tr('Chercher un produit…')} className="max-w-none" /> : null}
                  <ul className="max-h-52 overflow-y-auto rounded-lg border" data-testid="promotion-targets">
                    {choices.slice(0, LISTED).map((one) => (
                      <li key={one.id}>
                        <label className="flex min-h-11 cursor-pointer items-center gap-3 px-3 text-sm hover:bg-muted">
                          <Checkbox checked={targets.includes(one.id)} onCheckedChange={() => toggle(one.id)} />
                          <span className="min-w-0 flex-1 truncate">{one.name}</span>
                          {one.detail ? <span className="truncate text-muted-foreground">{one.detail}</span> : null}
                        </label>
                      </li>
                    ))}
                    {choices.length === 0 ? <li className="px-3 py-4 text-sm text-muted-foreground">{tr('Rien à ce nom')}</li> : null}
                    {choices.length > LISTED ? <li className="border-t px-3 py-2 text-sm text-muted-foreground">{tr('Cherchez un nom pour voir les autres.')}</li> : null}
                  </ul>
                  <p className="text-sm text-muted-foreground">{targets.length === 0 ? tr('Rien de choisi') : scope === 'family' ? tr('{length} famille{v}', { length: targets.length, v: targets.length > 1 ? 's' : '' }) : tr('{length} produit{v}, toutes les tailles comprises', { length: targets.length, v: targets.length > 1 ? 's' : '' })}</p>
                </>
              )}
            </div>
          )}

          <div className="space-y-2">
            <Label>{tr('Quand (vide : tout le temps)')}</Label>
            <div className="flex flex-wrap gap-2" role="group" aria-label={tr('Jours')}>
              {DAYS.map((label, index) => {
                const on = days.includes(index + 1);
                return <button key={label} type="button" aria-pressed={on} onClick={() => setDays((now) => (on ? now.filter((day) => day !== index + 1) : [...now, index + 1].sort()))} className={`h-11 min-w-14 rounded-lg border px-3 text-sm font-medium ${on ? 'border-primary bg-primary-soft text-primary-text' : 'hover:bg-muted'}`}>{label}</button>;
              })}
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[['startsOn', tr('Du'), 'date'], ['endsOn', tr('Au'), 'date'], ['fromTime', tr('De'), 'time'], ['toTime', 'À', 'time']].map(([key, label, type]) => (
                <Field key={key} id={`promo-${key}`} label={label}>{input(`promo-${key}`, when[key], (value) => setWhen((now) => ({ ...now, [key]: value })), { type })}</Field>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium"><Checkbox data-testid="promotion-with-code" checked={withCode} onCheckedChange={(on) => setWithCode(on === true)} />{' '}{tr('Seulement avec un code promo')}</label>
            {withCode ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field id="promo-code" label={tr('Code à donner au client')}>{input('promo-code', code, setCode, { maxLength: 40, placeholder: 'BIENVENUE', autoComplete: 'off' })}</Field>
                <Field id="promo-uses" label={tr('Utilisations au total')} hint={tr('Vide : sans limite.')}>{input('promo-uses', maxUses, setMaxUses, { inputMode: 'numeric', placeholder: '100' })}</Field>
              </div>
            ) : null}
          </div>

          <Field id="promo-name" label={tr('Nom, imprimé sur le ticket')}>{input('promo-name', name, setName, { maxLength: 60, placeholder: suggested || tr('Heure creuse') })}</Field>
          {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
          <DialogFooter>
            <Button type="button" variant="outline" className="h-12" onClick={onClose}>{tr('Annuler')}</Button>
            <Button type="submit" className="h-12" data-testid="promotion-save" disabled={busy}>{tr('Enregistrer')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
