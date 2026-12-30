import { Armchair, ChefHat, Clock3, ConciergeBell, Receipt, Sparkles, Wrench, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { layoutFloor, scaleFor, type PlacedTable } from './floorLayout';

/**
 * The floor plan: zones, the room, and the panel of the selected table.
 *
 * One screen for both sides: the editor's preview feeds it sample tables
 * (`TableMap.tsx`), the till feeds it the restaurant's (`pos-template/src/pages/
 * Tables.jsx`). It only draws and reports gestures; every action belongs to its owner.
 *
 * Each state has a word or an amount and an icon next to its colour, so the room can be
 * read without colour vision.
 */

export type FloorStatus = 'free' | 'busy' | 'bill' | 'reserved' | 'cleaning' | 'out';

export interface FloorTable extends PlacedTable {
  readonly zone: string;
  readonly status: FloorStatus;
  /** The line under the number: an amount, a time, a waiter. Seats when absent. */
  readonly info?: string;
  /** What the kitchen is doing with the table's order. */
  readonly kitchen?: 'preparing' | 'ready';
}

export interface FloorZone {
  readonly id: string;
  readonly name: string;
}

/** The zone value that shows every table. */
export const ALL_ZONES = '';

const STATUS: Record<FloorStatus, { readonly background: string; readonly color: string; readonly border: string; readonly icon?: LucideIcon }> = {
  free: { background: 'var(--pb-surface)', color: 'var(--pb-text)', border: 'var(--pg-table-line, var(--pb-surface))' },
  busy: { background: 'var(--pb-primary)', color: 'var(--pb-on-primary)', border: 'var(--pb-primary)' },
  bill: { background: 'var(--pb-warning)', color: 'var(--pb-on-danger)', border: 'var(--pb-warning)', icon: Receipt },
  // Pale with an outline: never taken for a busy table, whose colour is the shop's own (often blue).
  reserved: { background: 'color-mix(in srgb, var(--pb-info) 14%, var(--pb-surface))', color: 'var(--pb-text)', border: 'var(--pb-info)', icon: Clock3 },
  cleaning: { background: 'color-mix(in srgb, var(--pb-text) 7%, var(--pb-surface))', color: 'var(--pb-text)', border: 'var(--pb-muted)', icon: Sparkles },
  out: { background: 'color-mix(in srgb, var(--pb-text) 14%, var(--pb-surface))', color: 'var(--pb-muted)', border: 'transparent', icon: Wrench },
};

/** The bill is asked for: a line inside the table, seen even where the shop's own colour is amber. */
const BILL_LINE = 'inset 0 0 0 3px var(--pb-warning), inset 0 0 0 5px var(--pb-on-danger)';

export const FLOOR_STATUSES = Object.keys(STATUS) as FloorStatus[];

function useBox(): [(node: HTMLDivElement | null) => void, { width: number; height: number }] {
  const [node, setNode] = useState<HTMLDivElement | null>(null);
  const [box, setBox] = useState({ width: 0, height: 0 });
  useEffect(() => {
    if (!node) return undefined;
    const read = () => setBox({ width: node.clientWidth, height: node.clientHeight });
    read();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(read);
    observer.observe(node);
    return () => observer.disconnect();
  }, [node]);
  return [setNode, box];
}

const pill = (active: boolean): CSSProperties => ({
  minHeight: 44,
  padding: '0 18px',
  borderRadius: 'max(var(--pb-radius), 12px)',
  border: `1px solid ${active ? 'var(--pb-text)' : 'var(--pb-border)'}`,
  background: active ? 'var(--pb-text)' : 'var(--pb-surface)',
  color: active ? 'var(--pb-surface)' : 'var(--pb-text)',
  fontWeight: 600,
  fontSize: 15,
  whiteSpace: 'nowrap',
  cursor: 'pointer',
});

export interface FloorPlanProps {
  readonly tables: readonly FloorTable[];
  readonly zones: readonly FloorZone[];
  readonly zone: string;
  readonly onZone: (zone: string) => void;
  readonly selectedId?: string | null;
  readonly onSelect?: (id: string) => void;
  readonly showSeats?: boolean;
  /** Most tables on one row when the plan lines them up itself. */
  readonly columns?: number;
  /** « Modifier le plan »: tables are dragged instead of selected. */
  readonly editing?: boolean;
  /** New positions, in plan units. */
  readonly onMove?: (moves: ReadonlyArray<{ readonly id: string; readonly x: number; readonly y: number }>) => void;
  /** Tables picked for a merge; the others dim when `pickable` refuses them. */
  readonly picked?: readonly string[];
  readonly pickable?: (table: FloorTable) => boolean;
  /** Right of the zones. */
  readonly actions?: ReactNode;
  /** A line above the room (what to do next in a mode). */
  readonly banner?: ReactNode;
  /** The selected table, or the room's summary. */
  readonly panel?: ReactNode;
  /** Shown in place of the room when the shop has no table. */
  readonly empty?: ReactNode;
}

export function FloorPlan({
  tables, zones, zone, onZone, selectedId, onSelect, showSeats = true, columns = 6, editing = false, onMove, picked, pickable,
  actions, banner, panel, empty,
}: FloorPlanProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const [setRoom, room] = useBox();
  const shown = zone === ALL_ZONES ? tables : tables.filter((table) => table.zone === zone);
  const box = { width: room.width - 56, height: room.height - 56 };
  const layout = layoutFloor(shown, box, columns);
  const scale = scaleFor(layout, box);

  const [drag, setDrag] = useState<{ id: string; dx: number; dy: number } | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);

  const onPointerDown = (event: ReactPointerEvent, id: string) => {
    if (!editing) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    start.current = { x: event.clientX, y: event.clientY };
    setDrag({ id, dx: 0, dy: 0 });
  };
  const onPointerMove = (event: ReactPointerEvent) => {
    if (!drag || !start.current) return;
    setDrag({ ...drag, dx: (event.clientX - start.current.x) / scale, dy: (event.clientY - start.current.y) / scale });
  };
  const onPointerUp = () => {
    const moved = drag;
    start.current = null;
    setDrag(null);
    if (!moved || (Math.abs(moved.dx) < 3 && Math.abs(moved.dy) < 3)) return;
    // Every table of the room is written with the one that moved: the drawing starts at
    // 0,0, so moving a table left or above the others shifts the whole room.
    const next = shown.map((table) => {
      const at = layout.boxes.get(table.id)!;
      const own = table.id === moved.id;
      return { id: table.id, x: at.x + (own ? moved.dx : 0), y: at.y + (own ? moved.dy : 0) };
    });
    const left = Math.min(...next.map((table) => table.x));
    const top = Math.min(...next.map((table) => table.y));
    onMove?.(next.map((table) => ({ id: table.id, x: Math.round(table.x - left) + 20, y: Math.round(table.y - top) + 20 })));
  };

  const label = (status: FloorStatus) => t(`widgets.tableMap.status.${status}`);
  const info = (table: FloorTable) => {
    if (table.status === 'cleaning' || table.status === 'out') return label(table.status);
    if (table.info) return table.info;
    return showSeats ? t('widgets.tableMap.seatCount', { count: table.seats }) : '';
  };
  const used = new Set(tables.map((table) => table.status));
  const legend = FLOOR_STATUSES.filter((status) => used.has(status) || (status !== 'cleaning' && status !== 'out'));

  return (
    <div
      aria-label={t('widgets.tableMap.name')}
      data-testid="floor-plan"
      className="@container flex h-full min-h-0 w-full min-w-0 flex-col"
      style={{ height: '100%', gap: 14, color: 'var(--pb-text)', fontFamily: 'var(--pb-font)' }}
    >
      <div className="flex shrink-0 flex-wrap items-center" style={{ gap: 8 }}>
        {zones.map((item) => (
          <button key={item.id} type="button" data-testid={`floor-zone-${item.name}`} aria-pressed={zone === item.name} style={pill(zone === item.name)} onClick={() => onZone(item.name)}>
            {item.name} · {tables.filter((table) => table.zone === item.name).length}
          </button>
        ))}
        {zones.length !== 1 || tables.some((table) => !zones.some((item) => item.name === table.zone)) ? (
          <button type="button" data-testid="floor-zone-all" aria-pressed={zone === ALL_ZONES} style={pill(zone === ALL_ZONES)} onClick={() => onZone(ALL_ZONES)}>
            {t('widgets.tableMap.allZones')} · {tables.length}
          </button>
        ) : null}
        <span className="flex-1" />
        {actions}
      </div>

      {banner}

      <div className="flex min-h-0 flex-1" style={{ gap: 14 }}>
        <div
          className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
          style={{ background: 'var(--pg-room, color-mix(in srgb, var(--pb-text) 7%, var(--pb-surface)))', borderRadius: 'var(--pg-room-r, max(var(--pb-radius), 14px))' }}
        >
          <div
            ref={setRoom}
            data-testid="floor-room"
            data-editing={editing || undefined}
            className="relative min-h-0 flex-1 overflow-auto"
            style={editing ? { backgroundImage: 'radial-gradient(circle, color-mix(in srgb, var(--pb-text) 26%, transparent) 1.2px, transparent 1.2px)', backgroundSize: '22px 22px' } : undefined}
          >
            {shown.length === 0 ? (
              <div className="flex h-full min-h-[200px] items-center justify-center p-6 text-center" style={{ color: 'var(--pb-muted)', fontSize: 15 }}>
                {empty ?? t('widgets.tableMap.emptyZone')}
              </div>
            ) : (
              <div
                className="absolute"
                style={{
                  width: layout.width * scale,
                  height: layout.height * scale,
                  left: Math.max(28, (room.width - layout.width * scale) / 2),
                  top: Math.max(28, (room.height - layout.height * scale) / 2),
                }}
              >
                {shown.map((table) => {
                  const at = layout.boxes.get(table.id)!;
                  const look = STATUS[table.status];
                  const Icon = table.kitchen === 'ready' ? ConciergeBell : look.icon ?? (table.kitchen ? ChefHat : undefined);
                  const kitchen = table.kitchen ? t(`widgets.tableMap.kitchen.${table.kitchen}`) : '';
                  const selected = !editing && table.id === selectedId;
                  const isPicked = picked?.includes(table.id) ?? false;
                  const dimmed = pickable ? !isPicked && !pickable(table) : false;
                  const moving = drag?.id === table.id ? drag : null;
                  const text = info(table);
                  const round = table.shape === 'circle' || table.shape === 'round';
                  return (
                    <button
                      key={table.id}
                      type="button"
                      data-testid={`floor-table-${table.name}`}
                      data-status={table.status}
                      aria-pressed={selected || isPicked}
                      aria-label={`${t('widgets.tableMap.table', { table: table.name })}, ${label(table.status)}${text ? `, ${text}` : ''}${kitchen ? `, ${kitchen}` : ''}`}
                      title={kitchen || undefined}
                      data-kitchen={table.kitchen}
                      disabled={dimmed}
                      onClick={() => { if (!editing) onSelect?.(table.id); }}
                      onPointerDown={(event) => onPointerDown(event, table.id)}
                      onPointerMove={onPointerMove}
                      onPointerUp={onPointerUp}
                      onPointerCancel={() => setDrag(null)}
                      className="absolute flex flex-col items-center justify-center overflow-hidden"
                      style={{
                        left: (at.x + (moving?.dx ?? 0)) * scale,
                        top: (at.y + (moving?.dy ?? 0)) * scale,
                        width: at.w * scale,
                        height: at.h * scale,
                        gap: 2,
                        padding: 4,
                        borderRadius: round ? '50%' : table.shape === 'lounge' ? 30 : 'var(--pg-room-r, max(var(--pb-radius), 12px))',
                        border: `2px ${table.status === 'cleaning' ? 'dashed' : 'solid'} ${look.border}`,
                        background: look.background,
                        color: look.color,
                        boxShadow: selected || isPicked ? '0 0 0 4px var(--pb-surface), 0 0 0 7px var(--pb-text)' : table.status === 'bill' ? BILL_LINE : undefined,
                        opacity: dimmed ? 0.35 : 1,
                        cursor: editing ? 'grab' : dimmed ? 'not-allowed' : 'pointer',
                        touchAction: editing ? 'none' : undefined,
                        zIndex: moving ? 2 : selected || isPicked ? 1 : 0,
                        transition: moving ? 'none' : 'box-shadow 120ms, opacity 120ms',
                      }}
                    >
                      <span className="max-w-full truncate" style={{ fontSize: Math.max(17, 23 * scale), fontWeight: 700, lineHeight: 1.1 }}>{table.name}</span>
                      {text ? (
                        <span className="flex max-w-full items-center justify-center" style={{ gap: 4, fontSize: Math.max(12, 14 * scale), fontWeight: 500, lineHeight: 1.2 }}>
                          {Icon ? <Icon aria-hidden style={{ width: 13, height: 13, flexShrink: 0 }} /> : null}
                          <span className="truncate">{text}</span>
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          <ul className="m-0 flex shrink-0 list-none flex-wrap items-center" style={{ gap: 18, margin: 0, padding: '10px 18px 14px' }}>
            {legend.map((status) => (
              <li key={status} className="flex items-center" style={{ gap: 7, fontSize: 13, color: 'var(--pb-muted)' }}>
                <span aria-hidden style={{ width: 13, height: 13, borderRadius: 4, boxShadow: status === 'bill' ? 'inset 0 0 0 2px var(--pb-warning), inset 0 0 0 3.5px var(--pb-on-danger)' : undefined, background: STATUS[status].background, border: `1px solid ${status === 'free' ? 'var(--pb-muted)' : STATUS[status].border}` }} />
                {label(status)} · {shown.filter((table) => table.status === status).length}
              </li>
            ))}
          </ul>
        </div>
        {panel ? <div className="hidden min-h-0 w-[300px] shrink-0 @[52rem]:block @[70rem]:w-[340px]">{panel}</div> : null}
      </div>
    </div>
  );
}

export interface FloorAction {
  readonly id: string;
  readonly label: string;
  readonly icon?: LucideIcon;
  readonly onClick?: () => void;
  readonly disabled?: boolean;
  readonly primary?: boolean;
  /** Half the width: two on one row. */
  readonly half?: boolean;
}

export interface FloorLine {
  readonly id: string;
  /** « 2 », or « 0.350 kg » already written. */
  readonly quantity: number | string;
  readonly name: string;
  readonly amount: string;
}

/** The right panel: a table with its order, or anything with the same frame. */
export function FloorPanel({
  title, meta, status, menu, lines, emptyText, total, children, actions = [],
}: {
  readonly title: string;
  readonly meta?: string;
  readonly status?: FloorStatus;
  readonly menu?: ReactNode;
  readonly lines?: readonly FloorLine[];
  readonly emptyText?: string;
  readonly total?: string;
  readonly children?: ReactNode;
  readonly actions?: readonly FloorAction[];
}) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  return (
    <div
      data-testid="floor-panel"
      className="flex h-full min-h-0 flex-col"
      style={{ background: 'var(--pb-surface)', border: '1px solid var(--pb-border)', borderRadius: 'max(var(--pb-radius), 14px)', boxShadow: 'var(--pb-shadow)', padding: 18, gap: 12 }}
    >
      <div className="flex shrink-0 items-start" style={{ gap: 10 }}>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center" style={{ gap: 8 }}>
            <strong className="truncate" style={{ fontSize: 21, fontWeight: 700 }}>{title}</strong>
            {status ? (
              <span
                style={{ padding: '3px 9px', borderRadius: 999, fontSize: 12, fontWeight: 600, background: STATUS[status].background, color: STATUS[status].color, border: `1px solid ${STATUS[status].border}` }}
              >
                {t(`widgets.tableMap.status.${status}`)}
              </span>
            ) : null}
          </div>
          {meta ? <div style={{ marginTop: 3, fontSize: 14, color: 'var(--pb-muted)' }}>{meta}</div> : null}
        </div>
        {menu}
      </div>
      <div className="min-h-0 flex-1 overflow-auto" style={{ fontSize: 15 }}>
        {children}
        {lines && lines.length > 0 ? (
          <ul className="m-0 list-none p-0" style={{ margin: 0, padding: 0 }}>
            {lines.map((line) => (
              <li key={line.id} className="flex items-baseline" style={{ gap: 10, padding: '9px 0', borderTop: '1px solid var(--pb-border)' }}>
                <span style={{ minWidth: 26, fontWeight: 600, color: 'var(--pb-muted)' }}>{typeof line.quantity === 'number' ? `${line.quantity}×` : line.quantity}</span>
                <span className="min-w-0 flex-1">{line.name}</span>
                <span className="tabular-nums" style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{line.amount}</span>
              </li>
            ))}
          </ul>
        ) : emptyText ? (
          <div className="flex h-full min-h-[90px] flex-col items-center justify-center text-center" style={{ gap: 10, color: 'var(--pb-muted)', fontSize: 14 }}>
            <Armchair aria-hidden style={{ width: 30, height: 30, opacity: 0.6 }} />
            {emptyText}
          </div>
        ) : null}
      </div>
      {total ? (
        <div className="flex shrink-0 items-baseline justify-between" style={{ borderTop: '1px solid var(--pb-border)', paddingTop: 12 }}>
          <span style={{ fontWeight: 600 }}>{t('widgets.tableMap.total')}</span>
          <strong data-testid="floor-total" className="tabular-nums" style={{ fontSize: 28, fontWeight: 700 }}>{total}</strong>
        </div>
      ) : null}
      {actions.length > 0 ? (
        <div className="grid shrink-0 grid-cols-2" style={{ gap: 8 }}>
          {actions.map((action) => (
            <button
              key={action.id}
              type="button"
              data-testid={`floor-action-${action.id}`}
              disabled={action.disabled}
              onClick={action.onClick}
              className={`flex min-w-0 items-center justify-center text-center ${action.half ? '' : 'col-span-2'}`}
              style={{
                minHeight: action.primary ? 58 : 46,
                gap: 8,
                padding: '4px 10px',
                borderRadius: 'max(var(--pb-radius), 10px)',
                border: `1px solid ${action.primary ? 'var(--pb-primary)' : 'var(--pb-border)'}`,
                background: action.primary ? 'var(--pb-primary)' : 'var(--pb-surface)',
                color: action.primary ? 'var(--pb-on-primary)' : 'var(--pb-text)',
                fontWeight: 600,
                fontSize: action.primary ? 17 : 14,
                lineHeight: 1.2,
                opacity: action.disabled ? 0.45 : 1,
                cursor: action.disabled ? 'not-allowed' : 'pointer',
              }}
            >
              {action.icon ? <action.icon aria-hidden style={{ width: 17, height: 17, flexShrink: 0 }} /> : null}
              {action.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
