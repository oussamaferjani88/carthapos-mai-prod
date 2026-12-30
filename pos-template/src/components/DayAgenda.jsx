/**
 * A day of appointments on its hours, as in a paper diary: a block is as tall as the time it
 * takes, two at the same time stand side by side, a line shows what time it is. A touch on a
 * block opens it, on an empty hour gives an appointment at that time.
 */
import { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';

import { layDay, timeText } from '../lib/dayAgenda';
import { tr } from '@/lib/i18n';

/** White words are readable on each. A service keeps its colour from one day to the next. */
const COLORS = ['#6633CC', '#C2410C', '#0F6E78', '#A62A6B', '#1D4ED8', '#0B7A4B'];
const HOUR = 84; // pixels

export default function DayAgenda({ rows, isToday, onOpen, onSlot }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);
  const { first, last, blocks } = layDay(rows);
  const hours = Array.from({ length: last - first }, (_, index) => first + index);
  const minute = now.getHours() * 60 + now.getMinutes();
  const top = (minutes) => ((minutes - first * 60) / 60) * HOUR;

  // Opens on the present hour, or on the day's first appointment.
  const scroller = useRef(null);
  const from = isToday ? minute : Math.min(...blocks.map((block) => block.start));
  useEffect(() => {
    if (scroller.current && Number.isFinite(from)) scroller.current.scrollTop = Math.max(0, top(from) - HOUR);
  }, [isToday, rows.length]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div data-pg="box" ref={scroller} data-testid="day-agenda" className="h-[calc(100vh-290px)] min-h-[360px] overflow-y-auto rounded-xl border bg-card">
      <div className="relative ms-16 me-3 my-3" style={{ height: hours.length * HOUR }}>
        {hours.map((hour) => (
          <div key={hour} className="absolute inset-x-0 border-t" style={{ top: top(hour * 60), height: HOUR }}>
            <span className="absolute -top-2.5 -ms-14 w-11 text-end text-sm tabular-nums text-muted-foreground">{timeText(hour * 60)}</span>
            {onSlot ? [0, 30].map((half) => (
              <button key={half} type="button" aria-label={tr('Nouveau rendez-vous à {time}', { time: timeText(hour * 60 + half) })} onClick={() => onSlot(timeText(hour * 60 + half))} className="absolute inset-x-0 rounded-md hover:bg-muted/70" style={{ top: half ? HOUR / 2 : 0, height: HOUR / 2 }} />
            )) : null}
          </div>
        ))}
        {blocks.map(({ row, start, end, lane, lanes }) => {
          const color = COLORS[(Number(row.service_id) || 0) % COLORS.length];
          const quiet = Boolean(row.paid) || row.status === 'cancelled' || row.status === 'no_show';
          const height = Math.max(34, top(end) - top(start) - 3);
          return (
            <button
              key={row.id}
              type="button"
              data-testid={`agenda-${row.id}`}
              onClick={() => onOpen(row)}
              className={`absolute flex flex-col overflow-hidden rounded-lg px-3 py-1.5 text-start leading-tight ${quiet ? 'text-foreground' : 'text-white'}`}
              style={{
                top: top(start), height, insetInlineStart: `calc(${(lane / lanes) * 100}% + 2px)`, width: `calc(${100 / lanes}% - 6px)`,
                background: quiet ? `color-mix(in srgb, ${color} 18%, var(--card))` : color,
              }}
            >
              <span className={`flex w-full items-center gap-1.5 text-[15px] font-bold ${row.status === 'cancelled' || row.status === 'no_show' ? 'line-through' : ''}`}>
                <span className="truncate">{row.customer_name}</span>
                {row.paid ? <Check aria-label={tr('Payé')} className="h-4 w-4 shrink-0" /> : null}
                <span className="ms-auto shrink-0 text-sm font-medium tabular-nums">{timeText(start)}</span>
              </span>
              {height >= 50 ? <span className="w-full truncate text-sm">{row.service_name || tr('Aucun service')}</span> : null}
            </button>
          );
        })}
        {isToday && minute >= first * 60 && minute <= last * 60 ? <div aria-hidden className="pointer-events-none absolute inset-x-0 border-t-2 border-destructive" style={{ top: top(minute) }} /> : null}
      </div>
    </div>
  );
}

