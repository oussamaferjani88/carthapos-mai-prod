import { useMemo, useRef, useState } from 'react';
import { Plus, X } from 'lucide-react';

import { centsFromText, textFromCents } from '../hooks/useMoney';
import { costOfOne, marginOf, quantityFrom, scalesOf, typedOf } from '../lib/recipes';
import { fold, quantityOf, reasonOf } from '../lib/stockWork';
import { quantityText } from '../lib/units';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { tr } from '@/lib/i18n';

const UNITS = ['kg', 'L', 'pièce'];
const LISTED = 8;

/** `onSave()` → { ok, message }: the dialog says why when it is refused. */
function useSaving() {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async (work) => {
    setBusy(true);
    setError('');
    let result;
    try {
      result = await work();
      if (!result.ok) setError(result.message);
    } catch (failure) {
      setError(reasonOf(failure));
    } finally {
      setBusy(false);
    }
    return result;
  };
  return { error, setError, busy, save };
}
const Alert = ({ children }) => (children ? <p role="alert" className="text-sm text-destructive">{children}</p> : null);

function Shell({ title, description, onClose, onSubmit, busy, error, action, danger, wide, extra, children, testId }) {
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className={`max-h-[92vh] overflow-y-auto ${wide ? 'sm:max-w-2xl' : 'sm:max-w-md'}`} data-testid={testId}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); onSubmit(); }}>
          {children}
          <Alert>{error}</Alert>
          <DialogFooter>
            {extra}
            <Button type="button" variant="outline" className="h-12" onClick={onClose}>{tr('Annuler')}</Button>
            <Button type="submit" variant={danger ? 'destructive' : 'default'} className="h-12" disabled={busy} data-testid={`${testId}-save`}>{action}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Choice({ checked, onClick, title, hint, testId }) {
  return (
    <button type="button" role="radio" aria-checked={checked} data-testid={testId} onClick={onClick} className={`min-h-12 rounded-lg border px-3 py-2 text-start text-sm ${checked ? 'border-primary bg-primary-soft text-primary-text' : 'hover:bg-muted'}`}>
      <span className="block font-semibold">{title}</span>
      {hint ? <span className={`block ${checked ? '' : 'text-muted-foreground'}`}>{hint}</span> : null}
    </button>
  );
}

/** Type a name, choose a product; `onCreate(name)`, when given, offers to make a new one. */
function ProductSearch({ products, placeholder, onPick, onCreate, testId }) {
  const [query, setQuery] = useState('');
  const needle = fold(query);
  const found = needle === '' ? [] : products.filter((product) => (product.barcode && product.barcode === query.trim()) || fold(product.name).includes(needle)).slice(0, LISTED);
  const known = products.some((product) => fold(product.name) === needle);
  const pick = (product) => { setQuery(''); onPick(product); };
  return (
    <div>
      <Input aria-label={placeholder} placeholder={placeholder} autoComplete="off" className="h-12 text-base" data-testid={testId} value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); if (found[0]) pick(found[0]); } }} />
      {needle ? (
        <ul className="mt-1 max-h-56 overflow-y-auto rounded-lg border">
          {found.map((product) => (
            <li key={product.id}><button type="button" onClick={() => pick(product)} className="flex min-h-11 w-full items-center justify-between gap-3 px-3 text-start text-sm hover:bg-muted"><span className="truncate font-medium">{product.name}</span><span className="shrink-0 text-muted-foreground">{product.ingredient ? tr('Ingrédient') : product.family}</span></button></li>
          ))}
          {onCreate && !known ? <li><button type="button" data-testid={`${testId}-create`} onClick={() => { onCreate(query.trim()); setQuery(''); }} className="flex min-h-11 w-full items-center gap-2 px-3 text-start text-sm font-medium text-primary-text hover:bg-muted"><Plus className="h-4 w-4" />{' '}{tr('Créer l\'ingrédient « {v} »', { v: query.trim() })}</button></li> : null}
          {!onCreate && found.length === 0 ? <li className="px-3 py-3 text-sm text-muted-foreground">{tr('Aucun produit à ce nom')}</li> : null}
        </ul>
      ) : null}
    </div>
  );
}

