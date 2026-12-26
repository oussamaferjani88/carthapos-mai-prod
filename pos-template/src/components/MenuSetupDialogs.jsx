import { useMemo, useState } from 'react';
import { Check, ChevronDown, Plus, Trash2 } from 'lucide-react';

import { SearchField } from './PageKit';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { centsFromText, textFromCents } from '../hooks/useMoney';
import { tr } from '@/lib/i18n';

const fold = (value) => String(value || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const plain = (error) => String(error?.message || error).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
let nextKey = 1;
const key = () => `new-${nextKey++}`;

/** Products to tick, by family: a whole family in one touch. */
function ProductPicker({ products, chosen, onChange, children }) {
  const [query, setQuery] = useState('');
  const families = useMemo(() => {
    const wanted = fold(query.trim());
    const groups = new Map();
    for (const product of products) {
      if (wanted && !fold(product.name).includes(wanted) && !fold(product.family).includes(wanted)) continue;
      const family = product.family || tr('Sans famille');
      if (!groups.has(family)) groups.set(family, []);
      groups.get(family).push(product);
    }
    return [...groups];
  }, [products, query]);
  const toggle = (ids, on) => onChange(on ? [...new Set([...chosen, ...ids])] : chosen.filter((id) => !ids.includes(id)));
  return (
    <div className="space-y-2">
      <SearchField value={query} onChange={setQuery} placeholder={tr('Chercher un produit ou une famille')} className="max-w-none" />
      <div className="max-h-64 space-y-3 overflow-y-auto rounded-xl border p-3">
        {families.length === 0 ? <p className="py-4 text-center text-sm text-muted-foreground">{tr('Aucun produit trouvé.')}</p> : null}
        {families.map(([family, own]) => {
          const ids = own.map((product) => product.id);
          const all = ids.every((id) => chosen.includes(id));
          return (
            <div key={family}>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-sm font-semibold">{family}</span>
                <button type="button" className="h-8 px-2 text-sm font-medium text-primary-text hover:underline" onClick={() => toggle(ids, !all)}>{all ? tr('Tout enlever') : tr('Toute la famille')}</button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {own.map((product) => {
                  const on = chosen.includes(product.id);
                  return (
                    <button key={product.id} type="button" aria-pressed={on} onClick={() => toggle([product.id], !on)}
                      className={`flex min-h-10 items-center gap-1.5 rounded-lg border px-3 text-sm font-medium ${on ? 'border-primary bg-primary-soft' : 'bg-card hover:border-primary'}`}>
                      {on ? <Check className="h-4 w-4 text-primary-text" /> : null}{product.name}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      {children}
    </div>
  );
}

function SetupDialog({ title, description, onClose, onSave, children, testId }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await onSave();
      if (result && result.ok === false) setError(result.message);
    } catch (failure) {
      setError(plain(failure));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="flex max-h-[92vh] flex-col gap-4 sm:max-w-2xl" data-testid={testId} onInteractOutside={(event) => event.preventDefault()}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col gap-4">
          <div className="-mx-2 min-h-0 flex-1 space-y-5 overflow-y-auto px-2 pb-1">{children}</div>
          {error ? <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p> : null}
          <div className="flex justify-end gap-2 border-t pt-4">
            <Button type="button" variant="outline" className="h-11" onClick={onClose}>{tr('Annuler')}</Button>
            <Button type="submit" className="h-11 min-w-32" disabled={busy}>{tr('Enregistrer')}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const priceOf = (text, what) => {
  const cents = centsFromText(text);
  if (cents === null) throw new Error(tr('Le prix de « {what} » n\'est pas valide', { what }));
  return cents;
};

const RULES = [
  { id: 'several', label: tr('Plusieurs, facultatif'), hint: tr('Ex. suppléments, garnitures') },
  { id: 'optional', label: tr('Un seul, facultatif'), hint: tr('Ex. sauce') },
  { id: 'one', label: tr('Un seul, obligatoire'), hint: tr('Ex. cuisson, taille') },
];
const ruleFrom = (group) => (!group ? 'several' : group.max > 1 ? 'several' : group.min > 0 ? 'one' : 'optional');

/** A group of choices: its name, its rule, its answers with their price, the products that ask it. */
export function OptionGroupDialog({ group, products, currency, onSave, onClose }) {
  const [name, setName] = useState(group?.name ?? '');
  const [rule, setRule] = useState(ruleFrom(group));
  const [rows, setRows] = useState(() => [...(group?.options ?? []).map((option) => ({ key: option.id, id: option.id, name: option.name, price: textFromCents(option.priceCents) })), { key: key(), name: '', price: '' }]);
  const [productIds, setProductIds] = useState(group?.productIds ?? []);

  const change = (index, values) => setRows((now) => {
    const next = now.map((row, i) => (i === index ? { ...row, ...values } : row));
    // There is always an empty line to type the next choice in.
    return next[next.length - 1].name.trim() ? [...next, { key: key(), name: '', price: '' }] : next;
  });
  const save = () => {
    const options = rows.filter((row) => row.name.trim()).map((row) => ({ id: row.id, name: row.name.trim(), priceCents: priceOf(row.price, row.name.trim()) }));
    if (!name.trim()) throw new Error(tr('Donnez un nom à ces choix'));
    if (options.length === 0) throw new Error(tr('Ajoutez au moins un choix'));
    return onSave({ id: group?.id, name: name.trim(), min: rule === 'one' ? 1 : 0, max: rule === 'several' ? options.length : 1, options, productIds });
  };

  return (
    <SetupDialog testId="group-dialog" title={group ? tr('Modifier « {name} »', { name: group.name }) : tr('Nouveaux choix')} description={tr('Ils s\'affichent à la caisse quand on touche le produit.')} onSave={save} onClose={onClose}>
      <div className="space-y-1.5">
        <Label htmlFor="group-name">{tr('Nom')}</Label>
        <Input id="group-name" className="h-11" autoFocus value={name} maxLength={60} placeholder={tr('Suppléments, Cuisson, Sauce…')} onChange={(event) => setName(event.target.value)} />
      </div>
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">{tr('Le client peut en prendre')}</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {RULES.map(({ id, label, hint }) => (
            <button key={id} type="button" aria-pressed={rule === id} onClick={() => setRule(id)} className={`rounded-xl border px-3 py-2.5 text-start ${rule === id ? 'border-primary bg-primary-soft' : 'bg-card hover:border-primary'}`}>
              <span className="block text-sm font-semibold">{label}</span>
              <span className="text-sm text-muted-foreground">{hint}</span>
            </button>
          ))}
        </div>
      </fieldset>
      <div className="space-y-2">
        <div className="flex gap-2 text-sm font-medium"><span className="flex-1">{tr('Choix')}</span><span className="w-32">{tr('En plus ({currency})', { currency })}</span><span className="w-10" /></div>
        {rows.map((row, index) => (
          <div key={row.key} className="flex gap-2">
            <Input aria-label={tr('Choix {v}', { v: index + 1 })} className="h-11 flex-1" value={row.name} maxLength={60} placeholder={index === rows.length - 1 ? tr('Ajouter un choix') : ''} onChange={(event) => change(index, { name: event.target.value })} />
            <Input aria-label={tr('Prix du choix {v}', { v: index + 1 })} className="h-11 w-32 text-end tabular-nums" inputMode="decimal" value={row.price} placeholder="0.00" onChange={(event) => change(index, { price: event.target.value })} />
            <Button type="button" variant="ghost" size="icon" className="h-11 w-10 text-muted-foreground hover:text-destructive" aria-label={tr('Supprimer {v}', { v: row.name || 'ce choix' })} disabled={index === rows.length - 1} onClick={() => setRows((now) => now.filter((other) => other.key !== row.key))}><Trash2 className="h-4 w-4" /></Button>
          </div>
        ))}
      </div>
      <div>
        <p className="mb-1.5 text-sm font-medium">{tr('Produits concernés')}{' '}<span className="font-normal text-muted-foreground">{productIds.length || tr('aucun')}</span></p>
        <ProductPicker products={products} chosen={productIds} onChange={setProductIds} />
      </div>
    </SetupDialog>
  );
}

/** A set menu: its price, then its steps, each with the products to choose from. */
export function MenuDialog({ menu, products, families, currency, onSave, onClose }) {
  const [name, setName] = useState(menu?.name ?? '');
  const [price, setPrice] = useState(textFromCents(menu?.priceCents));
  const [family, setFamily] = useState(menu?.family ?? tr('Menus'));
  const [steps, setSteps] = useState(() => (menu?.steps ?? [{ name: tr('Plat'), options: [] }, { name: tr('Boisson'), options: [] }]).map((step) => ({
    key: step.id ?? key(), id: step.id, name: step.name,
    options: step.options.map((option) => ({ id: option.id, productId: option.productId, price: textFromCents(option.priceCents) })),
  })));
  const [open, setOpen] = useState(() => (menu ? null : 0));
  const productOf = (id) => products.find((product) => product.id === id);
  const change = (index, values) => setSteps((now) => now.map((step, i) => (i === index ? { ...step, ...values } : step)));
  const pick = (index, ids) => {
    const step = steps[index];
    change(index, { options: ids.map((id) => step.options.find((option) => option.productId === id) ?? { productId: id, price: '' }) });
  };
  const save = () => {
    if (!name.trim()) throw new Error(tr('Donnez un nom au menu'));
    return onSave({
      productId: menu?.id, name: name.trim(), family: family.trim() || tr('Menus'), priceCents: priceOf(price, name.trim()),
      steps: steps.map((step) => ({ id: step.id, name: step.name.trim(), options: step.options.map((option) => ({ id: option.id, productId: option.productId, priceCents: priceOf(option.price, productOf(option.productId)?.name ?? step.name) })) })),
    });
  };

  return (
    <SetupDialog testId="menu-dialog" title={menu ? tr('Modifier « {name} »', { name: menu.name }) : tr('Nouveau menu')} description={tr('Un prix fixe ; le client choisit un produit à chaque étape.')} onSave={save} onClose={onClose}>
      <div className="grid gap-3 sm:grid-cols-[1fr_140px_180px]">
        <div className="space-y-1.5"><Label htmlFor="menu-name">{tr('Nom')}</Label><Input id="menu-name" className="h-11" autoFocus value={name} maxLength={80} placeholder={tr('Menu midi')} onChange={(event) => setName(event.target.value)} /></div>
        <div className="space-y-1.5"><Label htmlFor="menu-price">{tr('Prix ({currency})', { currency })}</Label><Input id="menu-price" className="h-11 text-end tabular-nums" inputMode="decimal" value={price} placeholder="0.00" onChange={(event) => setPrice(event.target.value)} /></div>
        <div className="space-y-1.5">
          <Label htmlFor="menu-family">{tr('Famille')}</Label>
          <Input id="menu-family" list="menu-families" className="h-11" value={family} maxLength={60} onChange={(event) => setFamily(event.target.value)} />
          <datalist id="menu-families">{families.map((value) => <option key={value} value={value} />)}</datalist>
        </div>
      </div>
      <div className="space-y-2">
        {steps.map((step, index) => (
          <section key={step.key} className="rounded-xl border" aria-label={tr('Étape {v}', { v: index + 1 })}>
            <div className="flex items-center gap-2 p-2.5">
              <span className="w-6 text-center font-semibold text-muted-foreground">{index + 1}</span>
              <Input aria-label={tr('Nom de l\'étape {v}', { v: index + 1 })} className="h-11 min-w-0 flex-1" value={step.name} maxLength={60} placeholder={tr('Plat, Accompagnement, Boisson…')} onChange={(event) => change(index, { name: event.target.value })} />
              <Button type="button" variant="outline" className="h-11" aria-expanded={open === index} onClick={() => setOpen(open === index ? null : index)}>
                {step.options.length === 0 ? tr('Choisir les produits') : tr('{length} produit{v}', { length: step.options.length, v: step.options.length > 1 ? 's' : '' })}
                <ChevronDown className={`ms-1.5 h-4 w-4 transition-transform ${open === index ? 'rotate-180' : ''}`} />
              </Button>
              <Button type="button" variant="ghost" size="icon" className="h-11 w-10 text-muted-foreground hover:text-destructive" aria-label={tr('Supprimer l\'étape {v}', { v: step.name || index + 1 })} disabled={steps.length === 1} onClick={() => { setSteps((now) => now.filter((other) => other.key !== step.key)); setOpen(null); }}><Trash2 className="h-4 w-4" /></Button>
            </div>
            {open === index ? (
              <div className="border-t p-3">
                <ProductPicker products={products} chosen={step.options.map((option) => option.productId)} onChange={(ids) => pick(index, ids)}>
                  {step.options.length > 0 ? (
                    <div className="space-y-1.5 pt-1">
                      <p className="text-sm text-muted-foreground">{tr('Un produit plus cher ? Indiquez ce qu\'il ajoute au prix du menu.')}</p>
                      {step.options.map((option) => (
                        <div key={option.productId} className="flex items-center gap-2">
                          <span className="min-w-0 flex-1 truncate text-sm font-medium">{productOf(option.productId)?.name ?? tr('Produit supprimé')}</span>
                          <span className="text-sm text-muted-foreground">+</span>
                          <Input aria-label={tr('Supplément pour {name}', { name: productOf(option.productId)?.name })} className="h-10 w-28 text-end tabular-nums" inputMode="decimal" value={option.price} placeholder="0.00"
                            onChange={(event) => change(index, { options: step.options.map((other) => (other.productId === option.productId ? { ...other, price: event.target.value } : other)) })} />
                        </div>
                      ))}
                    </div>
                  ) : null}
                </ProductPicker>
              </div>
            ) : step.options.length > 0 ? (
              <p className="truncate border-t px-4 py-2 text-sm text-muted-foreground">{step.options.map((option) => productOf(option.productId)?.name).filter(Boolean).join(', ')}</p>
            ) : null}
          </section>
        ))}
        <Button type="button" variant="outline" className="h-11 w-full border-dashed" onClick={() => { setSteps((now) => [...now, { key: key(), name: '', options: [] }]); setOpen(steps.length); }}><Plus className="me-2 h-4 w-4" />{' '}{tr('Ajouter une étape')}</Button>
      </div>
    </SetupDialog>
  );
}
