import { useEffect, useState } from 'react';
import { Check, Minus, Plus } from 'lucide-react';

import { Button } from './ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { measureOf, perUnit } from '../lib/units';
import { lineWith, missingGroup, offered, ruleOf, startingChoice, toggleChoice } from '../lib/productOptions';
import { figures, tr } from '@/lib/i18n';

/**
 * The choices of a product or a set menu, all on one screen: each question, its answers as
 * big buttons, the quantity and the price as it changes.
 */
export default function ProductOptionsDialog({ product, money, onConfirm, onClose }) {
  const [chosen, setChosen] = useState([]);
  const [quantity, setQuantity] = useState(1);
  useEffect(() => { setChosen(startingChoice(product)); setQuantity(1); }, [product]);
  if (!product) return null;

  const missing = missingGroup(product, chosen);
  const line = lineWith(product, chosen);
  // Its weight is asked next, with the price it comes to.
  const weighed = measureOf(product.unit) !== null;
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="flex max-h-[92vh] flex-col gap-4 sm:max-w-2xl" data-testid="options-dialog">
        <DialogHeader>
          <DialogTitle className="text-xl">{product.name}</DialogTitle>
          <DialogDescription>{figures(`${money(product.priceCents)}${perUnit(product.unit)}`)}</DialogDescription>
        </DialogHeader>
        <div className="-mx-2 min-h-0 flex-1 space-y-5 overflow-y-auto px-2 pb-1">
          {product.optionGroups.map((group) => (
            <section key={group.id} aria-label={group.name}>
              <div className="mb-2 flex items-baseline gap-2">
                <h3 className="text-base font-semibold">{group.name}</h3>
                <span className="text-sm text-muted-foreground">{ruleOf(group)}</span>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {offered(group).map((option) => {
                  const on = chosen.includes(option.id);
                  return (
                    <button
                      key={option.id}
                      type="button"
                      aria-pressed={on}
                      disabled={option.soldOut}
                      data-testid={`option-${option.id}`}
                      onClick={() => setChosen((now) => toggleChoice(group, now, option.id))}
                      className={`flex min-h-14 items-center gap-2 rounded-xl border px-3 py-2 text-start transition-colors disabled:opacity-50 ${on ? 'border-primary bg-primary-soft' : 'bg-card hover:border-primary'}`}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium leading-tight">{option.name}</span>
                        {option.soldOut ? <span className="text-sm text-destructive">{tr('Épuisé')}</span>
                          : option.priceCents > 0 ? <span className="text-sm tabular-nums text-muted-foreground">{figures(`+ ${money(option.priceCents)}`)}</span> : null}
                      </span>
                      {on ? <Check className="h-5 w-5 shrink-0 text-primary-text" /> : null}
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
        <div className="flex items-center gap-3 border-t pt-4">
          {weighed ? null : <div className="flex items-center gap-1">
            <Button variant="outline" size="icon" className="h-12 w-12" aria-label={tr('Un de moins')} disabled={quantity === 1} onClick={() => setQuantity(quantity - 1)}><Minus className="h-4 w-4" /></Button>
            <span className="w-10 text-center text-lg font-bold tabular-nums" data-testid="options-quantity">{quantity}</span>
            <Button variant="outline" size="icon" className="h-12 w-12" aria-label={tr('Un de plus')} onClick={() => setQuantity(quantity + 1)}><Plus className="h-4 w-4" /></Button>
          </div>}
          <Button className="h-12 min-w-0 flex-1 text-base font-semibold" data-testid="options-confirm" disabled={Boolean(missing)} onClick={() => onConfirm(line, quantity)}>
            <span className="truncate">{missing ? tr('Choisissez : {name}', { name: missing.name }) : weighed ? tr('Continuer') : tr('Ajouter, {amount}', { amount: money(line.unitPriceCents * quantity) })}</span>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
