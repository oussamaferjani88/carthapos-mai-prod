import { useCallback, useEffect, useState } from 'react';
import { BookOpen, ChefHat, Factory, Plus, Trash2, Wheat } from 'lucide-react';
import { toast } from 'sonner';

import { ListFrame, PageHeader, PageTabs, SearchField, StatStrip } from '../components/PageKit';
import { IngredientDialog, LossDialog, MakeDialog, RecipeDialog } from '../components/RecipeDialogs';
import { Button } from '../components/ui/button';
import { isModuleSetEnabled } from '../config/moduleRoutes';
import { usePermissions } from '../contexts/PermissionsContext';
import { useMoney } from '../hooks/useMoney';
import { fromDb } from '../lib/dbTime';
import { marginOf, needText } from '../lib/recipes';
import { fold, reasonOf } from '../lib/stockWork';
import { quantityText } from '../lib/units';
import { figures, tr, getLocale } from '@/lib/i18n';

const when = (value) => fromDb(value).toLocaleString(getLocale(), { dateStyle: 'short', timeStyle: 'short' });

function Empty({ icon: Icon, children }) {
  return <div className="rounded-xl border border-dashed px-6 py-12 text-center text-muted-foreground"><Icon className="mx-auto mb-3 h-10 w-10" /><p className="mx-auto max-w-lg">{children}</p></div>;
}

