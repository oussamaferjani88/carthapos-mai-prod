import { BarChart3, Calendar, CalendarPlus, FileText, LayoutGrid, MoreHorizontal, Plus } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { formatCents } from '../demo/money';
import { POS_BUILDER_NAMESPACE } from '../i18n/register';
import { ALL_ZONES, FloorPanel, FloorPlan } from './floor/FloorPlan';
import { MOCK_TABLE_ORDER, MOCK_TABLES, MOCK_ZONES } from './mockData';

/**
 * `table-map` — the floor plan with sample tables.
 *
 * The screen itself is `floor/FloorPlan.tsx`, the one the till's « Gestion des tables »
 * shows with the restaurant's own tables, so the preview is what the client gets.
 */
const VIEWS = [
  { key: 'floor', icon: LayoutGrid },
  { key: 'list', icon: FileText },
  { key: 'reservations', icon: Calendar },
  { key: 'stats', icon: BarChart3 },
] as const;

/** The option's default: the sample room as drawn. Another value lines the tables up. */
const DRAWN_COLUMNS = 4;

export interface TableMapProps {
  readonly columns: number;
  readonly showSeats: boolean;
  readonly currency?: string;
  readonly currencyPosition?: 'before' | 'after';
}

export function TableMap({ columns, showSeats, currency = 'EUR', currencyPosition = 'before' }: TableMapProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const [zone, setZone] = useState<string>(MOCK_ZONES[0]?.name ?? ALL_ZONES);
  const [selectedId, setSelectedId] = useState<string | null>('T4');
  const money = (cents: number) => formatCents(cents, currency, currencyPosition);

  const tables = MOCK_TABLES.map((table) => ({
    ...table,
    // Tables that were never placed are lined up by the plan, `columns` to a row at most.
    ...(columns === DRAWN_COLUMNS ? {} : { x: 0, y: 0 }),
    name: table.id,
    info: table.totalCents ? money(table.totalCents) : table.time,
  }));
  const selected = MOCK_TABLES.find((table) => table.id === selectedId);
  const busy = selected?.status === 'busy' || selected?.status === 'bill';
  // The sample order is priced for the table the preview opens on; another table's
  // amount is shown on one line rather than under a detail that would not add up.
  const lines = selected?.id === 'T4'
    ? MOCK_TABLE_ORDER.map((line) => ({ id: line.name, quantity: line.quantity, name: line.name, amount: money(line.cents) }))
    : busy ? [{ id: 'order', quantity: 1, name: t('widgets.tableMap.currentOrder'), amount: money(selected?.totalCents ?? 0) }] : undefined;
  const title = selected ? t('widgets.tableMap.table', { table: selected.id }) : '';

  return (
    <FloorPlan
      tables={tables}
      zones={MOCK_ZONES}
      zone={zone}
      onZone={(next) => { setZone(next); if (next !== ALL_ZONES) setSelectedId(MOCK_TABLES.find((table) => table.zone === next && table.status === 'busy')?.id ?? null); }}
      selectedId={selectedId}
      onSelect={setSelectedId}
      showSeats={showSeats}
      columns={Math.max(1, Math.min(6, Math.round(columns)))}
      actions={(
        <div aria-hidden className="hidden items-center @[60rem]:flex" style={{ gap: 8 }}>
          <div className="flex" style={{ padding: 4, borderRadius: 'max(var(--pb-radius), 12px)', border: '1px solid var(--pb-border)', background: 'var(--pb-surface)' }}>
            {VIEWS.map(({ key, icon: Icon }, index) => (
              <span
                key={key}
                className="flex items-center"
                style={{
                  height: 36, gap: 6, padding: '0 12px', borderRadius: 8, fontSize: 14, fontWeight: 500,
                  ...(index === 0 ? { background: 'var(--pb-primary)', color: 'var(--pb-on-primary)' } : { color: 'var(--pb-muted)' }),
                }}
              >
                <Icon style={{ width: 16, height: 16 }} /> {t(`widgets.tableMap.views.${key}`)}
              </span>
            ))}
          </div>
          <span className="flex items-center" style={{ height: 44, gap: 6, padding: '0 14px', borderRadius: 'max(var(--pb-radius), 12px)', border: '1px solid var(--pb-border)', background: 'var(--pb-surface)', fontSize: 14, fontWeight: 600 }}>
            <MoreHorizontal style={{ width: 16, height: 16 }} /> {t('widgets.tableMap.manage')}
          </span>
        </div>
      )}
      panel={!selected ? (
        <FloorPanel title={t('widgets.tableMap.roomTitle')} emptyText={t('widgets.tableMap.pickTable')} />
      ) : (
        <FloorPanel
          title={title}
          status={selected.status}
          meta={busy
            ? t('widgets.tableMap.orderMeta', { count: selected.seats, time: '09:52', waiter: 'Sarra' })
            : t('widgets.tableMap.seatCount', { count: selected.seats })}
          menu={<MoreHorizontal aria-hidden style={{ width: 20, height: 20, color: 'var(--pb-muted)' }} />}
          lines={lines}
          emptyText={busy ? undefined : t('widgets.tableMap.noOrder')}
          total={busy ? money(selected.totalCents ?? 0) : undefined}
          actions={busy ? [
            { id: 'add', label: t('widgets.tableMap.addItems'), icon: Plus },
            { id: 'move', label: t('widgets.tableMap.move'), half: true },
            { id: 'split', label: t('widgets.tableMap.split'), half: true },
            { id: 'pay', label: t('widgets.tableMap.pay', { amount: money(selected.totalCents ?? 0) }), primary: true },
          ] : [
            { id: 'reserve', label: t('widgets.tableMap.reserve'), icon: CalendarPlus },
            { id: 'open', label: t('widgets.tableMap.openTable'), primary: true },
          ]}
        />
      )}
    />
  );
}
