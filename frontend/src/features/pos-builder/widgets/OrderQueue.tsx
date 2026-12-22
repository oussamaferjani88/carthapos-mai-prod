import { Check, Play } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../i18n/register';
import { SectionHeader } from './EntityTable';
import { MOCK_ORDERS, type MockOrder } from './mockData';
import { EmptyState } from './primitives';
import { cardStyle, mutedTextStyle, targetStyle, truncateStyle } from './styles';
import { useMeasuredBox } from './useMeasuredBox';

/**
 * `order-queue` — kitchen/floor tickets, oldest first.
 *
 * Gated on `kitchen`: without that module the generated POS has no ticket source,
 * so the widget would always be empty. The queue is a plain `ol` so the ticket
 * count is announced, and each state is a word, not only a colour — colour alone
 * would fail anyone who cannot distinguish the four state tints.
 *
 * The elapsed timer is what makes a queue useful, so the timer and the total are
 * the last things to go: `maxItems` is what shrinks first.
 */
export interface OrderQueueProps {
  readonly showTotals: boolean;
  readonly showTimer: boolean;
  readonly maxItems: number;
}

const STATE_COLORS: Record<string, string> = {
  'mock.stateNew': 'var(--pb-info)',
  'mock.statePreparing': 'var(--pb-accent)',
  'mock.stateReady': 'var(--pb-success)',
  'mock.stateLate': 'var(--pb-danger)',
};

export function OrderQueue({ showTotals, showTimer, maxItems }: OrderQueueProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const items = MOCK_ORDERS.slice(0, Math.max(1, maxItems));
  const { ref, width, height, measured } = useMeasuredBox<HTMLDivElement>();

  if (items.length === 0) {
    return <EmptyState label={t('widgets.orderQueue.empty')} />;
  }

  // A whole page of kitchen is the till's board; a side block stays a short list.
  const board = measured && width >= 720 && height >= 360;
  return (
    <div ref={ref} style={{ height: '100%' }}>
      {board ? <KitchenBoard orders={items} showTimer={showTimer} /> : (
    <div
      aria-label={t('widgets.orderQueue.name')}
      style={{ ...cardStyle(), display: 'flex', minWidth: 0, flexDirection: 'column', gap: 'var(--pb-gap)', height: '100%' }}
    >
      <ol
        className="m-0 flex min-h-0 flex-1 list-none flex-col gap-1 overflow-hidden p-0"
        style={{ margin: 0, padding: 0 }}
      >
        {items.map((order) => (
          <li key={order.id} className="flex min-w-0 items-center" style={{ gap: 'var(--pb-gap)' }}>
            <span
              aria-hidden
              className="shrink-0"
              style={{ width: 3, height: 'var(--pb-target)', background: STATE_COLORS[order.stateKey] }}
            />
            <span className="min-w-0 flex-1" style={{ ...truncateStyle, fontWeight: 600 }}>
              {order.id}
            </span>
            <span className="shrink-0" style={mutedTextStyle(truncateStyle)}>
              {order.table}
            </span>
            {showTotals ? (
              <span className="hidden shrink-0 @[20rem]:inline" style={mutedTextStyle(truncateStyle)}>
                {order.total}
              </span>
            ) : null}
            {showTimer ? (
              <span
                className="shrink-0"
                style={{
                  ...targetStyle({ minWidth: 0, padding: '0 var(--pb-pad)' }),
                  background: STATE_COLORS[order.stateKey],
                  color: '#ffffff',
                  borderColor: STATE_COLORS[order.stateKey],
                  fontSize: 'calc(var(--pb-font-size) * 0.8)',
                }}
              >
                {order.minutes}′
                <span className="sr-only">
                  {' — '}
                  {t(order.stateKey)}
                </span>
              </span>
            ) : null}
          </li>
        ))}
      </ol>
      {items.length > 1 ? (
        <p className="m-0 shrink-0 truncate" style={{ ...mutedTextStyle(), fontSize: 'calc(var(--pb-font-size) * 0.8)' }}>
          {t('widgets.orderQueue.summary', { count: items.length })}
        </p>
      ) : null}
    </div>
      )}
    </div>
  );
}