/** Flour, tomatoes, a dough: what is used and not sold. `onSave(values)`; `onSaved(id, values)` after. */
export function IngredientDialog({ ingredient, name: startName = '', onSave, onSaved, onClose }) {
  const [name, setName] = useState(ingredient?.name ?? startName);
  const [unit, setUnit] = useState(ingredient ? ingredient.unit ?? 'pièce' : 'kg');
  const [cost, setCost] = useState(textFromCents(ingredient?.costCents));
  const [stock, setStock] = useState('');
  const [threshold, setThreshold] = useState(ingredient?.threshold ? String(ingredient.threshold) : '');
  const { error, setError, busy, save } = useSaving();
  const submit = async () => {
    const costCents = centsFromText(cost);
    const numbers = [stock, threshold].map((text) => (text.trim() === '' ? 0 : quantityOf(text, unit)));
    if (costCents === null) { setError(tr('Le prix d\'achat n\'est pas un montant')); return; }
    if (numbers.includes(null)) { setError(tr('Une quantité est incorrecte')); return; }
    const values = { ...(ingredient ? { id: ingredient.id } : { stock: numbers[0] }), name, unit, costCents, threshold: numbers[1] };
    const result = await save(() => onSave(values));
    if (result?.ok) onSaved(result.id, values);
  };
  return (
    <Shell testId="ingredient-dialog" title={ingredient ? ingredient.name : tr('Nouvel ingrédient')} description={tr('Il est suivi en stock comme un produit, mais n\'apparaît pas à la caisse.')} onClose={onClose} onSubmit={submit} busy={busy} error={error} action={tr('Enregistrer')}>
      <div className="space-y-1.5"><Label htmlFor="ingredient-name">{tr('Nom')}</Label><Input id="ingredient-name" autoFocus className="h-12 text-base" maxLength={120} value={name} onChange={(event) => setName(event.target.value)} /></div>
      <div className="space-y-1.5">
        <Label>{tr('Vous l\'achetez')}</Label>
        <div role="radiogroup" aria-label={tr('Unité')} className="grid grid-cols-3 gap-2">{UNITS.concat(UNITS.includes(unit) ? [] : [unit]).map((one) => <Choice key={one} checked={unit === one} onClick={() => setUnit(one)} title={{ kg: tr('Au kilo'), L: tr('Au litre'), 'pièce': tr('À la pièce') }[one] ?? tr(one)} />)}</div>
      </div>
      <div className="space-y-1.5"><Label htmlFor="ingredient-cost">{tr('Prix d\'achat {v}', { v: { kg: 'du kilo', L: 'du litre' }[unit] ?? tr('d\'une pièce') })}</Label><Input id="ingredient-cost" inputMode="decimal" className="h-12 text-base" value={cost} onChange={(event) => setCost(event.target.value)} /></div>
      <div className="grid grid-cols-2 gap-3">
        {ingredient ? null : <div className="space-y-1.5"><Label htmlFor="ingredient-stock">{tr('En stock maintenant')}</Label><Input id="ingredient-stock" inputMode="decimal" className="h-12 text-base" placeholder="0" value={stock} onChange={(event) => setStock(event.target.value)} /></div>}
        <div className="space-y-1.5"><Label htmlFor="ingredient-threshold">{tr('Prévenir en dessous de')}</Label><Input id="ingredient-threshold" inputMode="decimal" className="h-12 text-base" placeholder="0" value={threshold} onChange={(event) => setThreshold(event.target.value)} /></div>
      </div>
    </Shell>
  );
}

