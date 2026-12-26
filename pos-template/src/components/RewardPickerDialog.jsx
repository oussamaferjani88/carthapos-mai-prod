import { Gift } from 'lucide-react';

import { rewardText } from '../lib/loyalty';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { figures, tr } from '@/lib/i18n';

/** The shop's rewards for this customer: those they can use now, and what the others lack. */
export default function RewardPickerDialog({ open, customer, choices, money, onPick, onClose }) {
  if (!open || !customer) return null;
  return (
    <Dialog open onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent className="flex max-h-[92vh] flex-col gap-4 sm:max-w-lg" data-testid="reward-picker">
        <DialogHeader>
          <DialogTitle className="text-xl">{tr('Récompenses de {name}', { name: customer.name })}</DialogTitle>
          <DialogDescription>{tr('{points} points. Ils sont retirés quand la vente est payée.', { points: customer.points })}</DialogDescription>
        </DialogHeader>
        <ul className="-mx-2 min-h-0 flex-1 space-y-2 overflow-y-auto px-2 pb-1">
          {choices.map(({ reward, cents, missing }) => (
            <li key={reward.id}>
              <button
                type="button"
                data-testid={`reward-${reward.id}`}
                disabled={missing > 0 || cents <= 0}
                onClick={() => onPick(reward)}
                className="flex min-h-16 w-full items-center gap-3 rounded-lg border bg-card px-4 py-2 text-start transition-colors hover:border-primary hover:bg-primary-soft disabled:pointer-events-none disabled:opacity-60"
              >
                <Gift className="h-5 w-5 shrink-0 text-primary-text" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-base font-semibold">{reward.name}</span>
                  <span className="block text-sm text-muted-foreground">
                    {missing > 0 ? tr('Encore {missing} point{v}', { missing, v: missing > 1 ? 's' : '' }) : cents > 0 ? rewardText(reward, money) : reward.type === 'product' && reward.productName ? tr('Ajoutez « {productName} » au ticket', { productName: reward.productName }) : tr('Ajoutez un article au ticket')}
                  </span>
                </span>
                <span className="shrink-0 text-end">
                  <span className="block font-semibold tabular-nums">{tr('{cost} pts', { cost: reward.cost })}</span>
                  {cents > 0 ? <span className="block text-sm tabular-nums text-muted-foreground">{figures(`−${money(cents)}`)}</span> : null}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
