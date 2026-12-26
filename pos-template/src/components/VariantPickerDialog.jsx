import { byColor } from '../lib/productVariants';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { tr } from '@/lib/i18n';

/**
 * Which size and colour: one touch puts it on the ticket. Each button says what is left
 * on the shelf, and its price when it is not the item's.
 */
export default function VariantPickerDialog({ item, money, onPick, onClose }) {
  if (!item) return null;
  const groups = byColor(item.variants);
  // Colours alone are one row of buttons, not a title per button.
  const sized = item.variants.some((variant) => variant.size);
  const sections = sized ? groups : [{ color: '', items: item.variants }];
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="flex max-h-[92vh] flex-col gap-4 sm:max-w-2xl" data-testid="variant-picker">
        <DialogHeader>
          <DialogTitle className="text-xl">{item.name}</DialogTitle>
          <DialogDescription>{money(item.priceCents)}</DialogDescription>
        </DialogHeader>
        <div className="-mx-2 min-h-0 flex-1 space-y-5 overflow-y-auto px-2 pb-2">
          {sections.map(({ color, items }) => (
            <section key={color} aria-label={color || tr('Choix')}>
              {color ? <h3 className="mb-2 text-base font-semibold">{color}</h3> : null}
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                {items.map((variant) => {
                  const out = variant.stock <= 0;
                  return (
                    <button
                      key={variant.id}
                      type="button"
                      disabled={out}
                      data-testid={`variant-${variant.id}`}
                      onClick={() => onPick(variant.id)}
                      className="flex min-h-16 flex-col items-center justify-center rounded-xl border bg-card px-2 py-2 text-center transition-colors hover:border-primary hover:bg-primary-soft disabled:pointer-events-none disabled:opacity-50"
                    >
                      <span className="text-base font-semibold leading-tight">{(sized ? variant.size : variant.color) || variant.color || tr('Unique')}</span>
                      <span className={`text-sm tabular-nums ${out ? 'text-destructive' : 'text-muted-foreground'}`}>{out ? tr('Épuisé') : tr('{stock} en stock', { stock: variant.stock })}</span>
                      {variant.priceCents !== item.priceCents ? <span className="text-sm font-medium tabular-nums">{money(variant.priceCents)}</span> : null}
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