/** A recipe: what is made, when, how many it gives, and with what. */
export function RecipeDialog({ product: edited, products, money, onSaveIngredient, onSave, onRemove, onClose }) {
  const byId = useMemo(() => new Map(products.map((product) => [product.id, product])), [products]);
  const [productId, setProductId] = useState(edited?.id ?? null);
  const [mode, setMode] = useState(edited?.recipe?.mode ?? 'sale');
  const [made, setMade] = useState(edited?.recipe ? String(edited.recipe.made) : '1');
  const [lines, setLines] = useState(() => (edited?.recipe?.items ?? []).map((item) => ({ productId: item.productId, ...typedOf(item.quantity, byId.get(item.productId)?.unit) })));
  const [creating, setCreating] = useState(null); // { name, as: 'product' | 'line' }
  const [removing, setRemoving] = useState(false);
  const { error, setError, busy, save } = useSaving();
  const listRef = useRef(null);
  const product = byId.get(productId);
  const read = lines.map((line) => ({ ...line, product: byId.get(line.productId), quantity: quantityFrom(line.text, byId.get(line.productId)?.unit, line.scale) }));
  const units = quantityOf(made, product?.unit);
  const cost = read.every((line) => line.product) ? costOfOne(read, units) : null;
  const margin = product && cost !== null ? marginOf(product.priceCents, Math.round(cost)) : null;
  const change = (index, values) => setLines((now) => now.map((line, at) => (at === index ? { ...line, ...values } : line)));
  const addLine = ({ id, unit }) => {
    setError('');
    setLines((now) => (now.some((line) => line.productId === id) ? now : [...now, { productId: id, text: '', scale: scalesOf(unit)[0] ?? '' }]));
    requestAnimationFrame(() => listRef.current?.querySelector(`[data-line="${id}"]`)?.focus());
  };
  const submit = async () => {
    if (!product) { setError(tr('Choisissez ce que vous préparez')); return; }
    if (!units) { setError(tr('Indiquez combien cette recette donne')); return; }
    if (lines.length === 0) { setError(tr('Ajoutez au moins un ingrédient')); return; }
    const missing = read.find((line) => !line.quantity);
    if (missing) { setError(tr('Indiquez la quantité de « {name} »', { name: missing.product?.name })); return; }
    await save(() => onSave({ productId, made: units, mode, items: read.map((line) => ({ productId: line.productId, quantity: line.quantity })) }));
  };
  if (creating) {
    return <IngredientDialog name={creating.name} onSave={onSaveIngredient} onClose={() => setCreating(null)} onSaved={(id, values) => { if (creating.as === 'product') { setProductId(id); setMode('batch'); } else addLine({ id, unit: values.unit }); setCreating(null); }} />;
  }
  if (removing) {
    return (
      <Shell testId="recipe-remove" title={tr('Supprimer la recette de {name} ?', { name: product?.name })} description={tr('Le produit reste en vente ; ses ingrédients ne sont plus déduits du stock.')} onClose={() => setRemoving(false)} onSubmit={() => save(onRemove)} busy={busy} error={error} action={tr('Supprimer')} danger />
    );
  }
  return (
    <Shell
      testId="recipe-dialog" wide onClose={onClose} onSubmit={submit} busy={busy} error={error} action={tr('Enregistrer la recette')}
      title={edited ? tr('Recette : {name}', { name: edited.name }) : tr('Nouvelle recette')} description={tr('Ce qu\'il faut pour le préparer. Le prix de revient se calcule tout seul.')}
      extra={edited?.recipe ? <Button type="button" variant="ghost" className="h-12 text-destructive sm:me-auto" onClick={() => setRemoving(true)}>{tr('Supprimer la recette')}</Button> : null}
    >
      {product ? (
        <div className="flex items-center gap-3 rounded-lg border px-3 py-2">
          <div className="min-w-0 flex-1"><p className="truncate font-semibold">{product.name}</p><p className="text-sm text-muted-foreground">{product.ingredient ? tr('Ingrédient, pas vendu à la caisse') : tr('Vendu {v}', { v: money(product.priceCents) })}</p></div>
          {edited ? null : <Button type="button" variant="outline" className="h-10" onClick={() => setProductId(null)}>{tr('Changer')}</Button>}
        </div>
      ) : <ProductSearch testId="recipe-product" placeholder={tr('Que préparez-vous ? Pizza, pain, sauce…')} products={products.filter((one) => !one.recipe)} onPick={(one) => { setProductId(one.id); setError(''); }} onCreate={(name) => setCreating({ name, as: 'product' })} />}
      <div role="radiogroup" aria-label={tr('Quand est-il préparé')} className="grid gap-2 sm:grid-cols-2">
        <Choice testId="mode-sale" checked={mode === 'sale'} onClick={() => setMode('sale')} title={tr('À la commande')} hint={tr('Les ingrédients sortent à chaque vente')} />
        <Choice testId="mode-batch" checked={mode === 'batch'} onClick={() => setMode('batch')} title={tr('À l\'avance')} hint={tr('Vous notez vos fournées, le stock monte')} />
      </div>
      <div className="flex items-center gap-3"><Label htmlFor="recipe-made" className="shrink-0">{tr('Cette recette donne')}</Label><Input id="recipe-made" inputMode="decimal" className="h-12 w-28 text-center text-base" value={made} onChange={(event) => setMade(event.target.value)} /><span className="text-sm text-muted-foreground">{product?.unit ?? tr('pièces ou portions')}</span></div>
      <div className="space-y-2" ref={listRef}>
        <Label>{tr('Ingrédients')}</Label>
        {read.length > 0 ? (
          <div className="divide-y rounded-lg border">
            {read.map((line, index) => (
              <div key={line.productId} className="flex items-center gap-2 px-3 py-2" data-testid="recipe-line">
                <div className="min-w-0 flex-1"><p className="truncate font-medium">{line.product?.name}</p>{line.product && !line.product.costCents ? <p className="text-[13px] text-warning">{tr('Sans prix d\'achat')}</p> : null}</div>
                <Input aria-label={tr('Quantité de {name}', { name: line.product?.name })} data-line={line.productId} inputMode="decimal" className="h-11 w-24 text-center text-base" value={line.text} onChange={(event) => change(index, { text: event.target.value })} />
                {line.scale ? (
                  <select aria-label={tr('Unité de {name}', { name: line.product?.name })} className="h-11 rounded-md border bg-background px-2 text-sm" value={line.scale} onChange={(event) => change(index, { scale: event.target.value })}>
                    {scalesOf(line.product?.unit).map((scale) => <option key={scale}>{scale}</option>)}
                  </select>
                ) : <span className="w-14 truncate text-sm text-muted-foreground">{line.product?.unit ?? 'pièce'}</span>}
                <span className="hidden w-24 text-end text-sm tabular-nums sm:block">{line.quantity && line.product?.costCents ? money(Math.round(line.quantity * line.product.costCents)) : '—'}</span>
                <Button type="button" variant="ghost" size="icon" className="h-11 w-11 shrink-0" aria-label={tr('Retirer {name}', { name: line.product?.name })} onClick={() => setLines((now) => now.filter((_, at) => at !== index))}><X className="h-4 w-4" /></Button>
              </div>
            ))}
          </div>
        ) : null}
        <ProductSearch testId="recipe-ingredient" placeholder={tr('Ajouter un ingrédient')} products={products.filter((one) => one.id !== productId && !lines.some((line) => line.productId === one.id))} onPick={addLine} onCreate={(name) => setCreating({ name, as: 'line' })} />
      </div>
      <p className="rounded-lg bg-muted px-4 py-3 text-sm" data-testid="recipe-cost">
        {cost === null ? tr('Le prix de revient s\'affiche quand chaque ingrédient a sa quantité et son prix d\'achat.')
          : <><strong>{tr('Revient à {v}', { v: money(Math.round(cost)) })}</strong>{product?.unit ? tr(' par {unit}', { unit: product.unit }) : tr(' la pièce')}{margin !== null ? tr(', marge {margin} %', { margin }) : ''}</>}
      </p>
    </Shell>
  );
}

