import { useCallback, useEffect, useState } from 'react';
import { Gift, Pencil, Plus, SlidersHorizontal, Trash2, Users } from 'lucide-react';
import { toast } from 'sonner';

import { LoyaltySettings, PointsDialog, RewardDialog } from '../components/LoyaltyDialogs';
import { ListFrame, PageHeader, PageTabs, SearchField, StatStrip } from '../components/PageKit';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '../components/ui/alert-dialog';
import { Button } from '../components/ui/button';
import { Switch } from '../components/ui/switch';
import { usePermissions } from '../contexts/PermissionsContext';
import { useMoney } from '../hooks/useMoney';
import { levelOf, levelPoints, plainError, rewardText, ruleText } from '../lib/loyalty';
import { tr, getLocale } from '@/lib/i18n';

const fold = (value) => String(value || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const EMPTY = 'rounded-xl border border-dashed px-6 py-12 text-center text-muted-foreground';
const SHOWN = 200;

/** The loyalty programme: who has points, what they buy, and the rule (electron/sales/loyalty.cjs). */
export default function Loyalty() {
  const { canUpdate, canDelete } = usePermissions('loyalty');
  const { moneyCents, currency } = useMoney();
  const [customers, setCustomers] = useState([]);
  const [setup, setSetup] = useState(null); // { program, rewards }
  const [products, setProducts] = useState([]);
  const [tab, setTab] = useState('customers');
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState(null); // {} or { reward }
  const [removing, setRemoving] = useState(null);
  const [opened, setOpened] = useState(null); // a customer's id

  const load = useCallback(async () => {
    try {
      const [people, loyalty] = await Promise.all([window.electronAPI.getCustomers(), window.electronAPI.posLoyalty()]);
      setCustomers(people || []);
      setSetup(loyalty);
    } catch (error) {
      toast.error(tr('La fidélité ne se charge pas'), { description: plainError(error) });
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const edit = async (reward) => {
    const catalogue = await window.electronAPI.posCatalog().catch(() => ({ products: [] }));
    // A free T-shirt is the item, whatever its size.
    setProducts(catalogue.products.filter((product) => !product.parentId));
    setEditing({ reward });
  };
  /** Runs a change, reloads what is on screen, and gives the result back to the dialog. */
  const change = (work, done) => async (values) => {
    const result = await work(values);
    if (result.ok) { done?.(); await load(); toast.success(tr('Enregistré')); }
    return result;
  };
  const putOn = async (reward, active) => {
    setSetup((now) => ({ ...now, rewards: now.rewards.map((other) => (other.id === reward.id ? { ...other, active } : other)) }));
    try {
      const result = await window.electronAPI.posLoyaltyRewardSave({ ...reward, productId: reward.productId ? Number(reward.productId) : null, active });
      if (!result.ok) { toast.error(result.message); load(); }
    } catch (error) {
      toast.error(plainError(error));
      load();
    }
  };
  const remove = async () => {
    const reward = removing;
    setRemoving(null);
    await window.electronAPI.posLoyaltyRewardDelete(reward.id).catch((error) => toast.error(plainError(error)));
    load();
  };

  if (!setup) return null;
  const { program, rewards } = setup;
  const needle = fold(query);
  const found = customers
    .filter((customer) => fold(`${customer.name} ${customer.phone || ''}`).includes(needle))
    .sort((a, b) => (b.loyalty_points || 0) - (a.loyalty_points || 0));
  const inUse = rewards.filter((reward) => reward.active);
  const cheapest = Math.min(...inUse.map((reward) => reward.cost));
  const total = customers.reduce((sum, customer) => sum + (customer.loyalty_points || 0), 0);
  const customer = customers.find((candidate) => candidate.id === opened);

  return (
    <div className="space-y-4">
      <PageHeader title={tr('Fidélité')} subtitle={ruleText(program, moneyCents)}>
        {tab === 'rewards' && canUpdate ? <Button className="h-11" data-testid="reward-add" onClick={() => edit(undefined)}><Plus className="me-2 h-4 w-4" />{' '}{tr('Nouvelle récompense')}</Button> : null}
      </PageHeader>
      <StatStrip
        items={[
          { label: tr('Clients avec des points'), value: customers.filter((one) => one.loyalty_points > 0).length },
          { label: tr('Points à utiliser'), value: total.toLocaleString(getLocale()) },
          { label: tr('Peuvent avoir une récompense'), value: customers.filter((one) => (one.loyalty_points || 0) >= cheapest).length },
          { label: tr('Récompenses proposées'), value: inUse.length },
        ]}
      />
      <PageTabs value={tab} onChange={(next) => { setTab(next); setOpened(null); }} tabs={[
        { id: 'customers', label: tr('Clients'), icon: Users, count: customers.length },
        { id: 'rewards', label: tr('Récompenses'), icon: Gift, count: rewards.length },
        { id: 'settings', label: tr('Réglages'), icon: SlidersHorizontal },
      ]} />

      {tab === 'customers' ? (
        customers.length === 0 ? (
          <p className={EMPTY}>{tr('Aucun client pour l\'instant. Ajoutez-les dans la page Clients, ou à la caisse avec « Choisir un client ».')}</p>
        ) : (
          <>
            <SearchField value={query} onChange={setQuery} placeholder={tr('Nom ou téléphone')} />
            <ListFrame>
              <ul className="divide-y">
                {found.slice(0, SHOWN).map((one) => {
                  const level = levelOf(levelPoints(one), program.levels);
                  return (
                    <li key={one.id}>
                      <button type="button" data-testid="loyalty-customer" onClick={() => setOpened(one.id)} className="flex min-h-14 w-full items-center gap-4 px-4 py-2 text-start hover:bg-muted/50">
                        <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{one.name}</span><span className="block text-sm text-muted-foreground">{one.phone || tr('Sans téléphone')}</span></span>
                        <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${level.color}`}>{tr(level.name)}</span>
                        <span className="w-24 text-end font-bold tabular-nums">{tr('{v} pts', { v: one.loyalty_points || 0 })}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              {found.length === 0 ? <p className="px-4 py-10 text-center text-muted-foreground">{tr('Personne pour « {query} »', { query })}</p> : null}
              {found.length > SHOWN ? <p className="border-t px-4 py-3 text-sm text-muted-foreground">{tr('Les {SHOWN} premiers. Cherchez un nom pour voir les autres.', { SHOWN })}</p> : null}
            </ListFrame>
          </>
        )
      ) : tab === 'rewards' ? (
        rewards.length === 0 ? (
          <p className={EMPTY}>{tr('Aucune récompense pour l\'instant. Exemple : un café offert pour 50 points.')}</p>
        ) : (
          <ListFrame>
            <ul className="divide-y">
              {rewards.map((reward) => (
                <li key={reward.id} data-testid="reward-row" className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                  <div className={`min-w-0 flex-1 basis-56 ${reward.active ? '' : 'opacity-60'}`}><p className="truncate font-semibold">{reward.name}</p><p className={`text-sm ${reward.type === 'product' && !reward.productName ? 'text-warning' : 'text-muted-foreground'}`}>{rewardText(reward, moneyCents)}</p></div>
                  <span className="font-bold tabular-nums">{tr('{cost} pts', { cost: reward.cost })}</span>
                  {canUpdate ? <label className="flex h-10 cursor-pointer items-center gap-2 text-sm font-medium"><Switch checked={reward.active} onCheckedChange={(on) => putOn(reward, on)} /> {reward.active ? tr('Proposée') : tr('Arrêtée')}</label> : null}
                  {canUpdate ? <Button variant="outline" className="h-10" onClick={() => edit(reward)}><Pencil className="me-2 h-4 w-4" />{' '}{tr('Modifier')}</Button> : null}
                  {canDelete ? <Button variant="ghost" size="icon" className="h-10 w-10 text-muted-foreground hover:text-destructive" aria-label={tr('Supprimer {name}', { name: reward.name })} onClick={() => setRemoving(reward)}><Trash2 className="h-4 w-4" /></Button> : null}
                </li>
              ))}
            </ul>
          </ListFrame>
        )
      ) : (
        <LoyaltySettings program={program} currency={currency} readOnly={!canUpdate} onSave={change((values) => window.electronAPI.posLoyaltySave(values))} />
      )}

      {editing ? <RewardDialog reward={editing.reward} products={products} currency={currency} onSave={change((values) => window.electronAPI.posLoyaltyRewardSave(values), () => setEditing(null))} onClose={() => setEditing(null)} /> : null}
      {customer ? <PointsDialog key={`${customer.id}-${customer.loyalty_points}`} customer={customer} canAdjust={canUpdate} onSave={change((values) => window.electronAPI.posLoyaltyAdjust(values))} onClose={() => setOpened(null)} /> : null}
      <AlertDialog open={Boolean(removing)} onOpenChange={(open) => { if (!open) setRemoving(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{tr('Supprimer « {name} » ?', { name: removing?.name })}</AlertDialogTitle>
            <AlertDialogDescription>{tr('La caisse ne la proposera plus. Les ventes passées et les points des clients ne changent pas.')}</AlertDialogDescription>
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
