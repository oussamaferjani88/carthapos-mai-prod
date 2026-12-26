import { RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../i18n/register';
import { useDashboardData } from './dashboardData';
import { dateLocale } from './dates';
import { cardStyle, mutedTextStyle, truncateStyle } from './styles';
import { useNow } from './useNow';

/**
 * `greeting-header` — the dashboard's welcome band.
 *
 * A wide, short strip: a tinted icon tile, the greeting with the date beneath it
 * on the left, and the live clock, till status and a decorative refresh glyph on
 * the right. It is the piece that makes an otherwise numeric dashboard read as a
 * "home" screen rather than a wall of tiles.
 *
 * The clock is rendered from a fixed instant — the same choice `clock-date`
 * makes — so the gallery and the tests are reproducible; the generated POS owns
 * the ticking. The refresh glyph is `aria-hidden` on purpose: a preview control
 * that does nothing must not advertise itself to a screen reader (see
 * `primitives.ActionRow`).
 *
 * Degradation: the date and the status chip drop before the greeting, which is
 * the only reason the widget exists.
 */
export interface GreetingHeaderProps {
  readonly greeting: string;
  readonly showClock: boolean;
  readonly showStatus: boolean;
  readonly statusLabel: string;
}

/** Same long-form French date the fixed POS header draws (FIDELITY_SPEC §B.2). */
const DATE_FORMAT: Intl.DateTimeFormatOptions = {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
};

const pad = (value: number) => String(value).padStart(2, '0');

export function GreetingHeader({ greeting, showClock, showStatus, statusLabel }: GreetingHeaderProps) {
  const { t, i18n } = useTranslation(POS_BUILDER_NAMESPACE);
  const data = useDashboardData();
  const now = useNow(showClock);
  const time = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
  const longDate = now.toLocaleDateString(dateLocale(i18n.language), DATE_FORMAT);
  const label = greeting.trim() || t('widgets.greetingHeader.greeting');
  // With a data provider (the demo, or the POS) the pill is the live till status;
  // with none it is the authored label, or the open default.
  const status =
    statusLabel.trim() ||
    (data
      ? t(
          data.register?.status === 'open'
            ? 'widgets.greetingHeader.tillOpen'
            : 'widgets.greetingHeader.tillClosed',
        )
      : t('widgets.greetingHeader.tillOpen'));

  return (
    <div
      aria-label={t('widgets.greetingHeader.name')}
      className="flex items-center justify-between"
      style={{
        ...cardStyle({ padding: 'calc(var(--pb-pad) / 2) calc(var(--pb-pad) * 3 / 4)' }),
        gap: 'var(--pb-gap)',
        minWidth: 0,
        height: '100%',
        overflow: 'hidden',
      }}
    >
      <div className="flex min-w-0 items-center" style={{ gap: 'calc(var(--pb-gap) * 3 / 4)' }}>
        <span
          aria-hidden
          className="inline-flex shrink-0 items-center justify-center"
          style={{
            width: 32,
            height: 32,
            borderRadius: 'var(--pb-radius)',
            background: 'color-mix(in srgb, var(--pb-primary) 15%, transparent)',
            fontSize: 16,
          }}
        >
          👋
        </span>
        <span className="flex min-w-0 flex-col">
          <span
            className="truncate"
            style={{
              fontWeight: 600,
              fontSize: 'calc(var(--pb-font-size) * var(--pb-type-scale) * 1.25)',
              lineHeight: 1.15,
            }}
          >
            {label}
          </span>
          <span
            className="truncate"
            style={mutedTextStyle({ ...truncateStyle, fontSize: 'calc(var(--pb-font-size) * 0.75)' })}
          >
            {longDate}
          </span>
        </span>
      </div>

      <div className="flex shrink-0 items-center" style={{ gap: 'calc(var(--pb-gap) * 3 / 4)' }}>
        {showClock ? (
          <time
            dateTime={time}
            className="tabular-nums"
            style={{
              fontWeight: 600,
              fontSize: 'calc(var(--pb-font-size) * var(--pb-type-scale) * 1.1)',
            }}
          >
            {time}
          </time>
        ) : null}
        {showStatus ? (
          <span
            className="inline-flex items-center"
            style={{
              gap: 4,
              padding: '2px 8px',
              borderRadius: 999,
              background: 'color-mix(in srgb, var(--pb-success) 14%, transparent)',
              color: 'var(--pb-success)',
              fontSize: 'calc(var(--pb-font-size) * 0.75)',
              fontWeight: 500,
            }}
          >
            <span
              aria-hidden
              style={{ width: 6, height: 6, borderRadius: 999, background: 'var(--pb-success)', flexShrink: 0 }}
            />
            <span className="truncate">{status}</span>
          </span>
        ) : null}
        <span aria-hidden className="inline-flex shrink-0 items-center" style={{ color: 'var(--pb-muted)' }}>
          <RefreshCw style={{ width: 14, height: 14 }} />
        </span>
      </div>
    </div>
  );
}
