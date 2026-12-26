import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { useDashboardData } from '../dashboardData';
import { KEY_VALUE_SOURCE_VARIANT, keyValueRowsFor, liveTillLabelKey } from '../dashboardLive';
import { iconFor } from '../icons';
import { MOCK_KEY_VALUE_CARDS, type MockValueTone } from '../mockData';
import { cardStyle, mutedTextStyle, truncateStyle } from '../styles';
import { summaryLabel } from '../summaryLabel';
import type { KeyValueCardProps } from '../KeyValueCard';

const TONE_VARS: Readonly<Record<MockValueTone, string>> = {
  neutral: 'var(--pb-muted)',
  good: 'var(--pb-success)',
  warn: 'var(--pb-warning)',
  bad: 'var(--pb-danger)',
};

/**
 * `key-value-card` / `compact` (its `look` prop; `variant` stays the content
 * layout): the same rows from the same source, drawn quietly — a small-caps
 * title, no row fills, 1px separators, the tone carried by the icon (or a dot)
 * and every figure in the text colour, so nothing depends on a tinted background
 * staying readable in the dark palette.
 */
export function KeyValueCompact({ title, variant, statusLabel, source = '' }: KeyValueCardProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const data = useDashboardData();
  const card = MOCK_KEY_VALUE_CARDS[source !== '' ? KEY_VALUE_SOURCE_VARIANT[source] : variant];
  const rows = keyValueRowsFor(source, card.rows, data);
  const heading = summaryLabel(title.trim() || card.title, t);
  const showStatus = variant === 'status' || statusLabel.trim() !== '';

  return (
    <div
      aria-label={t('widgets.keyValueCard.name')}
      data-pb-variant="compact"
      style={{ ...cardStyle({ padding: 16 }), display: 'flex', flexDirection: 'column', gap: 8, height: '100%', minWidth: 0, overflow: 'hidden' }}
    >
      <div className="flex shrink-0 items-center justify-between" style={{ gap: 8 }}>
        <span
          style={mutedTextStyle({ ...truncateStyle, fontSize: 11, fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase' })}
        >
          {heading}
        </span>
        {showStatus ? (
          <span className="inline-flex shrink-0 items-center" style={{ gap: 6, fontSize: 12, fontWeight: 500 }}>
            <span aria-hidden style={{ width: 6, height: 6, borderRadius: 999, background: 'var(--pb-success)' }} />
            {statusLabel.trim() || t(liveTillLabelKey(data) ?? 'widgets.keyValueCard.tillOpen')}
          </span>
        ) : null}
      </div>
      <ul className="m-0 flex min-h-0 flex-1 list-none flex-col p-0" style={{ overflow: 'hidden' }}>
        {rows.map((row, index) => {
          const Icon = row.icon ? iconFor(row.icon) : undefined;
          const tone = TONE_VARS[row.tone ?? 'neutral'];
          return (
            <li
              key={`${row.label}-${index}`}
              className="flex min-w-0 items-center"
              style={{ gap: 8, minHeight: 28, flex: '0 0 auto', borderBottom: index < rows.length - 1 ? '1px solid var(--pb-border)' : 'none' }}
            >
              {Icon ? (
                <Icon aria-hidden style={{ width: 14, height: 14, flexShrink: 0, color: tone }} />
              ) : (
                <span aria-hidden style={{ width: 6, height: 6, borderRadius: 999, flexShrink: 0, background: tone }} />
              )}
              <span className="min-w-0 flex-1" style={mutedTextStyle({ ...truncateStyle, fontSize: 13 })}>
                {summaryLabel(row.label, t)}
              </span>
              <span className="shrink-0 tabular-nums" style={{ fontWeight: 600, fontSize: 13 }}>
                {row.value}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
