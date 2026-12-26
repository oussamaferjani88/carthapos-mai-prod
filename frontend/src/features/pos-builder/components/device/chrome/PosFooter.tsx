import { Shield } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../../../i18n/register';
import { dateLocale } from '../../../widgets/dates';

import { CHROME_FOOTER_HEIGHT } from '../frameSize';

/**
 * The POS status footer (fixed chrome).
 *
 * `36px` tall, `border-t`, `text-xs` muted (FIDELITY_SPEC §B.4,
 * `POSPreview.tsx:109-138`): the licence/product line on the left and the clock
 * plus connectivity on the right. The `36px` target is the old preview's
 * `px-4 py-2`, NOT `pos-template/Layout.jsx`'s `p-4` (52px).
 *
 * Presentational: the product line, the version and the connectivity are props.
 */
export interface PosFooterProps {
  /** Product line; falls back to the `chrome.poweredBy` string. */
  readonly footerText?: string;
  /** Product version; defaults to the POS's shown version. */
  readonly version?: string;
  /** Connectivity dot + label. Defaults to online. */
  readonly online?: boolean;
  /**
   * The instant to render. Defaults to the current time; the frame passes a
   * live one in preview so the clock ticks, and leaves it undefined in edit.
   */
  readonly now?: Date;
}

const DEFAULT_VERSION = '2.1.0';

export function PosFooter({
  footerText,
  version = DEFAULT_VERSION,
  online = true,
  now,
}: PosFooterProps) {
  const { t, i18n } = useTranslation(POS_BUILDER_NAMESPACE);
  const time = (now ?? new Date()).toLocaleTimeString(dateLocale(i18n.language), {
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <footer
      data-testid="pos-footer"
      className="flex shrink-0 items-center justify-between gap-3 border-t border-[var(--pb-border)] bg-[var(--pb-surface)] px-4 text-xs text-[var(--pb-muted)]"
      style={{ height: CHROME_FOOTER_HEIGHT }}
    >
      <span className="flex min-w-0 items-center gap-1.5">
        <Shield className="h-3 w-3 shrink-0" aria-hidden />
        <span className="truncate">{footerText || t('chrome.poweredBy')}</span>
        <span aria-hidden>•</span>
        <span data-testid="pos-footer-version" className="shrink-0">
          {t('chrome.versionLabel', { version })}
        </span>
      </span>

      <span data-testid="pos-footer-status" className="flex shrink-0 items-center gap-1.5">
        <time className="tabular-nums">{time}</time>
        <span
          data-testid="pos-footer-dot"
          className={`h-2 w-2 rounded-full ${online ? 'bg-[var(--pb-success)]' : 'bg-[var(--pb-muted)]'}`}
          aria-hidden
        />
        <span>{online ? t('chrome.online') : t('chrome.systemOffline')}</span>
      </span>
    </footer>
  );
}