/** Recipes, what is made in advance, and what is lost (electron/production/recipes.cjs). */
export default function Production({ enabledModules }) {
  const { canCreate, canUpdate } = usePermissions('production');
  const { moneyCents } = useMoney();
  const [data, setData] = useState(null); // { products, productions, losses }
  const [tab, setTab] = useState('recipes');
  const [query, setQuery] = useState('');
  const [dialog, setDialog] = useState(null); // { kind, product? }
  const batches = isModuleSetEnabled(['serial-batch'], enabledModules);
  const load = useCallback(async () => {
    try {
      setData(await window.electronAPI.productionList());
    } catch (error) {
      toast.error(tr('Les recettes ne se chargent pas'), { description: reasonOf(error) });
    }
  }, []);
  useEffect(() => { load(); }, [load]);
  if (!data) return null;

  const { products, productions, losses } = data;
  const byId = new Map(products.map((product) => [product.id, product]));
  const match = (name) => query.trim() === '' || fold(name).includes(fold(query));
  const recipes = products.filter((product) => product.recipe);
  const used = new Set(recipes.flatMap((product) => product.recipe.items.map((item) => item.productId)));
  const ingredients = products.filter((product) => product.ingredient || used.has(product.id));
  const low = ingredients.filter((product) => product.managed && (product.stock <= 0 || (product.threshold > 0 && product.stock <= product.threshold)));
  const today = productions.filter((row) => row.today && !row.cancelled);
  const close = () => setDialog(null);
  /** Runs a change; closes and says so when it went through. */
  const act = (work, message) => async (values) => {
    const result = await work(values);
    if (result.ok) {
      close();
      toast.success(message);
      await load();
    }
    return result;
  };
  const saveIngredient = async (values) => {
    const result = await window.electronAPI.productionIngredientSave(values);
    if (result.ok) await load();
    return result;
  };
  const cancel = async (row) => {
    try {
      const result = await window.electronAPI.productionCancel(row.id);
      if (!result.ok) { toast.error(result.message); return; }
      toast.success(tr('Production annulée, le stock est corrigé'));
      load();
    } catch (error) {
      toast.error(tr('Production non annulée'), { description: reasonOf(error) });
    }
  };
  const feed = [...productions.map((row) => ({ ...row, key: `p${row.id}` })), ...losses.map((row) => ({ ...row, loss: true, key: `l${row.id}` }))].filter((row) => match(row.name)).sort((a, b) => (a.at < b.at ? 1 : -1));

  return (
    <div className="space-y-4" data-testid="production">
      <PageHeader title={tr('Production et recettes')} subtitle={tr('Ce que vous préparez, avec quoi, et ce que cela vous coûte')}>
        {canCreate ? <Button variant="outline" className="h-11" data-testid="loss-add" onClick={() => setDialog({ kind: 'loss' })}><Trash2 className="me-1.5 h-4 w-4" />{' '}{tr('Noter une perte')}</Button> : null}
        {canUpdate ? <Button className="h-11" data-testid="recipe-add" onClick={() => setDialog({ kind: 'recipe' })}><Plus className="me-1.5 h-4 w-4" />{' '}{tr('Nouvelle recette')}</Button> : null}
      </PageHeader>
      <StatStrip
        items={[
          { label: tr('Recettes'), value: recipes.length },
          { label: tr('Ingrédients à racheter'), value: low.length, tone: low.length ? 'warning' : undefined, onClick: () => setTab('ingredients'), active: false },
          { label: tr('Produit aujourd\'hui'), value: moneyCents(today.reduce((sum, row) => sum + row.costCents, 0)) },
          { label: tr('Perdu aujourd\'hui'), value: moneyCents(losses.filter((row) => row.today).reduce((sum, row) => sum + row.costCents, 0)) },
        ]}
      />
      <PageTabs value={tab} onChange={setTab} tabs={[{ id: 'recipes', label: tr('Recettes'), icon: BookOpen, count: recipes.length }, { id: 'ingredients', label: tr('Ingrédients'), icon: Wheat, count: ingredients.length }, { id: 'history', label: tr('Fournées et pertes'), icon: Factory }]}>
        {tab === 'ingredients' && canUpdate ? <Button variant="outline" className="h-11" data-testid="ingredient-add" onClick={() => setDialog({ kind: 'ingredient' })}><Plus className="me-1.5 h-4 w-4" />{' '}{tr('Ingrédient')}</Button> : null}
      </PageTabs>
      <SearchField value={query} onChange={setQuery} placeholder={tr('Chercher par nom')} />

      {tab === 'recipes' ? (recipes.length === 0 ? <Empty icon={ChefHat}>{tr('Aucune recette pour l\'instant. Choisissez un plat, dites ce qu\'il contient : ses ingrédients sortiront du stock à chaque vente, et vous verrez ce qu\'il vous rapporte.')}</Empty> : (
        <ListFrame>
          <ul className="divide-y">
            {recipes.filter((product) => match(product.name)).map((product) => {
              const { recipe } = product;
              const margin = marginOf(product.priceCents, product.costCents);
              return (
                <li key={product.id} data-testid="recipe-row" className="flex flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3">
                  <div className="min-w-0 flex-1 basis-64">
                    <p className="truncate font-semibold">{product.name}<span className="ms-2 rounded-md bg-muted px-2 py-0.5 text-[13px] font-medium text-muted-foreground">{recipe.mode === 'sale' ? tr('À la commande') : tr('À l\'avance')}</span></p>
                    <p className="line-clamp-2 text-sm text-muted-foreground">{recipe.made === 1 ? '' : tr('Pour {v} : ', { v: quantityText(recipe.made, product.unit) })}{recipe.items.map((item) => `${byId.get(item.productId)?.name} ${needText(item.quantity, byId.get(item.productId)?.unit)}`).join(', ')}</p>
                  </div>
                  <div className="text-end text-sm tabular-nums"><p>{tr('Revient à')}{' '}<strong>{product.costCents ? moneyCents(product.costCents) : '—'}</strong></p>{product.ingredient ? null : <p className="text-muted-foreground">{tr('Vendu {v}', { v: moneyCents(product.priceCents) })}{margin !== null ? <span className={margin < 0 ? 'font-semibold text-destructive' : ''}>{tr(', marge {margin} %', { margin })}</span> : null}</p>}</div>
                  <div className="w-36 text-end text-sm tabular-nums">
                    {recipe.mode === 'batch' ? <p><strong>{quantityText(product.stock, product.unit)}</strong>{' '}{tr('en stock')}</p> : null}
                    {recipe.possible !== null ? <p className={recipe.possible === 0 ? 'font-semibold text-destructive' : 'text-muted-foreground'}>{tr('De quoi en faire {v}', { v: quantityText(recipe.possible, product.unit) })}</p> : null}
                  </div>
                  <div className="flex gap-2">
                    {recipe.mode === 'batch' && canCreate ? <Button className="h-11" onClick={() => setDialog({ kind: 'make', product })}>{tr('Produire')}</Button> : null}
                    {canUpdate ? <Button variant="outline" className="h-11" onClick={() => setDialog({ kind: 'recipe', product })}>{tr('Modifier')}</Button> : null}
                  </div>
                </li>
              );
            })}
          </ul>
        </ListFrame>
      )) : null}

      {tab === 'ingredients' ? (ingredients.length === 0 ? <Empty icon={Wheat}>{tr('Farine, tomates, emballages : ce que vous achetez pour préparer, et que personne n\'achète tel quel. Un produit déjà en vente peut aussi servir d\'ingrédient.')}</Empty> : (
        <ListFrame>
          <ul className="divide-y">
            {ingredients.filter((product) => match(product.name)).map((product) => (
              <li key={product.id} data-testid="ingredient-row" className="flex flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3">
                <div className="min-w-0 flex-1 basis-56"><p className="truncate font-semibold">{product.name}</p><p className="text-sm text-muted-foreground">{product.costCents ? `${moneyCents(product.costCents)} ${product.unit ? tr('par {unit}', { unit: product.unit }) : tr('la pièce')}` : tr('Sans prix d\'achat')}{product.ingredient ? '' : tr(', aussi en vente')}</p></div>
                <span className={`font-bold tabular-nums ${low.includes(product) ? 'text-warning' : ''}`}>{product.managed ? quantityText(product.stock, product.unit) : tr('Non suivi')}</span>
                {canUpdate && product.ingredient ? <Button variant="outline" className="h-11" onClick={() => setDialog({ kind: 'ingredient', product })}>{tr('Modifier')}</Button> : null}
              </li>
            ))}
          </ul>
        </ListFrame>
      )) : null}

      {tab === 'history' ? (feed.length === 0 ? <Empty icon={Factory}>{tr('Les fournées que vous enregistrez et ce que vous jetez s\'affichent ici.')}</Empty> : (
        <ListFrame>
          <ul className="divide-y">
            {feed.map((row) => (
              <li key={row.key} data-testid="history-row" className={`flex flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3 ${row.cancelled ? 'opacity-60' : ''}`}>
                <div className="min-w-0 flex-1 basis-56"><p className="truncate font-semibold">{row.name}</p><p className="text-sm text-muted-foreground">{when(row.at)}{row.by ? `, ${row.by}` : ''}{row.loss ? `, ${tr(row.reason)}` : ''}</p></div>
                <span className={`rounded-md px-2 py-1 text-[13px] font-semibold ${row.loss ? 'bg-destructive-soft text-destructive' : row.cancelled ? 'bg-muted text-muted-foreground' : 'bg-success-soft text-success'}`}>{row.loss ? tr('Perte') : row.cancelled ? tr('Annulée') : tr('Fournée')}</span>
                <span className="w-24 text-end font-bold tabular-nums">{figures(`${row.loss ? '−' : '+'}${quantityText(row.quantity, row.unit)}`)}</span>
                <span className="w-24 text-end text-sm tabular-nums text-muted-foreground">{moneyCents(row.costCents)}</span>
                {!row.loss && !row.cancelled && canUpdate ? <Button variant="outline" className="h-11" onClick={() => cancel(row)}>{tr('Annuler')}</Button> : null}
              </li>
            ))}
          </ul>
        </ListFrame>
      )) : null}

      {dialog?.kind === 'recipe' ? <RecipeDialog product={dialog.product} products={products} money={moneyCents} onSaveIngredient={saveIngredient} onSave={act(window.electronAPI.productionRecipeSave, tr('Recette enregistrée'))} onRemove={() => act(window.electronAPI.productionRecipeDelete, tr('Recette supprimée'))(dialog.product.id)} onClose={close} /> : null}
      {dialog?.kind === 'ingredient' ? <IngredientDialog ingredient={dialog.product} onSave={saveIngredient} onSaved={() => { close(); toast.success(tr('Ingrédient enregistré')); }} onClose={close} /> : null}
      {dialog?.kind === 'make' ? <MakeDialog product={dialog.product} batches={batches} onSave={act(window.electronAPI.productionMake, tr('Production enregistrée'))} onClose={close} /> : null}
      {dialog?.kind === 'loss' ? <LossDialog products={products} onSave={act(window.electronAPI.productionLoss, tr('Perte enregistrée'))} onClose={close} /> : null}
    </div>
  );
}
