import { tr } from '@/lib/i18n';
/** The loyalty programme on screen (its rules are in electron/sales/loyalty.cjs). */

/** The highest level first, as the programme gives them. */
export const DEFAULT_LEVELS = [{ name: 'Platine', min: 1000 }, { name: 'Or', min: 500 }, { name: 'Argent', min: 200 }, { name: 'Bronze', min: 0 }];

const TONES = [
  'bg-purple-500/15 text-purple-600 dark:text-purple-300',
  'bg-warning-soft text-warning',
  'bg-muted text-foreground',
  'bg-primary-soft text-primary-text',
];

/** A level counts every point the customer gained, those used on rewards included. */
export const levelPoints = (customer) => (customer.loyalty_points || 0) + (customer.loyalty_used || 0);

/** { name, min, color } of the level that `points` reach. */
export function levelOf(points, levels = DEFAULT_LEVELS) {
  const index = levels.findIndex((level) => points >= level.min);
  const at = index === -1 ? levels.length - 1 : index;
  return { ...levels[at], color: TONES[Math.min(at, TONES.length - 1)] };
}

/** What a reward gives: « 5.00 DT de remise », « 10 % de remise », « Café offert ». */
export function rewardText(reward, moneyCents) {
  if (reward.type === 'percent') return tr('{value} % de remise', { value: reward.value });
  if (reward.type === 'amount') return tr('{v} de remise', { v: moneyCents(reward.value) });
  return reward.productName ? tr('1 {productName} offert', { productName: reward.productName }) : tr('Le produit offert a été supprimé');
}

/** « 1 point pour chaque 10.00 DT ». */
export const ruleText = (program, moneyCents) => tr('{points} point{v} pour chaque {v2} dépensé', { points: program.points, v: program.points > 1 ? 's' : '', v2: moneyCents(program.perCents) });

export const plainError = (error) => String(error?.message || error).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