const COLUMNS = [
  { key: 'pending', states: ['mock.stateNew', 'mock.stateLate'], color: 'var(--pb-warning)' },
  { key: 'preparing', states: ['mock.statePreparing'], color: 'var(--pb-primary)' },
  { key: 'ready', states: ['mock.stateReady'], color: 'var(--pb-success)' },
] as const;

/** The till's kitchen screen (`pos-template/src/pages/Kitchen.jsx`): one column per step, one ticket per order. */
function KitchenBoard({ orders, showTimer }: { readonly orders: readonly MockOrder[]; readonly showTimer: boolean }) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  return (
    <div className="flex h-full flex-col" aria-label={t('widgets.orderQueue.name')} data-testid="kitchen-board" style={{ gap: 12, padding: 4, color: 'var(--pb-text)', fontFamily: 'var(--pb-font)' }}>
      <SectionHeader title={t('widgets.orderQueue.title')} subtitle={t('widgets.orderQueue.summary', { count: orders.length })} />
      <div className="grid min-h-0 flex-1 grid-cols-3" style={{ gap: 12 }}>
        {COLUMNS.map((column) => {
          const mine = orders.filter((order) => (column.states as readonly string[]).includes(order.stateKey));
          return (
            <section
              key={column.key}
              className="flex min-h-0 min-w-0 flex-col overflow-hidden"
              style={{ border: '1px solid var(--pb-border)', borderRadius: 'var(--pb-radius)', background: 'color-mix(in srgb, var(--pb-muted) 7%, var(--pb-bg))' }}
            >
              <div className="flex shrink-0 items-center" style={{ gap: 8, height: 48, padding: '0 14px', borderBottom: '1px solid var(--pb-border)', background: 'var(--pb-surface)' }}>
                <span aria-hidden style={{ width: 12, height: 12, borderRadius: 999, background: column.color }} />
                <strong className="truncate" style={{ fontSize: 16 }}>{t(`widgets.orderQueue.columns.${column.key}`)}</strong>
                <span className="tabular-nums" style={mutedTextStyle({ fontWeight: 700 })}>{mine.length}</span>
              </div>
              <div className="flex min-h-0 flex-col overflow-hidden" style={{ gap: 10, padding: 10 }}>
                {mine.map((order) => {
                  const late = order.stateKey === 'mock.stateLate';
                  return (
                    <article key={order.id} className="shrink-0" style={cardStyle({ padding: 14, borderColor: late ? 'var(--pb-danger)' : 'var(--pb-border)' })}>
                      <div className="flex items-start justify-between" style={{ gap: 8 }}>
                        <div className="min-w-0">
                          <strong className="block truncate" style={{ fontSize: 19, lineHeight: 1.25 }}>{t('widgets.tableMap.table', { table: order.table.replace(/\D/g, '') })}</strong>
                          <span className="block truncate" style={mutedTextStyle({ fontSize: 13 })}>{order.id}</span>
                        </div>
                        {showTimer ? (
                          <strong className="shrink-0 tabular-nums" style={{ fontSize: 19, lineHeight: 1.25, color: late ? 'var(--pb-danger)' : order.minutes >= 10 ? 'var(--pb-warning)' : 'var(--pb-success)' }}>{order.minutes} min</strong>
                        ) : null}
                      </div>
                      <ul className="m-0 list-none" style={{ margin: '10px 0 0', padding: '10px 0 0', borderTop: '1px solid var(--pb-border)', fontSize: 15, fontWeight: 500, lineHeight: 1.6 }}>
                        {order.lines.map((line) => <li key={line} className="truncate">{line}</li>)}
                      </ul>
                      <span
                        className="flex items-center justify-center font-semibold"
                        style={{ marginTop: 10, gap: 6, height: 40, fontSize: 14, borderRadius: 'var(--pb-radius)', ...(column.key === 'ready' ? { border: '1px solid var(--pb-success)', color: 'var(--pb-success)' } : { background: 'var(--pb-primary)', color: 'var(--pb-on-primary, #ffffff)' }) }}
                      >
                        {column.key === 'pending' ? <Play aria-hidden size={15} /> : <Check aria-hidden size={15} />} {t(`widgets.orderQueue.actions.${column.key}`)}
                      </span>
                    </article>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
