import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { useDashboardData } from '../dashboardData';
import { dateLocale } from '../dates';
import type { GreetingHeaderProps } from '../GreetingHeader';
import { cardStyle, truncateStyle } from '../styles';
import { useNow } from '../useNow';

const pad = (value: number) => String(value).padStart(2, '0');

/** The welcome in the shop's main colour, across the page. */
export function GreetingBanner({ greeting, showClock, showStatus, statusLabel }: GreetingHeaderProps) {
  const { t, i18n } = useTranslation(POS_BUILDER_NAMESPACE);
  const data = useDashboardData();
  const now = useNow(false);
  const time = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const open = data ? data.register?.status === 'open' : true;
  const status = statusLabel.trim() || t(open ? 'widgets.greetingHeader.tillOpen' : 'widgets.greetingHeader.tillClosed');
  return (
    <div
      aria-label={t('widgets.greetingHeader.name')}
      data-pb-variant="banner"
      className="flex h-full min-w-0 items-center justify-between overflow-hidden"
      style={{
        ...cardStyle({ padding: '0 18px' }),
        gap: 16,
        borderColor: 'transparent',
        background: 'var(--pb-fill, var(--pb-primary))',
        color: 'var(--pb-on-fill, var(--pb-on-primary, #FFFFFF))',
      }}
    >
      <span className="flex min-w-0 flex-col" style={{ gap: 1 }}>
        <strong style={{ ...truncateStyle, fontSize: 20, lineHeight: 1.2, fontWeight: 800 }}>
          {greeting.trim() || t('widgets.greetingHeader.greeting')}
        </strong>
        <span style={{ ...truncateStyle, fontSize: 13 }}>
          {now.toLocaleDateString(dateLocale(i18n.language), { weekday: 'long', day: 'numeric', month: 'long' })}
        </span>
      </span>
      <span className="flex shrink-0 items-center" style={{ gap: 14 }}>
        {showStatus ? (
          <span
            className="inline-flex items-center"
            style={{ gap: 6, height: 28, padding: '0 12px', borderRadius: 999, border: '1px solid currentColor', fontSize: 13, fontWeight: 600 }}
          >
            <span aria-hidden style={{ width: 8, height: 8, borderRadius: 999, background: open ? 'currentColor' : 'transparent', border: '1px solid currentColor' }} />
            {status}
          </span>
        ) : null}
        {showClock ? <time dateTime={time} className="tabular-nums" style={{ fontSize: 24, fontWeight: 800 }}>{time}</time> : null}
      </span>
    </div>
  );
}
