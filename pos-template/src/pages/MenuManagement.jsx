import { useCallback, useEffect, useState } from 'react';
import { Pencil, Plus, SlidersHorizontal, Trash2, UtensilsCrossed } from 'lucide-react';
import { toast } from 'sonner';

import { MenuDialog, OptionGroupDialog } from '../components/MenuSetupDialogs';
import { PageHeader, PageTabs } from '../components/PageKit';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '../components/ui/alert-dialog';
import { Button } from '../components/ui/button';
import { Switch } from '../components/ui/switch';
import { usePermissions } from '../contexts/PermissionsContext';
import { useMoney } from '../hooks/useMoney';
import { ruleOf } from '../lib/productOptions';
import { tr } from '@/lib/i18n';

const EMPTY = { menus: [], groups: [], products: [], families: [] };
const plain = (error) => String(error?.message || error).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');

/** Where the owner prepares the set menus and the choices the till asks (electron/sales/productOptions.cjs). */
export default function MenuManagement() {
  const { canCreate, canUpdate, canDelete } = usePermissions('products');
  const { moneyCents, currency } = useMoney();
  const [setup, setSetup] = useState(null);
  const [tab, setTab] = useState('menus');
  const [editing, setEditing] = useState(null);
  const [removing, setRemoving] = useState(null);

  const load = useCallback(async () => {
    try {
      setSetup(await window.electronAPI.posOptionsSetup());
    } catch (error) {
      setSetup((now) => now ?? EMPTY);
      toast.error(tr('Les menus ne se chargent pas'), { description: plain(error) });
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const saved = (save) => async (values) => {
    const result = await save(values);
    if (result.ok) { setEditing(null); await load(); toast.success(tr('Enregistré')); }
    return result;
  };
  const remove = async () => {
    const group = removing;
    setRemoving(null);
    try {
      const result = await window.electronAPI.posOptionsDelete(group.id);
      if (!result.ok) toast.error(result.message);
    } catch (error) {
      toast.error(plain(error));
    }
    load();
  };
  const putOnSale = async (menu, onSale) => {
    setSetup((now) => ({ ...now, menus: now.menus.map((other) => (other.id === menu.id ? { ...other, onSale } : other)) }));
    await window.electronAPI.posMenuOnSale(menu.id, onSale).catch((error) => { toast.error(plain(error)); load(); });
  };

  if (!setup) return null;
  const { menus, groups, products, families } = setup;
  const names = (ids) => ids.map((id) => products.find((product) => product.id === id)?.name).filter(Boolean);
  const onMenus = tab === 'menus';
  const noProducts = products.length === 0;

  return (
    <div className="space-y-4">
      <PageHeader title={tr('Menus et suppléments')} subtitle={tr('Les formules à prix fixe, et les choix demandés à la caisse')}>
        {(onMenus ? canCreate : canUpdate) && !noProducts ? (
          <Button className="h-11" data-testid="menu-add" onClick={() => setEditing({ type: tab })}><Plus className="me-2 h-4 w-4" /> {onMenus ? tr('Nouveau menu') : tr('Nouveaux choix')}</Button>
        ) : null}
      </PageHeader>
      <PageTabs value={tab} onChange={setTab} tabs={[
        { id: 'menus', label: tr('Menus'), icon: UtensilsCrossed, count: menus.length },
        { id: 'groups', label: tr('Suppléments et choix'), icon: SlidersHorizontal, count: groups.length },
      ]} />

      {noProducts ? (
        <p className="rounded-xl border border-dashed px-6 py-12 text-center text-muted-foreground">{tr('Ajoutez d\'abord vos produits : les menus et les choix se font avec eux.')}</p>
      ) : onMenus ? (
        menus.length === 0 ? (
          <p className="rounded-xl border border-dashed px-6 py-12 text-center text-muted-foreground">{tr('Aucun menu pour l\'instant. Exemple : « Menu midi » à prix fixe, avec un plat et une boisson au choix.')}</p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {menus.map((menu) => (
              <article key={menu.id} data-testid="menu-card" className={`flex flex-col rounded-xl border bg-card p-4 ${menu.onSale ? '' : 'opacity-70'}`}>
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1"><h2 className="truncate text-lg font-bold leading-tight">{menu.name}</h2><p className="text-sm text-muted-foreground">{menu.family}</p></div>
                  <span className="text-lg font-bold tabular-nums">{moneyCents(menu.priceCents)}</span>
                </div>
                <dl className="mt-3 flex-1 space-y-2 border-t pt-3 text-sm">
                  {menu.steps.map((step) => (
                    <div key={step.id}><dt className="font-semibold">{step.name}</dt><dd className="line-clamp-2 text-muted-foreground">{step.options.map((option) => option.name + (option.priceCents ? ` (+ ${moneyCents(option.priceCents)})` : '')).join(', ')}</dd></div>
                  ))}
                </dl>
                {canUpdate ? (
                  <div className="mt-3 flex items-center justify-between border-t pt-3">
                    <label className="flex h-10 cursor-pointer items-center gap-2 text-sm font-medium"><Switch checked={menu.onSale} onCheckedChange={(on) => putOnSale(menu, on)} /> {menu.onSale ? tr('En vente') : tr('Hors vente')}</label>
                    <Button variant="outline" className="h-10" onClick={() => setEditing({ type: 'menus', item: menu })}><Pencil className="me-2 h-4 w-4" />{' '}{tr('Modifier')}</Button>
                  </div>
                ) : null}
              </article>
            ))}
          </div>
        )
      ) : groups.length === 0 ? (
        <p className="rounded-xl border border-dashed px-6 py-12 text-center text-muted-foreground">{tr('Aucun choix pour l\'instant. Exemple : « Suppléments » pour les sandwichs, avec fromage, œuf ou sans oignon.')}</p>
      ) : (
        <ul data-pg="list" className="divide-y overflow-hidden rounded-xl border bg-card">
          {groups.map((group) => (
            <li key={group.id} data-testid="group-row" className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
              <div className="min-w-0 flex-1 basis-64">
                <p className="font-semibold">{group.name} <span className="font-normal text-muted-foreground">{ruleOf(group)}</span></p>
                <p className="text-sm">{group.options.map((option) => option.name + (option.priceCents ? ` (+ ${moneyCents(option.priceCents)})` : '')).join(', ')}</p>
                <p className={`truncate text-sm ${group.productIds.length ? 'text-muted-foreground' : 'text-warning'}`}>{group.productIds.length ? tr('Pour {v}', { v: names(group.productIds).join(', ') }) : tr('Aucun produit concerné : ces choix ne s\'affichent nulle part')}</p>
              </div>
              {canUpdate ? <Button variant="outline" className="h-10" onClick={() => setEditing({ type: 'groups', item: group })}><Pencil className="me-2 h-4 w-4" />{' '}{tr('Modifier')}</Button> : null}
              {canDelete ? <Button variant="ghost" size="icon" className="h-10 w-10 text-muted-foreground hover:text-destructive" aria-label={tr('Supprimer {name}', { name: group.name })} onClick={() => setRemoving(group)}><Trash2 className="h-4 w-4" /></Button> : null}
            </li>
          ))}
        </ul>
      )}

      {editing?.type === 'menus' ? <MenuDialog menu={editing.item} products={products} families={families} currency={currency} onSave={saved((menu) => window.electronAPI.posMenuSave(menu))} onClose={() => setEditing(null)} /> : null}
      {editing?.type === 'groups' ? <OptionGroupDialog group={editing.item} products={products} currency={currency} onSave={saved((group) => window.electronAPI.posOptionsSave(group))} onClose={() => setEditing(null)} /> : null}
      <AlertDialog open={Boolean(removing)} onOpenChange={(open) => { if (!open) setRemoving(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{tr('Supprimer « {name} » ?', { name: removing?.name })}</AlertDialogTitle>
            <AlertDialogDescription>{tr('La caisse ne proposera plus ces choix. Les ventes passées ne changent pas.')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{tr('Annuler')}</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={remove}>{tr('Supprimer')}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
