import { useEffect, useState } from 'react';
import { Delete } from 'lucide-react';

import { lineCents, measureOf, quantityText } from '../lib/units';
import { quantityOf } from '../lib/stockWork';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { Input } from './ui/input';

const KEYS = ['7', '8', '9', '4', '5', '6', '1', '2', '3', '.', '0', 'back'];
const WORDS = { kg: 'Poids', g: 'Poids', m: 'Longueur' };

/**
 * How much of a product sold by weight (or by litre, by metre): typed on the pad or the
 * keyboard, with the price as it changes. `asked`: { line, quantity? }; with a quantity the
 * line is already on the ticket and can be taken off.
 */
export default function WeightDialog({ asked, stock, money, onConfirm, onRemove, onClose }) {
  const [text, setText] = useState('');
  useEffect(() => { setText(''); }, [asked]);
  if (!asked) return null;

  const { line, quantity: before } = asked;
  const { unit, decimals } = measureOf(line.unit);
  const quantity = quantityOf(text, unit);
  const tooMuch = quantity !== null && quantity > stock;
  const ready = quantity > 0 && !tooMuch;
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
            aria-label={`${WORDS[unit] ?? 'Quantité'} en ${unit}`}
            data-testid="weight-input"
            inputMode="decimal"
            autoComplete="off"
            className="h-16 pr-14 text-right text-3xl font-bold tabular-nums md:text-3xl"
            placeholder={(before ?? 0).toFixed(decimals)}
            value={text}
            onChange={(event) => { if (/^\d{0,6}([.,]\d{0,3})?$/.test(event.target.value)) setText(event.target.value); }}
            onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); confirm(); } }}
          />
          <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-xl text-muted-foreground">{unit}</span>
        </div>
        {tooMuch ? <p role="alert" className="text-sm font-medium text-destructive">Il en reste {quantityText(stock, unit)}</p> : null}
        <div className="grid grid-cols-3 gap-2">
          {KEYS.map((key) => (
            <Button
              key={key}
              type="button"
              variant="outline"
              className="h-14 text-xl font-semibold"
              aria-label={key === 'back' ? 'Effacer' : key === '.' ? 'Virgule' : key}
              disabled={key === '.' && decimals === 0}
              onClick={() => press(key)}
            >
              {key === 'back' ? <Delete className="h-5 w-5" /> : key}
            </Button>
          ))}
        </div>
        <div className="flex gap-2 border-t pt-4">
          {before !== undefined ? <Button type="button" variant="outline" className="h-12" onClick={onRemove}>Retirer</Button> : null}
          <Button type="button" className="h-12 min-w-0 flex-1 text-base font-semibold" data-testid="weight-confirm" disabled={!ready} onClick={confirm}>
            <span className="truncate">{before === undefined ? 'Ajouter' : 'Changer'}{quantity > 0 ? `, ${money(lineCents({ unitPriceCents: line.unitPriceCents, quantity }))}` : ''}</span>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
