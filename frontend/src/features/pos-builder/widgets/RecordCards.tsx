import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../i18n/register';
import { formatCents } from '../demo/money';
import { MOCK_RECORD_CARDS, type RecordCard, type RecordCardDatasetKey } from './mockData';
import { EmptyState, StatusBadge } from './primitives';
import { cardStyle, mutedTextStyle } from './styles';

/**
 * Record cards: the nested-card-list shape for the two module-gated pages
 * `entity-table` cannot represent — Prescription (a prescription with its own
 * medication lines) and Production (an order with its own ingredient lines).
 * A real row here has a SUB-LIST, not one value per column, which is exactly
 * what a flat table cannot show. `dataset` picks which of
 * `MOCK_RECORD_CARDS`' two payloads to show — the same `key-value-card`/
 * `entity-table` trick: one widget, not two near-identical ones.
 *
 * STATIC ONLY, same reasoning as `entity-table`: no demo branch, no sort, no
 * "Délivrer"/"Démarrer" row actions, because this phase's brief is a preview
 * that reads like the real screen, not a working order tracker.
 */

export interface RecordCardsProps {
  readonly title: string;
  readonly dataset: RecordCardDatasetKey;
  readonly maxCards: number;
  /** Brand currency code, e.g. `EUR` — formats every line's and total's amount. */
  readonly currency?: string;
  readonly currencyPosition?: 'before' | 'after';
}

export function RecordCards({
  title,
  dataset,
  maxCards,
  currency = 'EUR',
  currencyPosition = 'before',
}: RecordCardsProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const { linesHeadingKey, cards } = MOCK_RECORD_CARDS[dataset];
  const shown = cards.slice(0, Math.max(1, maxCards));

  return (
    <div
      aria-label={t('widgets.recordCards.name')}
      data-testid="record-cards"
      data-record-dataset={dataset}
      className="flex flex-col overflow-hidden"
      style={cardStyle({
        height: '100%',
        padding: 'calc(var(--pb-pad) / 2)',
        gap: 'calc(var(--pb-gap) / 2)',
      })}
    >
      {title ? (
        <strong
          className="shrink-0 truncate"
          style={{ fontSize: 'calc(var(--pb-font-size) * var(--pb-type-scale) * 1.1)' }}
        >
          {title}
        </strong>
      ) : null}

      {shown.length === 0 ? (
        <EmptyState label={t('widgets.recordCards.empty')} />
      ) : (
        <div
          className="flex min-h-0 flex-1 flex-col overflow-hidden"
          style={{ gap: 'var(--pb-gap)' }}
        >
          {shown.map((card) => (
            <RecordCardItem
              key={card.id}
              card={card}
              linesHeading={t(`widgets.recordCards.${linesHeadingKey}`)}
              totalLabel={t('widgets.recordCards.total')}
              currency={currency}
              currencyPosition={currencyPosition}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function RecordCardItem({
  card,
  linesHeading,
  totalLabel,
  currency,
  currencyPosition,
}: {
  readonly card: RecordCard;
  readonly linesHeading: string;
  readonly totalLabel: string;
  readonly currency: string;
  readonly currencyPosition: 'before' | 'after';
}) {
  return (
    <div
      data-testid="record-card"
      className="flex shrink-0 flex-col overflow-hidden"
      style={{
        border: '1px solid var(--pb-border)',
        borderRadius: 'var(--pb-radius)',
        padding: 'calc(var(--pb-pad) / 2)',
        gap: 'calc(var(--pb-gap) / 2)',
      }}
    >
      <div className="flex items-start justify-between" style={{ gap: 'var(--pb-gap)' }}>
        <div className="min-w-0">
          <strong className="block truncate">{card.title}</strong>
          <span
            className="block truncate"
            style={mutedTextStyle({ fontSize: 'calc(var(--pb-font-size) * 0.85)' })}
          >
            {card.subtitle}
          </span>
        </div>
        <StatusBadge text={card.badge.text} tone={card.badge.tone} />
      </div>

      <div className="grid grid-cols-2" style={{ gap: 'var(--pb-gap)' }}>
        {card.meta.map((item) => (
          <div
            key={item.label}
            className="min-w-0 truncate"
            style={{ fontSize: 'calc(var(--pb-font-size) * 0.85)' }}
          >
            <span style={mutedTextStyle()}>{item.label}: </span>
            <span>{item.value}</span>
          </div>
        ))}
      </div>

      <div
        className="min-h-0 overflow-hidden"
        style={{ borderTop: '1px solid var(--pb-border)', paddingTop: 'calc(var(--pb-gap) / 2)' }}
      >
        <span
          className="block truncate"
          style={{ ...mutedTextStyle({ fontSize: 'calc(var(--pb-font-size) * 0.8)' }), fontWeight: 500 }}
        >
          {linesHeading}
        </span>
        {card.lines.map((line, index) => (
          <div
            key={index}
            className="flex items-center justify-between"
            style={{ gap: 'var(--pb-gap)' }}
          >
            <span className="min-w-0 truncate">
              {line.label}
              <span style={mutedTextStyle({ fontSize: 'calc(var(--pb-font-size) * 0.8)' })}>
                {' '}
                · {line.sub}
              </span>
            </span>
            <span className="shrink-0" style={mutedTextStyle()}>
              {formatCents(line.valueCents, currency, currencyPosition)}
            </span>
          </div>
        ))}
      </div>

      {card.totalCents !== undefined ? (
        <div
          className="flex items-center justify-between"
          style={{
            borderTop: '1px solid var(--pb-border)',
            paddingTop: 'calc(var(--pb-gap) / 2)',
            fontWeight: 600,
          }}
        >
          <span>{totalLabel}</span>
          <span>{formatCents(card.totalCents, currency, currencyPosition)}</span>
        </div>
      ) : null}
    </div>
  );
}
