import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { useDashboardData } from '../dashboardData';
import { dateLocale } from '../dates';
import { cardStyle, truncateStyle } from '../styles';
import { useNow } from '../useNow';
import type { GreetingHeaderProps } from '../GreetingHeader';

const pad = (value: number) => String(value).padStart(2, '0');

/**
 * `greeting-header` / `compact`: one quiet line instead of a card — the greeting,
 * the date, the clock and the till status. Same live till status as the classic
 * header.
 */
export function GreetingCompact({ greeting, showClock, showStatus, statusLabel }: GreetingHeaderProps) {
  const { t, i18n } = useTranslation(POS_BUILDER_NAMESPACE);
  const data = useDashboardData();
  const now = useNow(false);
  const time = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const date = now.toLocaleDateString(dateLocale(i18n.language), { weekday: 'long', day: 'numeric', month: 'long' });
  const label = greeting.trim() || t('widgets.greetingHeader.greeting');
  const open = data ? data.register?.status === 'open' : true;
  const status =
    statusLabel.trim() || t(open ? 'widgets.greetingHeader.tillOpen' : 'widgets.greetingHeader.tillClosed');

  return (
    <div
      aria-label={t('widgets.greetingHeader.name')}
      data-pb-variant="compact"
      className="flex h-full min-w-0 items-center"
      // On the surface token, not the page background: the page stays light in the
      // dark preview, so text straight on it would vanish.
      style={{ ...cardStyle({ padding: '0 14px' }), gap: 12, color: 'var(--pb-text)' }}
    >
      <strong style={{ ...truncateStyle, fontSize: 22, fontWeight: 800 }}>{label}</strong>
      <span style={{ ...truncateStyle, color: 'var(--pb-muted)', fontSize: 14, flex: '1 1 auto' }}>{date}</span>
      {showClock ? (
        <time dateTime={time} className="shrink-0 tabular-nums" style={{ fontSize: 18, fontWeight: 700 }}>
          {time}
        </time>
      ) : null}
      {showStatus ? (
        <span
          className="inline-flex shrink-0 items-center"
          style={{
            gap: 6,
            height: 28,
            padding: '0 12px',
            borderRadius: 999,
            background: open
              ? 'color-mix(in srgb, var(--pb-success) 16%, transparent)'
              : 'color-mix(in srgb, var(--pb-danger) 16%, transparent)',
            color: open ? 'var(--pb-success)' : 'var(--pb-danger)',
            fontSize: 13,
            fontWeight: 700,
          }}
        >
          <span aria-hidden style={{ width: 8, height: 8, borderRadius: 999, background: 'currentColor' }} />
          {status}
        </span>
      ) : null}
    </div>
  );
}
