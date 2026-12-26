import { useEffect, useMemo, useState } from 'react';
import { Barcode, Plus, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';

import { centsFromText, textFromCents, useMoney } from '../hooks/useMoney';
import { crossRows, newBarcode, same } from '../lib/productVariants';
import { quantityOf, reasonOf } from '../lib/stockWork';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { tr } from '@/lib/i18n';

const SIZE_SETS = [
  { label: tr('S à XXL'), values: ['S', 'M', 'L', 'XL', 'XXL'] },
  { label: tr('36 à 46'), values: ['36', '38', '40', '42', '44', '46'] },
  { label: tr('Pointures 36 à 45'), values: ['36', '37', '38', '39', '40', '41', '42', '43', '44', '45'] },
];

const cents = (price) => Math.round((Number(price) || 0) * 100);
const labelOf = (row) => [row.size, row.color].filter(Boolean).join(' / ');

/** Words typed one by one, or several at once (« S, M, L »), shown as tags. */
function WordList({ id, label, placeholder, values, onAdd, onRemove }) {
  const [text, setText] = useState('');
  const add = () => {
    const words = text.split(/[,;]/).map((word) => word.trim().slice(0, 40)).filter(Boolean);
    if (words.length > 0) onAdd(words);
    setText('');
  };
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex gap-2">
        <Input id={id} className="h-11" placeholder={placeholder} value={text} onChange={(event) => setText(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); add(); } }} />
        <Button type="button" variant="outline" size="icon" className="h-11 w-11 shrink-0" aria-label={tr('Ajouter : {label}', { label })} disabled={!text.trim()} onClick={add}><Plus className="h-4 w-4" /></Button>
      </div>
      {values.length > 0 ? (
        <div className="flex flex-wrap gap-1.5 pt-1">
          {values.map((value) => (
            <button key={value} type="button" aria-label={tr('Retirer {value}', { value })} onClick={() => onRemove(value)} className="flex h-9 items-center gap-1.5 rounded-lg border bg-card px-3 text-sm font-medium hover:border-destructive">
              {value}<X className="h-3.5 w-3.5 text-muted-foreground" />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/**
 * The sizes and colours of an item: name them, and each combination is a line with its own
 * stock, price and barcode.
 * @param {{ item: object | null, variants: object[], showBarcode: boolean, onSaved: () => void, onClose: () => void }} props
 *   `item` and `variants` are rows of the products table.
 */
export default function VariantsDialog({ item, variants, showBarcode, onSaved, onClose }) {
  const { currency } = useMoney();
  const [rows, setRows] = useState([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setRows(variants.map((row) => ({
      id: row.id, size: row.size || '', color: row.color || '', price: textFromCents(cents(row.price)), costCents: cents(row.cost_price), minStock: row.min_stock || 0,
      stock: String(row.stock || 0), before: row.stock || 0, barcode: row.barcode || '',
    })));
    // Filled when it opens: a refresh of the list behind must not undo what is typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?.id]);

  const unique = (key) => rows.reduce((list, row) => (row[key] && !list.some((value) => same(value, row[key])) ? [...list, row[key]] : list), []);
  const sizes = useMemo(() => unique('size'), [rows]); // eslint-disable-line react-hooks/exhaustive-deps
  const colors = useMemo(() => unique('color'), [rows]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!item) return null;

  const price = textFromCents(cents(item.price));
  const addTo = (list, words) => words.reduce((all, word) => (all.some((value) => same(value, word)) ? all : [...all, word]), list);
  /** New sizes or colours: the lines without any become the first of them. */
  const extend = (key, words) => {
    const list = addTo(key === 'size' ? sizes : colors, words);
    const based = list.length > 0 && (key === 'size' ? sizes : colors).length === 0 ? rows.map((row) => ({ ...row, [key]: list[0] })) : rows;
    const made = crossRows(based, key === 'size' ? list : sizes, key === 'color' ? list : colors, price);
    // A combination the owner deleted stays deleted: only those of the new words are added.
    setRows(made.filter((row) => based.includes(row) || words.some((word) => same(word, row[key]))));
  };
  const remove = (gone) => {
    const held = rows.filter((row) => gone(row) && row.before > 0);
    const units = held.reduce((sum, row) => sum + row.before, 0);
    if (units > 0 && !window.confirm(tr('{v} : {units} en stock {v2} à l\'enregistrement. Continuer ?', { v: held.map(labelOf).join(', '), units, v2: units > 1 ? tr('seront retirés') : tr('sera retiré') }))) return;
    setRows(rows.filter((row) => !gone(row)));
  };
  const edit = (target, change) => setRows(rows.map((row) => (row === target ? { ...row, ...change } : row)));

  const read = rows.map((row) => ({ ...row, priceCents: centsFromText(row.price), units: quantityOf(row.stock) }));
  const valid = read.every((row) => row.priceCents > 0 && row.units !== null);
  const total = read.reduce((sum, row) => sum + (row.units ?? 0), 0);

  const save = async () => {
    setBusy(true);
    try {
      const result = await window.electronAPI.posVariantsSave({
        productId: item.id,
        variants: read.map((row) => ({
          size: row.size, color: row.color, priceCents: row.priceCents, costCents: row.costCents ?? cents(item.cost_price), minStock: row.minStock ?? 0, barcode: row.barcode,
          // Only a figure the owner changed: the till may have sold some since.
          ...(row.id && row.units === row.before ? {} : { stock: row.units }),
        })),
      });
      if (!result?.ok) { toast.error(result?.message || tr('Enregistrement impossible')); return; }
      toast.success(result.count > 0 ? tr('{name} : {count} {v}', { name: item.name, count: result.count, v: result.count > 1 ? tr('tailles et couleurs') : tr('taille ou couleur') }) : tr('{name} n\'a plus de tailles ni de couleurs', { name: item.name }));
      onSaved();
      onClose();
    } catch (error) {
      toast.error(reasonOf(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <DialogContent className="flex max-h-[94vh] flex-col gap-4 sm:max-w-3xl" data-testid="variants-dialog" onInteractOutside={(event) => event.preventDefault()}>
        <DialogHeader>
          <DialogTitle className="text-xl">{tr('Tailles et couleurs : {name}', { name: item.name })}</DialogTitle>
          <DialogDescription>{tr('Chacune a son stock, son prix et son code-barres. Remplissez les tailles, les couleurs, ou les deux.')}</DialogDescription>
        </DialogHeader>
        <div className="-mx-2 min-h-0 flex-1 space-y-4 overflow-y-auto px-2 pb-1">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <WordList id="variant-sizes" label={tr('Tailles')} placeholder={tr('Ex. S, M, L')} values={sizes} onAdd={(words) => extend('size', words)} onRemove={(size) => remove((row) => same(row.size, size))} />
              {sizes.length === 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {SIZE_SETS.map((set) => <Button key={set.label} type="button" variant="outline" size="sm" className="h-9" onClick={() => extend('size', set.values)}>{set.label}</Button>)}
                </div>
              ) : null}
            </div>
            <WordList id="variant-colors" label={tr('Couleurs')} placeholder={tr('Ex. Noir, Blanc')} values={colors} onAdd={(words) => extend('color', words)} onRemove={(color) => remove((row) => same(row.color, color))} />
          </div>
          {rows.length > 0 ? (
            <div className="rounded-xl border">
              <div className="flex items-center gap-2 border-b bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
                <span className="min-w-0 flex-1">{tr('{length} {v}, {total} en stock', { length: rows.length, v: rows.length > 1 ? tr('lignes') : tr('ligne'), total })}</span>
                {showBarcode && rows.some((row) => !row.barcode) ? (
                  <Button type="button" variant="outline" size="sm" className="h-9" onClick={() => setRows(rows.map((row) => (row.barcode ? row : { ...row, barcode: newBarcode() })))}>
                    <Barcode className="me-1 h-4 w-4" />{' '}{tr('Créer les codes manquants')}
                  </Button>
                ) : null}
              </div>
              <div className={`grid items-center gap-x-2 px-3 pt-2 text-xs text-muted-foreground ${showBarcode ? 'grid-cols-[1fr_5.5rem_6.5rem_10.5rem_2.5rem]' : 'grid-cols-[1fr_6rem_7rem_2.5rem]'}`}>
                <span>{tr('Taille / couleur')}</span><span className="text-center">{tr('Stock')}</span><span className="text-center">{tr('Prix ({currency})', { currency })}</span>{showBarcode ? <span>{tr('Code-barres')}</span> : null}<span />
              </div>
              <ul>
                {rows.map((row, index) => {
                  const label = labelOf(row);
                  return (
                    <li key={`${row.size}|${row.color}`} data-testid="variant-row" className={`grid items-center gap-x-2 px-3 py-1.5 ${showBarcode ? 'grid-cols-[1fr_5.5rem_6.5rem_10.5rem_2.5rem]' : 'grid-cols-[1fr_6rem_7rem_2.5rem]'}`}>
                      <span className="truncate font-medium">{label}</span>
                      <Input className="h-10 text-center tabular-nums" inputMode="numeric" aria-label={tr('Stock : {label}', { label })} aria-invalid={read[index].units === null} value={row.stock} onFocus={(event) => event.target.select()} onChange={(event) => edit(row, { stock: event.target.value })} />
                      <Input className="h-10 text-center tabular-nums" inputMode="decimal" aria-label={tr('Prix : {label}', { label })} aria-invalid={!(read[index].priceCents > 0)} value={row.price} onFocus={(event) => event.target.select()} onChange={(event) => edit(row, { price: event.target.value })} />
                      {showBarcode ? <Input className="h-10 font-mono text-sm" aria-label={tr('Code-barres : {label}', { label })} placeholder={tr('Scanner ou vide')} value={row.barcode} onKeyDown={(event) => { if (event.key === 'Enter') event.preventDefault(); }} onChange={(event) => edit(row, { barcode: event.target.value.trim() })} /> : null}
                      <Button type="button" variant="ghost" size="icon" className="h-10 w-10 text-destructive" aria-label={tr('Supprimer {label}', { label })} onClick={() => remove((other) => other === row)}><Trash2 className="h-4 w-4" /></Button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
          {variants.length === 0 && item.stock > 0 && rows.length > 0 ? (
            <p className="text-sm text-muted-foreground">{tr('Cet article a {stock} en stock : répartissez-les entre les lignes. Ce nombre sera remplacé par leur total.', { stock: item.stock })}</p>
          ) : null}
        </div>
        <div className="flex gap-2 border-t pt-4">
          <Button type="button" variant="outline" className="h-12 flex-1" disabled={busy} onClick={onClose}>{tr('Annuler')}</Button>
          <Button type="button" className="h-12 flex-1" disabled={busy || !valid || (rows.length === 0 && variants.length === 0)} onClick={save}>{tr('Enregistrer')}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
