/**
 * Where the tables of a floor plan stand, as pure functions.
 *
 * Positions are the ones the restaurant dragged (`x`, `y`, in plan units). When they
 * cannot be shown as they are (tables never placed, or drawn on top of each other) the
 * plan falls back to tidy rows, so a new shop gets a clean room before touching anything.
 */

export interface PlacedTable {
  readonly id: string;
  readonly name: string;
  readonly seats: number;
  readonly shape: string;
  readonly x: number;
  readonly y: number;
}

export interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface FloorLayout {
  /** Each table's box in plan units, the top-left one at 0,0. */
  readonly boxes: ReadonlyMap<string, Box>;
  readonly width: number;
  readonly height: number;
  /** The tables were lined up here: their saved positions were not usable. */
  readonly arranged: boolean;
}

const GAP = 34;
const MIN_SCALE = 0.55;
const MAX_SCALE = 1.35;

/** The drawn size of a table, from its shape and seats. */
export function tableSize(shape: string, seats: number): { w: number; h: number } {
  switch (shape) {
    case 'circle':
    case 'round':
      return seats > 4 ? { w: 120, h: 120 } : { w: 100, h: 100 };
    case 'rectangle':
    case 'bar':
      return { w: 190, h: 96 };
    case 'tall':
      return { w: 96, h: 190 };
    case 'lounge':
      return { w: 140, h: 104 };
    default:
      return seats > 5 ? { w: 140, h: 104 } : { w: 112, h: 100 };
  }
}

/** « T2 » before « T10 ». */
export function byName(a: { readonly name: string }, b: { readonly name: string }): number {
  return a.name.localeCompare(b.name, undefined, { numeric: true });
}

function overlaps(boxes: readonly Box[]): boolean {
  // A light touch is how people push two tables together; more than that is a pile.
  const slack = 12;
  return boxes.some((a, i) => boxes.slice(i + 1).some((b) =>
    a.x + a.w - slack > b.x && b.x + b.w - slack > a.x && a.y + a.h - slack > b.y && b.y + b.h - slack > a.y));
}

function finish(entries: ReadonlyArray<readonly [string, Box]>, arranged: boolean): FloorLayout {
  const left = Math.min(...entries.map(([, box]) => box.x));
  const top = Math.min(...entries.map(([, box]) => box.y));
  const boxes = new Map(entries.map(([id, box]) => [id, { ...box, x: box.x - left, y: box.y - top }]));
  const placed = [...boxes.values()];
  return {
    boxes,
    width: Math.max(...placed.map((box) => box.x + box.w)),
    height: Math.max(...placed.map((box) => box.y + box.h)),
    arranged,
  };
}

function rowsOf(tables: readonly PlacedTable[], perRow: number): FloorLayout {
  const entries: Array<readonly [string, Box]> = [];
  let y = 0;
  for (let start = 0; start < tables.length; start += perRow) {
    const row = tables.slice(start, start + perRow).map((table) => ({ id: table.id, ...tableSize(table.shape, table.seats) }));
    const height = Math.max(...row.map((table) => table.h));
    let x = 0;
    for (const table of row) {
      entries.push([table.id, { x, y: y + (height - table.h) / 2, w: table.w, h: table.h }]);
      x += table.w + GAP;
    }
    y += height + GAP;
  }
  return finish(entries, true);
}

/** The scale that fits a plan in its box; below the minimum the plan scrolls instead. */
export function scaleFor(layout: Pick<FloorLayout, 'width' | 'height'>, box: { readonly width: number; readonly height: number }): number {
  if (layout.width <= 0 || layout.height <= 0 || box.width <= 0 || box.height <= 0) return 1;
  return Math.max(MIN_SCALE, Math.min(MAX_SCALE, box.width / layout.width, box.height / layout.height));
}

export function layoutFloor(
  tables: readonly PlacedTable[],
  box: { readonly width: number; readonly height: number },
  maxPerRow = 6,
): FloorLayout {
  if (tables.length === 0) return { boxes: new Map(), width: 0, height: 0, arranged: false };
  const saved = tables.map((table) => [table.id, { x: table.x, y: table.y, ...tableSize(table.shape, table.seats) }] as const);
  if (!overlaps(saved.map(([, value]) => value))) return finish(saved, false);
  const sorted = [...tables].sort(byName);
  let best = rowsOf(sorted, 1);
  for (let perRow = 2; perRow <= Math.max(1, Math.min(maxPerRow, sorted.length)); perRow += 1) {
    const candidate = rowsOf(sorted, perRow);
    if (scaleFor(candidate, box) >= scaleFor(best, box)) best = candidate;
  }
  return best;
}
