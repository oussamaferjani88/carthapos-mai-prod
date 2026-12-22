import { describe, expect, it } from 'vitest';

import { layoutFloor, scaleFor, type PlacedTable } from './floorLayout';

const ROOM = { width: 800, height: 500 };
const table = (name: string, x: number, y: number, shape = 'square'): PlacedTable => ({ id: name, name, seats: 4, shape, x, y });

describe('layoutFloor', () => {
  it('keeps the positions the restaurant drew, starting at the first table', () => {
    const layout = layoutFloor([table('T1', 40, 60), table('T2', 240, 80)], ROOM);
    expect(layout.arranged).toBe(false);
    expect(layout.boxes.get('T1')).toMatchObject({ x: 0, y: 0 });
    expect(layout.boxes.get('T2')).toMatchObject({ x: 200, y: 20 });
  });

  it('lines up tables that were never placed, in the order of their numbers', () => {
    const layout = layoutFloor(['T10', 'T2', 'T1'].map((name) => table(name, 50, 50)), ROOM);
    expect(layout.arranged).toBe(true);
    const boxes = ['T1', 'T2', 'T10'].map((name) => layout.boxes.get(name)!);
    expect(boxes.map((box) => box.x)).toEqual([...boxes.map((box) => box.x)].sort((a, b) => a - b));
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => expect(a.x + a.w <= b.x || a.y + a.h <= b.y).toBe(true)));
  });

  it('puts no more tables on a row than asked', () => {
    const layout = layoutFloor(Array.from({ length: 9 }, (_, i) => table(`T${i + 1}`, 0, 0)), ROOM, 3);
    expect(new Set([...layout.boxes.values()].map((box) => box.x)).size).toBeLessThanOrEqual(3);
  });

  it('fits the room, and never shrinks a table below a readable size', () => {
    const layout = layoutFloor([table('T1', 0, 0), table('T2', 3000, 0)], ROOM);
    expect(scaleFor(layout, ROOM)).toBe(0.55);
    expect(layoutFloor([], ROOM)).toMatchObject({ width: 0, height: 0 });
  });
});
