/** Where the appointments of a day stand on its hours. No screen here: `components/DayAgenda.jsx` draws it. */

/** Minutes since midnight of « 2026-12-29 10:30 » or « 2026-12-29T10:30 ». */
export const minutesOf = (date) => {
  const [hours, minutes] = String(date).slice(11, 16).split(':').map(Number);
  return (hours || 0) * 60 + (minutes || 0);
};
export const timeText = (minutes) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

const OPENS = 8;
const CLOSES = 20;

/**
 * The hours to draw (8 to 20, more when an appointment is outside) and each appointment with
 * its start, its end and its column among those it overlaps.
 */
export function layDay(rows) {
  const blocks = rows
    .map((row) => {
      const start = minutesOf(row.appointment_date);
      return { row, start, end: Math.min(24 * 60, start + Math.max(15, Number(row.duration) || 30)) };
    })
    .sort((a, b) => a.start - b.start || b.end - a.end);
  let group = [];
  let until = -1;
  const close = () => {
    const lanes = Math.max(0, ...group.map((block) => block.lane + 1));
    group.forEach((block) => { block.lanes = lanes; });
    group = [];
  };
  for (const block of blocks) {
    if (block.start >= until) { close(); until = -1; }
    const taken = new Set(group.filter((other) => other.end > block.start).map((other) => other.lane));
    block.lane = 0;
    while (taken.has(block.lane)) block.lane += 1;
    group.push(block);
    until = Math.max(until, block.end);
  }
  close();
  return {
    first: Math.min(OPENS, ...blocks.map((block) => Math.floor(block.start / 60))),
    last: Math.max(CLOSES, ...blocks.map((block) => Math.ceil(block.end / 60))),
    blocks,
  };
}
