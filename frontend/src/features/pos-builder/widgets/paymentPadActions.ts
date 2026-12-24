import { Coins, History, User, type LucideIcon } from 'lucide-react';

import type { SalesCapabilities, SalesView } from './salesData';

/**
 * The payment pad's quick actions, shared by the classic pad and its
 * `compact-tiles` variant so both offer the same actions in the same order.
 */
export interface QuickAction {
  readonly id: 'client' | 'history' | 'till';
  readonly icon: LucideIcon;
  /** A `--pb-*` token the button tints from. */
  readonly token: string;
  readonly labelKey: string;
}

/**
 * The colour a quick action's LABEL and icon take: its token, except the two tokens
 * that are not text colours on the dark palette (primary, secondary), which go through
 * their text variants (`widgets/tokens.ts`). Tints and borders keep the raw token.
 */
export function quickActionTextColor(token: string): string {
  if (token === '--pb-primary') return 'var(--pb-primary-text, var(--pb-primary))';
  if (token === '--pb-secondary') return 'var(--pb-secondary-text, var(--pb-secondary))';
  return `var(${token})`;
}

/** Only what does something: a button that answers « bientôt » has no place at a till. */
const QUICK_ACTIONS: readonly QuickAction[] = [
  { id: 'client', icon: User, token: '--pb-primary', labelKey: 'widgets.paymentPad.quickClient' },
  { id: 'history', icon: History, token: '--pb-info', labelKey: 'widgets.paymentPad.quickHistory' },
  { id: 'till', icon: Coins, token: '--pb-success', labelKey: 'widgets.paymentPad.quickTill' },
];

/** The actions this shop has: the customer needs the customers module, and the right to choose one. */
export function quickActionsFor(sales: SalesView | null, features: SalesCapabilities): readonly QuickAction[] {
  const withClient = features.customers !== false && (sales?.source !== 'live' || sales.customerActions !== undefined);
  return QUICK_ACTIONS.filter((action) => action.id !== 'client' || withClient);
}
