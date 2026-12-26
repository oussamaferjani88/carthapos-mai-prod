import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../i18n/register';
import { useDashboardData } from './dashboardData';
import {
  KEY_VALUE_SOURCE_VARIANT,
  keyValueRowsFor,
  liveTillLabelKey,
  type KeyValueSource,
} from './dashboardLive';
import { iconFor } from './icons';
import { MOCK_KEY_VALUE_CARDS, type MockKeyValueRow, type MockValueTone } from './mockData';
import { cardStyle, mutedTextStyle, truncateStyle } from './styles';
import { summaryLabel } from './summaryLabel';

/**
 * `key-value-card` — a compact list of labelled figures.
 *
 * The card is a summary surface for a dashboard: "Revenus du jour 1247.50",
 * "Nombre de ventes 23". Rows come from `MOCK_KEY_VALUE_CARDS`, one payload per
 * `variant`, because a widget prop control can only hold scalars and short-string
 * lists — a tinted row with a glyph is DATA, and the operator chooses the
 * payload through the `variant` select rather than editing the rows themselves.
 *
 * THREE PRESETS, ONE REGISTRY ENTRY. `status-icon` (health figures with a tone
 * glyph), `key-value` (plain inventory totals) and `status` (a till summary with
 * an open/closed pill) are the same structure with a different payload and an
 * optional status pill, so they are variants of one widget, not three widgets —
 * which keeps a single component to maintain and a single palette entry.
 *
 * A row's tone is carried by an icon AND a colour, never by colour alone, so the
 * meaning survives a monochrome render and a screen reader.
 */
export type KeyValueVariant = 'status-icon' | 'key-value' | 'status';

export interface KeyValueCardProps {
  readonly title: string;
  readonly variant: KeyValueVariant;
  readonly statusLabel: string;
  /**
   * Binds the card to a live dashboard source. With a demo mounted the rows track
   * the reducer; with none they show the matching preset, so an authored document
   * is unchanged. Empty keeps the plain `variant` payload.
   */
  readonly source?: KeyValueSource | '';
}

/** Tone name -> the semantic `--pb-*` variable that paints it. */
const TONE_VARS: Record<MockValueTone, string> = {
  neutral: 'var(--pb-text)',
  good: 'var(--pb-success)',
  warn: 'var(--pb-warning)',
  bad: 'var(--pb-danger)',
};

export function KeyValueCard({ title, variant, statusLabel, source = '' }: KeyValueCardProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const data = useDashboardData();
  // A bound source paints the matching preset when no data provider is mounted, so
  // the canvas picture is identical to the unbound variant.
  const card = MOCK_KEY_VALUE_CARDS[source !== '' ? KEY_VALUE_SOURCE_VARIANT[source] : variant];
  const rows = keyValueRowsFor(source, card.rows, data);
  const heading = summaryLabel(title.trim() || card.title, t);
  // The pill shows for the `status` preset, and for ANY preset once the operator
  // types a label — which is what makes the control live rather than inert.
  const showPill = variant === 'status' || statusLabel.trim() !== '';
  const pillLabel = statusLabel.trim() || t(liveTillLabelKey(data) ?? 'widgets.keyValueCard.tillOpen');

  return (
    <div
      aria-label={t('widgets.keyValueCard.name')}
      style={{
        ...cardStyle(),
        display: 'flex',
        minWidth: 0,
        flexDirection: 'column',
        gap: 'calc(var(--pb-gap) / 2)',
        height: '100%',
        overflow: 'hidden',
      }}
    >
      <span
        className="truncate shrink-0"
        style={{ fontWeight: 600, fontSize: 'calc(var(--pb-font-size) * 0.95)' }}
      >
        {heading}
      </span>

      {showPill ? (
        <span
          className="inline-flex w-fit shrink-0 items-center"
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
          <span className="truncate">{pillLabel}</span>
        </span>
      ) : null}

      <ul
        className="m-0 flex min-h-0 flex-1 list-none flex-col overflow-hidden p-0"
        style={{ margin: 0, padding: 0, gap: 'calc(var(--pb-gap) / 2)' }}
      >
        {rows.map((row, index) => (
          <Row key={`${row.label}-${index}`} row={row} />
        ))}
      </ul>
    </div>
  );
}

function Row({ row }: { readonly row: MockKeyValueRow }) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const Icon = row.icon ? iconFor(row.icon) : undefined;
  const tone = TONE_VARS[row.tone ?? 'neutral'];
  return (
    <li
      className="flex min-w-0 shrink-0 items-center"
      style={{
        gap: 'calc(var(--pb-gap) / 2)',
        padding: 'calc(var(--pb-pad) / 3) calc(var(--pb-pad) / 2)',
        borderRadius: 6,
        background: 'color-mix(in srgb, var(--pb-muted) 10%, transparent)',
      }}
    >
      {Icon ? <Icon aria-hidden style={{ width: 14, height: 14, flexShrink: 0, color: tone }} /> : null}
      <span
        className="min-w-0 flex-1 truncate"
        style={mutedTextStyle({ ...truncateStyle, fontSize: 'calc(var(--pb-font-size) * 0.75)' })}
      >
        {summaryLabel(row.label, t)}
      </span>
      <span
        className="shrink-0 truncate tabular-nums"
        style={{ color: tone, fontWeight: 600, fontSize: 'calc(var(--pb-font-size) * 0.75)' }}
      >
        {row.value}
      </span>
    </li>
  );
}
