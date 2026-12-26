import { useEffect, useState } from 'react';
import { Delete, Scale } from 'lucide-react';

import { lineCents, measureOf, quantityText } from '../lib/units';
import { useScaleWeight } from '../lib/scaleLink';
import { quantityOf } from '../lib/stockWork';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { Input } from './ui/input';
import { tr } from '@/lib/i18n';

const KEYS = ['7', '8', '9', '4', '5', '6', '1', '2', '3', '.', '0', 'back'];
const WORDS = { kg: tr('Poids'), g: tr('Poids'), m: tr('Longueur') };

/**
 * How much of a product sold by weight (or by litre, by metre): typed on the pad or the
 * keyboard, with the price as it changes. `asked`: { line, quantity? }; with a quantity the
 * line is already on the ticket and can be taken off. `scale`: the one plugged into the till
 * (lib/scaleLink.js): its weight fills the field until something is typed.
 */
export default function WeightDialog({ asked, stock, money, scale = null, onConfirm, onRemove, onClose }) {
  const [text, setText] = useState('');
  useEffect(() => { setText(''); }, [asked]);
  const measured = measureOf(asked?.line.unit)?.unit;
  const weight = useScaleWeight(measured === 'kg' || measured === 'g', scale);
  if (!asked) return null;

  const { line, quantity: before } = asked;
  const { unit, decimals } = measureOf(line.unit);
  const onScale = weight.kg > 0 ? (unit === 'g' ? Math.round(weight.kg * 1000) : weight.kg) : null;
  // A weight still moving is shown, not sold.
  const taken = text === '' && onScale !== null;
  const quantity = taken ? onScale : quantityOf(text, unit);
  const tooMuch = quantity !== null && quantity > stock;
  const ready = quantity > 0 && !tooMuch && !(taken && !weight.stable);
  const press = (key) => setText((now) => {
    if (key === 'back') return now.slice(0, -1);
    const next = now + key;
    return /^\d{0,6}([.,]\d{0,3})?$/.test(next) ? next : now;
  });
  const confirm = () => { if (ready) onConfirm(quantity); };

  return (
    // Nothing behind may be touched meanwhile (paying, another product): it has its own keypad.
    <Dialog modal open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="gap-4 sm:max-w-sm" data-testid="weight-dialog">
        <DialogHeader>
          <DialogTitle className="text-xl">{line.name}</DialogTitle>
          <DialogDescription>{money(line.unitPriceCents)} / {unit}{line.detail ? `, ${line.detail}` : ''}</DialogDescription>
        </DialogHeader>
        <div className="relative">
          <Input
            autoFocus
            aria-label={tr('{what} en {unit}', { what: WORDS[unit] ?? tr('Quantité'), unit: tr(unit) })}
            data-testid="weight-input"
            inputMode="decimal"
            autoComplete="off"
            className="h-16 pe-14 text-end text-3xl font-bold tabular-nums md:text-3xl"
            placeholder={(before ?? 0).toFixed(decimals)}
            data-from-scale={taken}
            value={taken ? onScale.toFixed(decimals) : text}
            // The figure of the scale is replaced by what is typed, not continued.
            onFocus={(event) => event.target.select()}
            onChange={(event) => { if (/^\d{0,6}([.,]\d{0,3})?$/.test(event.target.value)) setText(taken ? event.nativeEvent.data ?? '' : event.target.value); }}
            onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); confirm(); } }}
          />
          <span className="pointer-events-none absolute end-4 top-1/2 -translate-y-1/2 text-xl text-muted-foreground">{unit}</span>
        </div>
        {scale && (measured === 'kg' || measured === 'g') ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground" data-testid="weight-scale">
            <Scale className="h-4 w-4" />
            {weight.status === 'missing' ? tr('La balance ne répond pas : tapez le poids') : taken ? (weight.stable ? tr('Poids de la balance') : tr('La balance bouge encore…')) : text !== '' ? tr('Poids tapé à la main') : tr('Posez le produit sur la balance')}
          </p>
        ) : null}
        {tooMuch ? <p role="alert" className="text-sm font-medium text-destructive">{tr('Il en reste {stock}', { stock: quantityText(stock, unit) })}</p> : null}
        <div dir="ltr" className="grid grid-cols-3 gap-2">
          {KEYS.map((key) => (
            <Button
              key={key}
              type="button"
              variant="outline"
              className="h-14 text-xl font-semibold"
              aria-label={key === 'back' ? tr('Effacer') : key === '.' ? tr('Virgule') : key}
              disabled={key === '.' && decimals === 0}
              onClick={() => press(key)}
            >
              {key === 'back' ? <Delete className="h-5 w-5" /> : key}
            </Button>
          ))}
        </div>
        <div className="flex gap-2 border-t pt-4">
          {before !== undefined ? <Button type="button" variant="outline" className="h-12" onClick={onRemove}>{tr('Retirer')}</Button> : null}
          <Button type="button" className="h-12 min-w-0 flex-1 text-base font-semibold" data-testid="weight-confirm" disabled={!ready} onClick={confirm}>
            <span className="truncate">{before === undefined ? tr('Ajouter') : tr('Changer')}{quantity > 0 ? `, ${money(lineCents({ unitPriceCents: line.unitPriceCents, quantity }))}` : ''}</span>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
