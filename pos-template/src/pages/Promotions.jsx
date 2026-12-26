import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import { ListFrame, PageHeader, StatStrip } from '../components/PageKit';
import PromotionDialog from '../components/PromotionDialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '../components/ui/alert-dialog';
import { Button } from '../components/ui/button';
import { Switch } from '../components/ui/switch';
import { usePermissions } from '../contexts/PermissionsContext';
import { useMoney } from '../hooks/useMoney';
import { plainError } from '../lib/loyalty';
import { offerText, scopeText, statusOf, whenText } from '../lib/promotions';
import { soldRows } from '../lib/productVariants';
import { tr } from '@/lib/i18n';

const TONES = { on: 'bg-success/15 text-success', soon: 'bg-warning/15 text-warning', off: 'bg-muted text-muted-foreground' };
/** « Pas à cette heure » becomes « En cours » without a click. */
const REFRESH_MS = 60000;
const todayText = () => { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`; };

/** The shop's offers and coupon codes (electron/sales/promotions.cjs). */
export default function Promotions() {
  const { canUpdate, canDelete } = usePermissions('products');
  const { moneyCents, currency } = useMoney();
  const [promotions, setPromotions] = useState(null);
  const [products, setProducts] = useState([]);
  const [editing, setEditing] = useState(null); // {} or { promotion }
  const [removing, setRemoving] = useState(null);

  const load = useCallback(async () => {
    try {
      const [offers, rows] = await Promise.all([window.electronAPI.posPromotions(), window.electronAPI.getProducts()]);
      setPromotions(offers);
      // An offer on a T-shirt is an offer on all its sizes.
      setProducts(soldRows(rows || []).filter((row) => !row.parent_id && Number(row.on_sale ?? 1) !== 0));
    } catch (error) {
      setPromotions((now) => now ?? []);
      toast.error(tr('Les promotions ne se chargent pas'), { description: plainError(error) });
    }
  }, []);
  useEffect(() => {
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);

  const names = useMemo(() => new Map(products.map((product) => [String(product.id), product.name])), [products]);
  const families = useMemo(() => [...new Set(products.map((product) => product.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr')), [products]);
  const save = async (values) => {
    const result = await window.electronAPI.posPromotionSave(values);
    if (result.ok) { setEditing(null); await load(); toast.success(tr('Promotion enregistrée')); }
    return result;
  };
  const turn = async (promotion, active) => {
    setPromotions((now) => now.map((other) => (other.id === promotion.id ? { ...other, active } : other)));
    try {
      const result = await window.electronAPI.posPromotionSave({ ...promotion, active });
      if (!result.ok) toast.error(result.message);
    } catch (error) {
      toast.error(plainError(error));
    }
    load();
  };
  const remove = async () => {
    const { id } = removing;
    setRemoving(null);
    await window.electronAPI.posPromotionDelete(id).catch((error) => toast.error(plainError(error)));
    load();
  };

  if (!promotions) return null;
  const today = todayText();
  return (
    <div className="space-y-4">
      <PageHeader title={tr('Promotions')} subtitle={tr('La caisse les applique toute seule. Un article ne prend qu\'une promotion : la meilleure pour le client.')}>
        {canUpdate ? <Button className="h-11" data-testid="promotion-add" onClick={() => setEditing({})}><Plus className="me-2 h-4 w-4" />{' '}{tr('Nouvelle promotion')}</Button> : null}
      </PageHeader>
      <StatStrip
        items={[
          { label: tr('En cours'), value: promotions.filter((one) => one.running).length },
          { label: tr('Avec un code'), value: promotions.filter((one) => one.code).length },
          { label: tr('Utilisations'), value: promotions.reduce((sum, one) => sum + one.uses, 0) },
          { label: tr('Remises données'), value: moneyCents(promotions.reduce((sum, one) => sum + one.givenCents, 0)) },
        ]}
      />
      {promotions.length === 0 ? (
        <p className="rounded-xl border border-dashed px-6 py-12 text-center text-muted-foreground">{tr('Aucune promotion pour l\'instant. Exemples : 20 % sur les boissons de 15:00 à 17:00, 3 articles pour le prix de 2, 5 % avec le code BIENVENUE.')}</p>
      ) : (
        <ListFrame>
          <ul className="divide-y">
            {promotions.map((promotion) => {
              const status = statusOf(promotion, today);
              return (
                <li key={promotion.id} data-testid="promotion-row" className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                  <div className="min-w-0 flex-1 basis-72">
                    <p className="flex flex-wrap items-center gap-2">
                      <span className="truncate font-semibold">{promotion.name}</span>
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONES[status.tone]}`}>{status.label}</span>
                      {promotion.code ? <span className="rounded border border-dashed px-2 py-0.5 text-xs font-semibold tabular-nums">{tr('Code {code}', { code: promotion.code })}</span> : null}
                    </p>
                    <p className="text-sm text-muted-foreground">{offerText(promotion, moneyCents)} · {scopeText(promotion, names)}</p>
                    <p className="text-sm text-muted-foreground">{whenText(promotion)}</p>
                  </div>
                  <div className="text-end text-sm tabular-nums">
                    <p className="font-semibold">{tr('{uses}{v} ticket{v2}', { uses: promotion.uses, v: promotion.maxUses ? ` / ${promotion.maxUses}` : '', v2: promotion.uses > 1 ? 's' : '' })}</p>
                    <p className="text-muted-foreground">{tr('{v} de remise', { v: moneyCents(promotion.givenCents) })}</p>
                  </div>
                  {canUpdate ? <Switch aria-label={`${promotion.active ? tr('Arrêter') : tr('Relancer')} ${promotion.name}`} checked={promotion.active} onCheckedChange={(on) => turn(promotion, on)} /> : null}
                  {canUpdate ? <Button variant="outline" className="h-10" onClick={() => setEditing({ promotion })}><Pencil className="me-2 h-4 w-4" />{' '}{tr('Modifier')}</Button> : null}
                  {canDelete ? <Button variant="ghost" size="icon" className="h-10 w-10 text-muted-foreground hover:text-destructive" aria-label={tr('Supprimer {name}', { name: promotion.name })} onClick={() => setRemoving(promotion)}><Trash2 className="h-4 w-4" /></Button> : null}
                </li>
              );
            })}
          </ul>
        </ListFrame>
      )}

      {editing ? <PromotionDialog promotion={editing.promotion} products={products} families={families} currency={currency} money={moneyCents} onSave={save} onClose={() => setEditing(null)} /> : null}
      <AlertDialog open={Boolean(removing)} onOpenChange={(open) => { if (!open) setRemoving(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{tr('Supprimer « {name} » ?', { name: removing?.name })}</AlertDialogTitle>
            <AlertDialogDescription>{tr('La caisse ne l\'appliquera plus. Les tickets passés ne changent pas.')}</AlertDialogDescription>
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
