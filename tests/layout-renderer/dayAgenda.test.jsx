import { describe, expect, it } from 'vitest';

import { layDay, minutesOf, timeText } from '../../pos-template/src/lib/dayAgenda.js';

const at = (id, time, duration) => ({ id, appointment_date: `2026-12-29 ${time}`, duration });
const lanes = (rows) => Object.fromEntries(layDay(rows).blocks.map((block) => [block.row.id, [block.lane, block.lanes]]));

describe('the day of appointments', () => {
  it('reads both ways a time is written', () => {
    expect(minutesOf('2026-12-29 10:30')).toBe(630);
    expect(minutesOf('2026-12-29T10:30:00')).toBe(630);
    expect(timeText(570)).toBe('09:30');
  });

  it('puts side by side only those that overlap', () => {
    expect(lanes([at(1, '10:00', 60), at(2, '10:30', 60), at(3, '11:00', 30), at(4, '14:00', 30)])).toEqual({ 1: [0, 2], 2: [1, 2], 3: [0, 2], 4: [0, 1] });
  });

  it('two that follow each other take the whole width', () => {
    expect(lanes([at(1, '10:00', 30), at(2, '10:30', 30)])).toEqual({ 1: [0, 1], 2: [0, 1] });
  });

  it('shows 8 to 20, and more for whoever comes earlier or later', () => {
    expect(layDay([])).toMatchObject({ first: 8, last: 20, blocks: [] });
    expect(layDay([at(1, '07:15', 30), at(2, '20:30', 45)])).toMatchObject({ first: 7, last: 22 });
    expect(layDay([at(1, '23:30', 120)]).last).toBe(24);
  });
});