/** A batch made: how many, and its number and date in a shop that follows them. */
export function MakeDialog({ product, batches, onSave, onClose }) {
  const [quantity, setQuantity] = useState(String(product.recipe.made));
  const [number, setNumber] = useState('');
  const [expiresOn, setExpiresOn] = useState('');
  const [short, setShort] = useState(null);
  const { error, setError, busy, save } = useSaving();
  const submit = async () => {
    const units = quantityOf(quantity, product.unit);
    if (!units) { setError(tr('Quantité invalide')); return; }
    const result = await save(() => onSave({ productId: product.id, quantity: units, ...(batches ? { number, expiresOn } : {}), ...(short ? { force: true } : {}) }));
    if (result?.code === 'short') { setShort(result.short); setError(''); }
  };
  return (
    <Shell testId="make-dialog" title={tr('Produire : {name}', { name: product.name })} description={tr('{v} en stock. Les ingrédients sortent, le produit entre.', { v: quantityText(Math.max(0, product.stock), product.unit) })} onClose={onClose} onSubmit={submit} busy={busy} error={error} action={short ? tr('Produire quand même') : tr('Enregistrer')}>
      <div className="space-y-1.5"><Label htmlFor="make-quantity">{tr('Quantité produite{v}', { v: product.unit ? ` (${product.unit})` : '' })}</Label><Input id="make-quantity" autoFocus inputMode="decimal" className="h-14 text-center text-2xl font-bold" value={quantity} onFocus={(event) => event.target.select()} onChange={(event) => { setQuantity(event.target.value); setShort(null); }} /></div>
      {batches ? (
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5"><Label htmlFor="make-number">{tr('N° de lot (facultatif)')}</Label><Input id="make-number" className="h-12 text-base" maxLength={60} value={number} onChange={(event) => setNumber(event.target.value)} /></div>
          <div className="space-y-1.5"><Label htmlFor="make-date">{tr('Périme le (facultatif)')}</Label><Input id="make-date" type="date" className="h-12 text-base" value={expiresOn} onChange={(event) => setExpiresOn(event.target.value)} /></div>
        </div>
      ) : null}
      {short ? (
        <div className="rounded-lg bg-warning-soft px-4 py-3 text-sm" role="alert" data-testid="make-short">
          <p className="font-semibold">{tr('D\'après le stock, il manque :')}</p>
          <ul className="mt-1 list-inside list-disc">{short.map((line) => <li key={line}>{line}</li>)}</ul>
        </div>
      ) : null}
    </Shell>
  );
}

