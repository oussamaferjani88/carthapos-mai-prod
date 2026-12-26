import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../i18n/register';
import { dateLocale } from './dates';
import { cardStyle, mutedTextStyle, truncateStyle } from './styles';
import { useNow } from './useNow';

/** The time and the date, running. */

export type ClockLook = 'classic' | 'filled' | 'line';

export interface ClockDateProps {
  readonly showSeconds: boolean;
  readonly showDate: boolean;
  readonly look?: ClockLook;
}

const pad = (value: number) => String(value).padStart(2, '0');

export function ClockDate({ showSeconds, showDate, look = 'classic' }: ClockDateProps) {
  const { t, i18n } = useTranslation(POS_BUILDER_NAMESPACE);
  const now = useNow(showSeconds);
  const time = [pad(now.getHours()), pad(now.getMinutes()), ...(showSeconds ? [pad(now.getSeconds())] : [])].join(':');
  const locale = dateLocale(i18n.language);
  const filled = look === 'filled';
  const line = look === 'line';

  return (
    <div
      aria-label={`${t('widgets.clockDate.name')}: ${time}`}
      data-pb-variant={look}
      style={{
        ...cardStyle(filled ? { background: 'var(--pb-fill, var(--pb-primary))', borderColor: 'transparent', color: 'var(--pb-on-fill, var(--pb-on-primary, #FFFFFF))' } : undefined),
        display: 'flex',
        minWidth: 0,
        flexDirection: line ? 'row' : 'column',
        alignItems: 'center',
        justifyContent: line ? 'space-between' : 'center',
        gap: line ? 12 : 2,
        height: '100%',
        overflow: 'hidden',
        ...(line ? { padding: '0 14px' } : {}),
      }}
    >
      <time
        dateTime={time}
        className="shrink-0 tabular-nums"
        style={{
          fontSize: `calc(var(--pb-font-size) * var(--pb-type-scale) * ${filled ? 2 : 1.5})`,
          fontWeight: filled ? 800 : 600,
          lineHeight: 1.1,
        }}
      >
        {time}
      </time>
      {showDate ? (
        <span
          style={{
            ...(filled ? { opacity: 0.88 } : mutedTextStyle()),
            ...truncateStyle,
            maxWidth: '100%',
            fontSize: 'calc(var(--pb-font-size) * 0.85)',
          }}
        >
          {new Intl.DateTimeFormat(locale, { weekday: line ? undefined : 'short', day: 'numeric', month: 'long' }).format(now)}
        </span>
      ) : null}
    </div>
  );
}
