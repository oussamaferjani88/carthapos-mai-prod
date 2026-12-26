import { ChefHat, ConciergeBell, Send } from 'lucide-react';
import { tr } from '@/lib/i18n';

/** Where an order that is not paid yet stands in the kitchen; nothing when no dish is cooked. */
export default function KitchenState({ order, className = '' }) {
  const toSend = order.toSend || 0;
  if (!order.kitchen && toSend === 0) return null;
  const ready = order.kitchen === 'ready';
  const Icon = ready ? ConciergeBell : ChefHat;
  return (
    <div className={`space-y-1 text-sm font-medium ${className}`} data-testid="kitchen-state">
      {order.kitchen ? (
        <p className={`flex items-center gap-2 rounded-lg px-2.5 py-2 ${ready ? 'bg-success-soft text-success' : 'bg-primary-soft text-primary-text'}`}>
          <Icon className="h-4 w-4 shrink-0" /> {ready ? tr('Prêt en cuisine') : tr('En préparation')}
        </p>
      ) : null}
      {toSend > 0 ? (
        <p className="flex items-center gap-2 rounded-lg bg-warning-soft px-2.5 py-2 text-warning">
          <Send className="h-4 w-4 shrink-0" />{' '}{tr('{toSend} plat{v} pas encore en cuisine', { toSend, v: toSend > 1 ? 's' : '' })}
        </p>
      ) : null}
    </div>
  );
}