/** Thrown away: unsold, spoiled, dropped. */
export function LossDialog({ products, onSave, onClose }) {
  const [product, setProduct] = useState(null);
  const [quantity, setQuantity] = useState('');
  const [reason, setReason] = useState('Invendu');
  const { error, setError, busy, save } = useSaving();
  const submit = () => {
    if (!product) { setError(tr('Choisissez un produit')); return; }
    const units = quantityOf(quantity, product.unit);
    if (!units) { setError(tr('Quantité invalide')); return; }
    save(() => onSave({ productId: product.id, quantity: units, reason }));
  };
  return (
    <Shell testId="loss-dialog" title={tr('Noter une perte')} description={tr('Ce qui est jeté sort du stock et compte dans vos pertes.')} onClose={onClose} onSubmit={submit} busy={busy} error={error} action={tr('Enregistrer la perte')} danger>
      {product ? (
        <div className="flex items-center gap-3 rounded-lg border px-3 py-2"><div className="min-w-0 flex-1"><p className="truncate font-semibold">{product.name}</p><p className="text-sm text-muted-foreground">{tr('{v} en stock', { v: quantityText(Math.max(0, product.stock), product.unit) })}</p></div><Button type="button" variant="outline" className="h-10" onClick={() => setProduct(null)}>{tr('Changer')}</Button></div>
      ) : <ProductSearch testId="loss-product" placeholder={tr('Quel produit ou ingrédient ?')} products={products.filter((one) => one.managed)} onPick={(one) => { setProduct(one); setError(''); }} />}
      <div className="space-y-1.5"><Label htmlFor="loss-quantity">{tr('Quantité{v}', { v: product?.unit ? ` (${product.unit})` : '' })}</Label><Input id="loss-quantity" inputMode="decimal" className="h-12 text-base" value={quantity} onChange={(event) => setQuantity(event.target.value)} /></div>
      <div role="radiogroup" aria-label={tr('Pourquoi')} className="grid grid-cols-3 gap-2">{['Invendu', 'Abîmé', 'Raté'].map((one) => <Choice key={one} checked={reason === one} onClick={() => setReason(one)} title={tr(one)} />)}</div>
    </Shell>
  );
}
