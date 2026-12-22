import {
  Calculator,
  ClipboardList,
  Coins,
  EyeOff,
  History,
  User,
  X,
  type LucideIcon,
} from 'lucide-react';

/**
 * The payment pad's quick actions, shared by the classic pad and its
 * `compact-tiles` variant so both offer the same actions in the same order.
 */
export interface QuickAction {
  readonly id: string;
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

export const QUICK_ACTIONS: readonly QuickAction[] = [
  { id: 'client', icon: User, token: '--pb-primary', labelKey: 'widgets.paymentPad.quickClient' },
  { id: 'history', icon: History, token: '--pb-info', labelKey: 'widgets.paymentPad.quickHistory' },
  { id: 'calc', icon: Calculator, token: '--pb-muted', labelKey: 'widgets.paymentPad.quickCalc' },
  { id: 'till', icon: Coins, token: '--pb-success', labelKey: 'widgets.paymentPad.quickTill' },
  { id: 'order', icon: ClipboardList, token: '--pb-accent', labelKey: 'widgets.paymentPad.quickOrder' },
  { id: 'hide', icon: EyeOff, token: '--pb-secondary', labelKey: 'widgets.paymentPad.quickHide' },
  { id: 'close', icon: X, token: '--pb-danger', labelKey: 'widgets.paymentPad.quickClose' },
];
