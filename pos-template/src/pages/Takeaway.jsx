import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bike, Check, MapPin, Phone, Plus, RotateCcw, ShoppingBag, Wallet } from 'lucide-react';
import { toast } from 'sonner';

import KitchenState from '../components/KitchenState';
import { PageHeader } from '../components/PageKit';
import { Button } from '../components/ui/button';
import { usePermissions } from '../contexts/PermissionsContext';
import { useMoney } from '../hooks/useMoney';
import { quantityText } from '../lib/units';
import { tr } from '@/lib/i18n';

const REFRESH_MS = 15000;
const COLUMNS = [
  { id: 'unpaid', title: tr('À encaisser'), empty: tr('Aucune commande en attente de paiement.') },
  { id: 'preparing', title: tr('En préparation'), empty: tr('Rien en préparation.') },
  { id: 'ready', title: tr('Prêtes'), empty: tr('Aucune commande à remettre.') },
  { id: 'done', title: tr('Remises aujourd\'hui'), empty: tr('Aucune commande remise aujourd\'hui.') },
];

/**
 * Takeaway and delivery orders, from the order taken to the order handed over. They are made
 * and paid on the sale screen (its « À emporter » / « Livraison » buttons); the kitchen moves
 * them to « Prêtes ».
 */
export default function Takeaway() {
  const navigate = useNavigate();
  const { canCreate, canUpdate } = usePermissions('sales');
  const { moneyCents } = useMoney();
  const [orders, setOrders] = useState(null);

  const load = useCallback(async () => {
    try {
      setOrders(await window.electronAPI.posTakeawayOrders());
    } catch (error) {
      setOrders((now) => now ?? []);
      toast.error(tr('Les commandes ne se chargent pas'), { id: 'takeaway', description: String(error?.message || error).replace(/^Error invoking remote method '[^']+': (Error: )?/, '') });
    }
  }, []);
  useEffect(() => {
    load();
    const timer = setInterval(load, REFRESH_MS);
    window.addEventListener('sale-refunded', load);
    return () => { clearInterval(timer); window.removeEventListener('sale-refunded', load); };
  }, [load]);

  const handOver = async (order, done) => {
    await window.electronAPI.posTakeawayHandover(order.id, done).catch((error) => toast.error(tr('La commande n\'a pas changé'), { description: error?.message }));
    load();
  };

  const card = (order) => (
    <article key={`${order.paid}-${order.id}`} data-testid="takeaway-order" className="rounded-xl border bg-card p-4">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-lg font-bold leading-tight">{order.name || order.number || tr('Sans nom')}</p>
          <p className="mt-0.5 flex items-center gap-1.5 text-sm text-muted-foreground">
            {order.type === 'delivery' ? <Bike className="h-4 w-4" /> : <ShoppingBag className="h-4 w-4" />}
            {order.type === 'delivery' ? tr('Livraison') : tr('À emporter')}, {order.time}{order.name && order.number ? `, ${order.number}` : ''}
          </p>
        </div>
        <span className="shrink-0 text-lg font-bold tabular-nums">{moneyCents(order.totalCents)}</span>
      </div>
      {order.phone || order.address ? (
        <div className="mt-2 space-y-1 text-sm">
          {order.phone ? <p className="flex items-center gap-1.5"><Phone className="h-4 w-4 text-muted-foreground" /> <bdi dir="ltr">{order.phone}</bdi></p> : null}
          {order.address ? <p className="flex items-start gap-1.5"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" /> {order.address}</p> : null}
        </div>
      ) : null}
      <ul className="mt-3 space-y-1 border-t pt-3 text-[15px]">
        {order.lines.map((line, index) => (
          <li key={index} className="flex gap-2">
            <span className="min-w-7 shrink-0 text-end font-bold tabular-nums">{line.unit ? quantityText(line.quantity, line.unit) : `${line.quantity}×`}</span>
            <span className="min-w-0">{line.name}{line.detail ? <span className="block text-sm text-muted-foreground">{line.detail}</span> : null}</span>
          </li>
        ))}
      </ul>
      {order.state === 'unpaid' ? <KitchenState order={order} className="mt-3" /> : null}
      {order.state === 'unpaid' && canCreate && canUpdate ? (
        <Button className="mt-3 h-11 w-full" onClick={() => navigate('/sales', { state: { table: { ticketId: order.id } } })}><Wallet className="me-2 h-4 w-4" />{' '}{tr('Ouvrir et encaisser')}</Button>
      ) : null}
      {(order.state === 'ready' || order.state === 'preparing') && canUpdate ? (
        <Button variant={order.state === 'ready' ? 'default' : 'outline'} className="mt-3 h-11 w-full" onClick={() => handOver(order, true)}>
          <Check className="me-2 h-4 w-4" /> {order.type === 'delivery' ? tr('Partie en livraison') : tr('Remise au client')}
        </Button>
      ) : null}
      {order.state === 'done' && canUpdate ? (
        <Button variant="ghost" className="mt-2 h-10 w-full text-muted-foreground" onClick={() => handOver(order, false)}><RotateCcw className="me-2 h-4 w-4" />{' '}{tr('Remettre dans la liste')}</Button>
      ) : null}
    </article>
  );

  return (
    <div className="space-y-4">
      <PageHeader title={tr('À emporter et livraison')} subtitle={tr('Les commandes à encaisser, à préparer et à remettre')}>
        {canCreate ? <Button className="h-11" onClick={() => navigate('/sales')}><Plus className="me-2 h-4 w-4" />{' '}{tr('Nouvelle commande')}</Button> : null}
      </PageHeader>
      {orders ? (
        <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-4">
          {COLUMNS.map(({ id, title, empty }) => {
            const own = orders.filter((order) => order.state === id);
            return (
              <section key={id} aria-label={title} data-testid={`takeaway-${id}`} className="space-y-2.5">
                <h2 className="flex items-baseline gap-2 font-semibold">{title} <span className="tabular-nums text-muted-foreground">{own.length}</span></h2>
                {own.length > 0 ? (id === 'done' ? [...own].reverse() : own).map(card)
                  : <p className="rounded-xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">{empty}</p>}
              </section>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
