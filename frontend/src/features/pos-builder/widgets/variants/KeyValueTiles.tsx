import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { useDashboardData } from '../dashboardData';
import { KEY_VALUE_SOURCE_VARIANT, keyValueRowsFor } from '../dashboardLive';
import { MOCK_KEY_VALUE_CARDS } from '../mockData';
import { cardStyle, mutedTextStyle, truncateStyle } from '../styles';
import { summaryLabel } from '../summaryLabel';
import type { KeyValueCardProps } from '../KeyValueCard';

/** The same facts as big figures, side by side. */
export function KeyValueTiles({ title, variant, statusLabel, source = '' }: KeyValueCardProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const data = useDashboardData();
  const card = MOCK_KEY_VALUE_CARDS[source !== '' ? KEY_VALUE_SOURCE_VARIANT[source] : variant];
  const rows = keyValueRowsFor(source, card.rows, data);
  return (
    <div
      aria-label={t('widgets.keyValueCard.name')}
      data-pb-variant="tiles"
      style={{ ...cardStyle({ padding: 14 }), display: 'flex', flexDirection: 'column', gap: 10, height: '100%', minWidth: 0, overflow: 'hidden' }}
    >
      <span className="flex shrink-0 items-baseline justify-between" style={{ gap: 8 }}>
        <span style={{ ...truncateStyle, fontWeight: 700 }}>{summaryLabel(title.trim() || card.title, t)}</span>
        {statusLabel.trim() ? <span style={mutedTextStyle({ ...truncateStyle, fontSize: 12 })}>{statusLabel.trim()}</span> : null}
      </span>
      <ul
        className="m-0 grid min-h-0 flex-1 list-none p-0"
        style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(96px, 1fr))', gridAutoRows: 'minmax(0, 1fr)', gap: 8, overflow: 'hidden' }}
      >
        {rows.map((row, index) => (
          <li
            key={`${row.label}-${index}`}
            className="flex min-w-0 flex-col justify-center overflow-hidden"
            style={{ padding: '4px 10px', borderRadius: 'var(--pb-radius)', background: 'color-mix(in srgb, var(--pb-primary) 9%, var(--pb-surface))' }}
          >
            <strong className="tabular-nums" style={{ ...truncateStyle, fontSize: 18, lineHeight: 1.2 }}>{row.value}</strong>
            <span style={mutedTextStyle({ ...truncateStyle, fontSize: 12 })}>{summaryLabel(row.label, t)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
