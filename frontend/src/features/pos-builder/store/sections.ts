import type { Placement } from '../contract/layoutDocument';
import { widgetDefinition } from '../widgets/registry';

/**
 * THE SECTION LAYOUT ENGINE.
 *
 * A page is not a free sheet: it is bands of cards (`stack`), cards side by side
 * (`row`), and single cards (`leaf`). This module reads that structure from the stored
 * boxes and performs the four things an owner does with a card (move, resize, add,
 * remove) on the STRUCTURE, so the result is always tidy: no hole, no overlap, no card
 * squeezed below its minimum.
 *
 * It is pure: boxes in, boxes out, `null` when the request makes no sense. The canvas
 * calls it on every pointer move to show where the cards slide, and commits the very
 * same answer on release.
 *
 * Sub-trees an operation does not touch are only shifted, never re-measured: a design
 * saved years ago stays exactly as it was until its owner moves something.
 */

/** Pages up to this many rows are shown whole on one screen (`gridMetrics`). */
export const ONE_SCREEN_ROWS = 22;

export interface SectionContext {
  readonly columns: number;
  /** The widget type of an instance id. Unknown ids are treated as plain cards. */
  readonly typeOf: (instanceId: string) => string | undefined;
}

/** A point on the grid, in (fractional) cells. */
export interface CellPoint {
  readonly x: number;
  readonly y: number;
}

export type Edge = 'e' | 'w' | 's' | 'n';

interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}
interface Leaf extends Box {
  readonly kind: 'leaf';
  readonly id: string;
}
interface Group extends Box {
  readonly kind: 'row' | 'stack';
  readonly children: readonly Node[];
}
/** Boxes that interlock (a pinwheel) or overlap: kept as they are. */
interface Loose extends Box {
  readonly kind: 'loose';
  readonly leaves: readonly Leaf[];
}
type Node = Leaf | Group | Loose;

/* ---------------------------------------------------------------- families */

/**
 * What may trade places with what. Figures trade with figures, cards with cards. The
 * sale screen's parts each have one job, so they only change order or side.
 */
export type Family = 'figure' | 'card' | 'sale' | 'header';

const SALE_TYPES: ReadonlySet<string> = new Set([
  'product-grid',
  'category-bar',
  'search-barcode',
  'cart',
  'payment-pad',
  'quick-actions',
]);

/** Dragging one of these onto the other column makes the two columns change sides. */
const SIDE_TRADERS: ReadonlySet<string> = new Set(['product-grid', 'cart', 'payment-pad']);

export function familyOf(type: string | undefined): Family {
  if (type === 'kpi-tile') return 'figure';
  if (type === 'greeting-header' || type === 'header-bar' || type === 'nav-bar') return 'header';
  if (type !== undefined && SALE_TYPES.has(type)) return 'sale';
  return 'card';
}

/** Cards that use more height well. Strips and figures stay their height when others can grow. */
function growsTall(type: string | undefined): boolean {
  switch (type) {
    case 'kpi-tile':
    case 'greeting-header':
    case 'header-bar':
    case 'nav-bar':
    case 'search-barcode':
    case 'category-bar':
    case 'clock-date':
    case 'logo-image':
    case 'spacer':
      return false;
    default:
      return true;
  }
}

/** The widest a card is offered: the registry's maximum (a figure never fills a whole page). */
function maxWidth(ctx: SectionContext, id: string): number {
  return Math.min(ctx.columns, widgetDefinition(ctx.typeOf(id) ?? '')?.maxSize.w ?? ctx.columns);
}

/* ------------------------------------------------------------------- parse */

const right = (box: Box) => box.x + box.w;
const bottom = (box: Box) => box.y + box.h;

function bounds(boxes: readonly Box[]): Box {
  const x = Math.min(...boxes.map((box) => box.x));
  const y = Math.min(...boxes.map((box) => box.y));
  return {
    x,
    y,
    w: Math.max(...boxes.map(right)) - x,
    h: Math.max(...boxes.map(bottom)) - y,
  };
}

/** Splits boxes wherever a straight line crosses none of them. */
function cut(boxes: readonly Leaf[], start: 'x' | 'y'): Leaf[][] {
  const size = start === 'x' ? 'w' : 'h';
  const sorted = [...boxes].sort((a, b) => a[start] - b[start]);
  const groups: Leaf[][] = [];
  let end = -Infinity;
  for (const box of sorted) {
    if (box[start] >= end) groups.push([box]);
    else groups[groups.length - 1]!.push(box);
    end = Math.max(end, box[start] + box[size]);
  }
  return groups;
}

function build(leaves: readonly Leaf[]): Node {
  if (leaves.length === 1) return leaves[0]!;
  const bands = cut(leaves, 'y');
  if (bands.length > 1) return { kind: 'stack', children: bands.map(build), ...bounds(leaves) };
  const columns = cut(leaves, 'x');
  if (columns.length > 1) return { kind: 'row', children: columns.map(build), ...bounds(leaves) };
  return { kind: 'loose', leaves, ...bounds(leaves) };
}

/** The page as a tree whose root is always a full-width `stack`. */
function parse(placements: readonly Placement[], ctx: SectionContext): Group | null {
  if (placements.length === 0) return null;
  const node = build(
    placements.map((placement) => ({
      kind: 'leaf',
      id: placement.instanceId,
      x: placement.x,
      y: placement.y,
      w: placement.w,
      h: placement.h,
    })),
  );
  const children = node.kind === 'stack' ? node.children : [node];
  return { kind: 'stack', children, x: 0, y: node.y, w: ctx.columns, h: node.h };
}

function leavesOf(node: Node): readonly Leaf[] {
  if (node.kind === 'leaf') return [node];
  if (node.kind === 'loose') return node.leaves;
  return node.children.flatMap(leavesOf);
}

const holds = (node: Node, id: string) => leavesOf(node).some((leaf) => leaf.id === id);

/** Ancestors of a card, outermost first, ending with the card itself. `null` inside a loose knot. */
function pathTo(root: Group, id: string): Node[] | null {
  const path: Node[] = [root];
  for (;;) {
    const node = path[path.length - 1]!;
    if (node.kind === 'leaf') return node.id === id ? path : null;
    if (node.kind === 'loose') return null;
    const next = node.children.find((child) => holds(child, id));
    if (!next) return null;
    path.push(next);
  }
}

/** Writes the tree's boxes back, keeping every other field of each placement. */
function write(placements: readonly Placement[], root: Node): Placement[] {
  const boxes = new Map(leavesOf(root).map((leaf) => [leaf.id, leaf]));
  return placements.map((placement) => {
    const box = boxes.get(placement.instanceId);
    if (!box) return placement;
    if (box.x === placement.x && box.y === placement.y && box.w === placement.w && box.h === placement.h) {
      return placement;
    }
    return {
      ...placement,
      x: box.x,
      y: box.y,
      w: box.w,
      h: box.h,
      // Limits stamped when the card was added describe a resize by hand, not a card that
      // fills the place a neighbour left.
      ...(placement.minW !== undefined ? { minW: Math.min(placement.minW, box.w) } : {}),
      ...(placement.minH !== undefined ? { minH: Math.min(placement.minH, box.h) } : {}),
      ...(placement.maxW !== undefined ? { maxW: Math.max(placement.maxW, box.w) } : {}),
      ...(placement.maxH !== undefined ? { maxH: Math.max(placement.maxH, box.h) } : {}),
    };
  });
}

/** Refuses an answer that moves a card its owner locked. */
function respectLocks(before: readonly Placement[], after: Placement[] | null): Placement[] | null {
  if (!after) return null;
  const next = new Map(after.map((placement) => [placement.instanceId, placement]));
  for (const placement of before) {
    if (placement.locked !== true) continue;
    const box = next.get(placement.instanceId);
    if (box && (box.x !== placement.x || box.y !== placement.y || box.w !== placement.w || box.h !== placement.h)) {
      return null;
    }
  }
  return after;
}

/* ------------------------------------------------------------- measurement */

type Axis = 'w' | 'h';
const along = (kind: 'row' | 'stack'): Axis => (kind === 'row' ? 'w' : 'h');

/** Smallest size a sub-tree can take. Never above its current size, so old tight designs stay valid. */
function minimum(node: Node, axis: Axis, ctx: SectionContext): number {
  if (node.kind === 'leaf') {
    const size = widgetDefinition(ctx.typeOf(node.id) ?? '')?.minSize;
    return Math.min(node[axis], size?.[axis] ?? 1);
  }
  if (node.kind === 'loose') return node[axis];
  const sizes = node.children.map((child) => minimum(child, axis, ctx));
  if (along(node.kind) !== axis) return Math.max(...sizes);
  return sizes.reduce((sum, size) => sum + size, 0) + gapTotal(node);
}

function gapTotal(group: Group): number {
  const axis = along(group.kind);
  return group[axis] - group.children.reduce((sum, child) => sum + child[axis], 0);
}

function flexible(node: Node, axis: Axis, ctx: SectionContext): boolean {
  if (node.kind === 'loose') return false;
  if (axis === 'w') return true;
  return leavesOf(node).some((leaf) => growsTall(ctx.typeOf(leaf.id)));
}

/** Shares `amount` (>0) by weight, in whole cells. */
function share(amount: number, weights: readonly number[]): number[] {
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  if (total <= 0) return weights.map(() => 0);
  const exact = weights.map((weight) => (amount * weight) / total);
  const parts = exact.map(Math.floor);
  let rest = amount - parts.reduce((sum, part) => sum + part, 0);
  const order = exact
    .map((value, index) => ({ index, part: value - Math.floor(value) }))
    .filter((entry) => weights[entry.index]! > 0)
    .sort((a, b) => b.part - a.part || a.index - b.index);
  for (let i = 0; rest > 0; i = (i + 1) % order.length, rest -= 1) parts[order[i]!.index]! += 1;
  return parts;
}

/** New sizes along an axis after the total changes by `delta`; `null` when there is no room. */
function distribute(
  children: readonly Node[],
  axis: Axis,
  delta: number,
  ctx: SectionContext,
  favour?: string,
): number[] | null {
  const sizes = children.map((child) => child[axis]);
  if (delta === 0) return sizes;
  const mins = children.map((child) => minimum(child, axis, ctx));
  const favourite = favour === undefined ? -1 : children.findIndex((child) => holds(child, favour));

  if (delta > 0) {
    if (favourite >= 0) {
      sizes[favourite]! += delta;
      return sizes;
    }
    const flex = children.map((child) => flexible(child, axis, ctx));
    const weights = sizes.map((size, index) => (flex.some(Boolean) && !flex[index] ? 0 : size));
    return share(delta, weights).map((part, index) => sizes[index]! + part);
  }

  let missing = -delta;
  const take = (indexes: readonly number[]) => {
    const rooms = children.map((_, index) => (indexes.includes(index) ? sizes[index]! - mins[index]! : 0));
    const room = rooms.reduce((sum, value) => sum + value, 0);
    const amount = Math.min(room, missing);
    if (amount <= 0) return;
    share(amount, rooms).forEach((part, index) => (sizes[index]! -= part));
    missing -= amount;
  };
  if (favourite >= 0) take([favourite]);
  const all = children.map((_, index) => index);
  take(all.filter((index) => flexible(children[index]!, axis, ctx)));
  take(all);
  return missing > 0 ? null : sizes;
}

/** Re-measures a sub-tree to a new box. `favour` names the card that should absorb the change. */
function resizeNode(node: Node, box: Box, ctx: SectionContext, favour?: string): Node | null {
  if (box.w === node.w && box.h === node.h) return shift(node, box.x - node.x, box.y - node.y);
  if (node.kind === 'leaf') return { ...node, ...box };
  if (node.kind === 'loose') {
    if (box.w < node.w || box.h < node.h) return null;
    return shift(node, box.x - node.x, box.y - node.y);
  }
  const axis = along(node.kind);
  const cross: Axis = axis === 'w' ? 'h' : 'w';
  const start = axis === 'w' ? 'x' : 'y';
  const crossStart = axis === 'w' ? 'y' : 'x';
  const sizes = distribute(node.children, axis, box[axis] - node[axis], ctx, favour);
  if (!sizes) return null;

  const children: Node[] = [];
  let cursor = box[start];
  let previousEnd = node[start];
  for (const [index, child] of node.children.entries()) {
    cursor += child[start] - previousEnd; // keeps any gap the design had
    previousEnd = child[start] + child[axis];
    const offset = child[crossStart] - node[crossStart];
    const reachesEnd = offset + child[cross] === node[cross];
    const crossSize = reachesEnd ? box[cross] - offset : Math.min(child[cross], box[cross] - offset);
    if (crossSize < minimum(child, cross, ctx)) return null;
    const next = resizeNode(
      child,
      {
        [start]: cursor,
        [crossStart]: box[crossStart] + offset,
        [axis]: sizes[index]!,
        [cross]: crossSize,
      } as unknown as Box,
      ctx,
      favour,
    );
    if (!next) return null;
    children.push(next);
    cursor += sizes[index]!;
  }
  return { ...node, ...box, children };
}

function shift<T extends Node>(node: T, dx: number, dy: number): T {
  if (dx === 0 && dy === 0) return node;
  const moved = { ...node, x: node.x + dx, y: node.y + dy };
  if (node.kind === 'leaf') return moved;
  if (node.kind === 'loose') {
    return { ...moved, leaves: (node as Loose).leaves.map((leaf) => shift(leaf, dx, dy)) };
  }
  return { ...moved, children: (node as Group).children.map((child) => shift(child, dx, dy)) };
}

/** Lays children one after the other along the group's axis, keeping their sizes. */
function pack(kind: 'row' | 'stack', children: readonly Node[], at: { x: number; y: number }, cross: number): Group {
  let { x, y } = at;
  const placed = children.map((child) => {
    const next = shift(child, x - child.x, y - child.y);
    if (kind === 'row') x += child.w;
    else y += child.h;
    return next;
  });
  return kind === 'row'
    ? { kind, children: placed, x: at.x, y: at.y, w: x - at.x, h: cross }
    : { kind, children: placed, x: at.x, y: at.y, w: cross, h: y - at.y };
}

/** Replaces the last node of a path and re-lays its ancestors around its new size. */
function replace(path: readonly Node[], next: Node | null, ctx: SectionContext): Group | null {
  let current = next;
  for (let depth = path.length - 2; depth >= 0; depth -= 1) {
    const parent = path[depth] as Group;
    const index = parent.children.indexOf(path[depth + 1]!);
    const children = [...parent.children];
    if (!current) children.splice(index, 1);
    else children[index] = current;
    if (children.length === 0) {
      current = null;
      continue;
    }
    if (depth === 0) {
      current = restack(parent, children);
      continue;
    }
    const old = path[depth + 1]!;
    if (current && current.w === old.w && current.h === old.h) {
      current = { ...parent, children };
      continue;
    }
    // The group keeps its own box: its other cards absorb the change.
    const gaps = { x: parent.x, y: parent.y };
    const tight = pack(parent.kind, children, gaps, parent[parent.kind === 'row' ? 'h' : 'w']);
    current = resizeNode(tight, parent, ctx);
    if (!current) return null;
  }
  return current as Group | null;
}

/** The root: bands under each other, keeping the gaps the design had above each band. */
function restack(root: Group, children: readonly Node[]): Group {
  const gapAbove = new Map<Node, number>();
  let end = root.y;
  for (const child of root.children) {
    gapAbove.set(child, child.y - end);
    end = bottom(child);
  }
  let y = root.y;
  const placed = children.map((child, index) => {
    if (index > 0) y += Math.max(0, gapAbove.get(child) ?? 0);
    const next = shift(child, 0, y - child.y);
    y += child.h;
    return next;
  });
  return { ...root, children: placed, h: y - root.y };
}

/** A page shown whole on one screen stays whole: its tall cards give (or take) the difference. */
function keepOneScreen(root: Group, before: Group, ctx: SectionContext, refill: boolean): Group {
  const target = before.h;
  if (bottom(before) > ONE_SCREEN_ROWS || root.h === target) return root;
  if (root.h < target && !refill) return root;
  const limit = root.h > target ? Math.max(target, ONE_SCREEN_ROWS - root.y) : target;
  if (root.h <= limit && root.h > target) return root;
  const fitted = resizeNode(root, { x: root.x, y: root.y, w: root.w, h: limit }, ctx);
  return (fitted as Group | null) ?? root;
}

/* -------------------------------------------------------------------- move */

const inside = (box: Box, point: CellPoint) =>
  point.x >= box.x && point.x < right(box) && point.y >= box.y && point.y < bottom(box);

function distance(box: Box, point: CellPoint): number {
  const dx = Math.max(box.x - point.x, 0, point.x - right(box));
  const dy = Math.max(box.y - point.y, 0, point.y - bottom(box));
  return dx * dx + dy * dy;
}

function cardAt(root: Group, point: CellPoint): Leaf {
  const leaves = leavesOf(root);
  return (
    leaves.find((leaf) => inside(leaf, point)) ??
    leaves.reduce((best, leaf) => (distance(leaf, point) < distance(best, point) ? leaf : best))
  );
}

function reorder(group: Group, from: number, to: number): Group {
  const children = [...group.children];
  const [moved] = children.splice(from, 1);
  children.splice(to, 0, moved!);
  const axis = along(group.kind);
  const start = axis === 'w' ? 'x' : 'y';
  // The gaps stay where they were; the cards move between them.
  const gaps = group.children.map((child, index) =>
    index === 0 ? child[start] - group[start] : child[start] - (group.children[index - 1]![start] + group.children[index - 1]![axis]),
  );
  let cursor = group[start];
  return {
    ...group,
    children: children.map((child, index) => {
      cursor += gaps[index]!;
      const delta = cursor - child[start];
      const next = axis === 'w' ? shift(child, delta, 0) : shift(child, 0, delta);
      cursor += child[axis];
      return next;
    }),
  };
}

/** Puts the same cards into the same places in another order. */
function reslot(root: Group, ids: readonly string[], order: readonly string[], ctx: SectionContext): Group | null {
  const boxes = new Map(leavesOf(root).map((leaf) => [leaf.id, leaf]));
  const target = new Map<string, Box>();
  for (const [index, id] of order.entries()) {
    const box = boxes.get(ids[index]!)!;
    const size = widgetDefinition(ctx.typeOf(id) ?? '');
    const own = boxes.get(id)!;
    if (box.w < Math.min(own.w, size?.minSize.w ?? 1) || box.h < Math.min(own.h, size?.minSize.h ?? 1)) return null;
    if (size && (box.w > Math.max(own.w, size.maxSize.w) || box.h > Math.max(own.h, size.maxSize.h))) return null;
    target.set(id, box);
  }
  const apply = (node: Node): Node => {
    if (node.kind === 'leaf') {
      const box = target.get(node.id);
      return box ? { ...node, x: box.x, y: box.y, w: box.w, h: box.h } : node;
    }
    if (node.kind === 'loose') return { ...node, leaves: node.leaves.map((leaf) => apply(leaf) as Leaf) };
    return { ...node, children: node.children.map(apply) };
  };
  return apply(root) as Group;
}

/**
 * Where a card lands when it is dropped at `point`. Always computed from the layout the
 * drag STARTED from, so sliding cards never make the answer flicker.
 *
 *  1. Over a neighbour (same row or same column): it takes that place in the order.
 *  2. Over another card of its own kind elsewhere on the page: figures shift along, cards
 *     trade places.
 *  3. Ticket, products and keypad over the other column: the columns change sides.
 *  4. Anything else: `null`, the card goes back where it was.
 */
export function moveCard(
  placements: readonly Placement[],
  id: string,
  point: CellPoint,
  ctx: SectionContext,
): Placement[] | null {
  const root = parse(placements, ctx);
  if (!root) return null;
  const target = cardAt(root, point);
  if (target.id === id) return [...placements];
  const next = moveTree(root, id, target, ctx);
  return respectLocks(placements, next ? write(placements, next) : null);
}

function moveTree(root: Group, id: string, target: Leaf, ctx: SectionContext): Group | null {
  const type = ctx.typeOf(id);
  const targetType = ctx.typeOf(target.id);
  const path = pathTo(root, id);

  if (path) {
    const parent = path[path.length - 2] as Group;
    const from = parent.children.indexOf(path[path.length - 1]!);
    const to = parent.children.findIndex((child) => holds(child, target.id));
    if (to >= 0) return swapGroup(path, path.length - 2, reorder(parent, from, to));
  }

  const family = familyOf(type);
  if (family === familyOf(targetType) && (family === 'figure' || family === 'card')) {
    if (family === 'figure') {
      const ids = leavesOf(root)
        .filter((leaf) => familyOf(ctx.typeOf(leaf.id)) === 'figure')
        .sort((a, b) => a.y - b.y || a.x - b.x)
        .map((leaf) => leaf.id);
      const order = ids.filter((other) => other !== id);
      order.splice(ids.indexOf(target.id), 0, id);
      return reslot(root, ids, order, ctx);
    }
    return reslot(root, [id, target.id], [target.id, id], ctx);
  }

  if (path && type !== undefined && SIDE_TRADERS.has(type)) {
    for (let depth = path.length - 3; depth >= 0; depth -= 1) {
      const group = path[depth] as Group;
      if (group.kind !== 'row') continue;
      const from = group.children.indexOf(path[depth + 1]!);
      const to = group.children.findIndex((child) => holds(child, target.id));
      if (to >= 0 && to !== from) return swapGroup(path, depth, reorder(group, from, to));
    }
  }
  return null;
}

/** Puts a same-sized group back at its depth of the path. */
function swapGroup(path: readonly Node[], depth: number, group: Group): Group {
  let current: Group = group;
  for (let level = depth - 1; level >= 0; level -= 1) {
    const parent = path[level] as Group;
    current = {
      ...parent,
      children: parent.children.map((child) => (child === path[level + 1] ? current : child)),
    };
  }
  return current;
}

/* ------------------------------------------------------------------ resize */

/** The closest ancestor where this card (or the group it fills) has a neighbour on that side. */
function dividerFor(path: readonly Node[], kind: 'row' | 'stack', side: -1 | 1): { depth: number; index: number } | null {
  for (let depth = path.length - 2; depth >= 0; depth -= 1) {
    const group = path[depth] as Group;
    if (group.kind !== kind) continue;
    const index = group.children.indexOf(path[depth + 1]!);
    if (group.children[index + side]) return { depth, index };
  }
  return null;
}

/** Which borders of a card can be pulled. */
export function edgesFor(placements: readonly Placement[], id: string, ctx: SectionContext): readonly Edge[] {
  const root = parse(placements, ctx);
  const path = root && pathTo(root, id);
  if (!root || !path) return [];
  const edges: Edge[] = [];
  if (dividerFor(path, 'row', 1)) edges.push('e');
  if (dividerFor(path, 'row', -1)) edges.push('w');
  const below = dividerFor(path, 'stack', 1);
  if (below || bottom(root) > ONE_SCREEN_ROWS) edges.push('s');
  if (!below && dividerFor(path, 'stack', -1)) edges.push('n');
  return edges;
}

/** Moves the border between `index` and its neighbour so the child grows by `delta`. */
function moveBorder(
  group: Group,
  index: number,
  side: -1 | 1,
  delta: number,
  ctx: SectionContext,
  favour: string,
): Group | null {
  const axis = along(group.kind);
  const start = axis === 'w' ? 'x' : 'y';
  const child = group.children[index]!;
  const others =
    side === 1 ? group.children.slice(index + 1) : group.children.slice(0, index).reverse();
  if (others.length === 0) return null;
  let wanted = Math.max(delta, minimum(child, axis, ctx) - child[axis]);
  const sizes = others.map((other) => other[axis]);
  const near = others[0]!;
  const gap =
    side === 1 ? near[start] - (child[start] + child[axis]) : child[start] - (near[start] + near[axis]);
  if (wanted > 0) {
    let need = wanted - Math.min(gap, wanted);
    for (const [at, other] of others.entries()) {
      const room = Math.min(need, other[axis] - minimum(other, axis, ctx));
      sizes[at]! -= room;
      need -= room;
    }
    wanted -= need;
  } else {
    sizes[0]! -= wanted;
  }
  if (wanted === 0) return group;
  const usedGap = Math.min(gap, Math.max(0, wanted));

  const order = side === 1 ? sizes : [...sizes].reverse();
  const all =
    side === 1
      ? [...group.children.slice(0, index).map((node) => node[axis]), child[axis] + wanted, ...order]
      : [...order, child[axis] + wanted, ...group.children.slice(index + 1).map((node) => node[axis])];

  const children: Node[] = [];
  let cursor = group[start];
  let previousEnd = group[start];
  for (const [at, node] of group.children.entries()) {
    let space = node[start] - previousEnd;
    if ((side === 1 && at === index + 1) || (side === -1 && at === index)) space -= usedGap;
    previousEnd = node[start] + node[axis];
    cursor += space;
    const next = resizeNode(node, { ...boxOf(node), [start]: cursor, [axis]: all[at]! }, ctx, favour);
    if (!next) return null;
    children.push(next);
    cursor += all[at]!;
  }
  return { ...group, children };
}

const boxOf = (node: Node): Box => ({ x: node.x, y: node.y, w: node.w, h: node.h });

export interface ResizeRequest {
  readonly w?: number;
  readonly h?: number;
  /** The border being pulled. Absent: a size picked in the panel, taken from whichever side has room. */
  readonly edge?: { readonly x?: 'e' | 'w'; readonly y?: 's' | 'n' };
}

/** Gives a card a new size; its neighbours make (or fill) the room. */
export function resizeCard(
  placements: readonly Placement[],
  id: string,
  request: ResizeRequest,
  ctx: SectionContext,
): Placement[] | null {
  const start = parse(placements, ctx);
  if (!start) return null;
  let root: Group = start;
  if (request.w !== undefined) {
    const next = widen(root, id, request.w, request.edge?.x, ctx);
    if (!next) return null;
    root = next;
  }
  if (request.h !== undefined) {
    const reread = parse(write(placements, root), ctx)!;
    const next = heighten(reread, id, request.h, request.edge?.y, ctx);
    if (!next) return null;
    root = next;
  }
  return respectLocks(placements, write(placements, root));
}

function widen(root: Group, id: string, width: number, edge: 'e' | 'w' | undefined, ctx: SectionContext): Group | null {
  const path = pathTo(root, id);
  if (!path) return null;
  const leaf = path[path.length - 1] as Leaf;
  const w = Math.max(minimum(leaf, 'w', ctx), Math.min(width, maxWidth(ctx, id)));
  if (w === leaf.w) return root;

  const family = familyOf(ctx.typeOf(id));
  const sides = edge === 'e' ? [1 as const] : edge === 'w' ? [-1 as const] : [1 as const, -1 as const];

  // A card as wide as its whole band: it gets a band of its own.
  const band = path[1]!;
  if (edge === undefined && family === 'card' && band.kind === 'row' && path.length === 3 && w >= band.w) {
    return breakOut(root, band, leaf, ctx);
  }

  for (const side of sides) {
    const divider = dividerFor(path, 'row', side);
    if (!divider) continue;
    const group = path[divider.depth] as Group;
    const next = moveBorder(group, divider.index, side, w - leaf.w, ctx, id);
    if (!next) continue;
    const done = swapGroup(path, divider.depth, next);
    const got = leavesOf(done).find((entry) => entry.id === id)!.w;
    if (edge !== undefined || got === w) return done;
  }
  if (edge !== undefined) return null;

  if (family === 'figure') return rebalanceFigures(root, path, id, w, ctx);

  // Alone on its band: the next card of the page comes up beside it.
  if (path.length === 2 && w < leaf.w && family === 'card') {
    const index = root.children.indexOf(leaf);
    for (const at of [index + 1, index - 1]) {
      const other = root.children[at];
      if (other?.kind !== 'leaf' || familyOf(ctx.typeOf(other.id)) !== 'card') continue;
      const rest = root.w - w;
      if (rest < minimum(other, 'w', ctx) || rest > maxWidth(ctx, other.id)) continue;
      const height = Math.max(leaf.h, other.h);
      const pair = (at > index ? [leaf, other] : [other, leaf]).map((node) => ({
        ...node,
        w: node === leaf ? w : rest,
        h: height,
      }));
      const row = pack('row', pair, { x: 0, y: Math.min(leaf.y, other.y) }, height);
      const children = root.children.filter((child) => child !== other).map((child) => (child === leaf ? row : child));
      return keepOneScreen(restack(root, children), root, ctx, true);
    }
  }
  return null;
}

/** `[A | B | C]` with B made full width: B on a band of its own, A and C share the other one. */
function breakOut(root: Group, band: Group, leaf: Leaf, ctx: SectionContext): Group | null {
  const rest = band.children.filter((child) => child !== leaf);
  const height = Math.max(minimum(band, 'h', ctx), Math.round(band.h * 0.75));
  const squeezed = pack('row', rest, { x: band.x, y: band.y }, band.h);
  const row = resizeNode(
    rest.length === 1 ? rest[0]! : { ...squeezed, h: band.h },
    { x: band.x, y: band.y, w: band.w, h: height },
    ctx,
  );
  if (!row) return null;
  const alone: Leaf = { ...leaf, x: band.x, y: band.y, w: band.w, h: height };
  const pair = band.children.indexOf(leaf) === 0 ? [alone, row] : [row, alone];
  const children = root.children.flatMap((child) => (child === band ? pair : [child]));
  return keepOneScreen(restack(root, children), root, ctx, false);
}

/** The lines of figures around a figure, when they are nothing but figures. */
function figureLines(path: readonly Node[], ctx: SectionContext): { group: Group; depth: number; from: number; to: number } | null {
  const isLine = (node: Node) =>
    (node.kind === 'leaf' || (node.kind === 'row' && node.children.every((child) => child.kind === 'leaf'))) &&
    leavesOf(node).every((leaf) => familyOf(ctx.typeOf(leaf.id)) === 'figure');
  for (let depth = path.length - 2; depth >= 0; depth -= 1) {
    const group = path[depth] as Group;
    if (group.kind !== 'stack') continue;
    const at = group.children.indexOf(path[depth + 1]!);
    if (!isLine(group.children[at]!)) return null;
    let from = at;
    let to = at;
    while (from > 0 && isLine(group.children[from - 1]!)) from -= 1;
    while (to < group.children.length - 1 && isLine(group.children[to + 1]!)) to += 1;
    return { group, depth, from, to };
  }
  return null;
}

const FIGURE_MIN = 2;

/** Lays figures on as few even lines as they need, every line full. */
function layFigures(
  figures: readonly Leaf[],
  wanted: ReadonlyMap<string, number>,
  area: { x: number; y: number; w: number },
  height: number,
): Leaf[] {
  const need = (leaf: Leaf) => wanted.get(leaf.id) ?? FIGURE_MIN;
  let lines = Math.max(1, Math.ceil(figures.reduce((sum, leaf) => sum + need(leaf), 0) / area.w));
  for (; ; lines += 1) {
    const base = Math.floor(figures.length / lines);
    const extra = figures.length % lines;
    const rows: Leaf[][] = [];
    let at = 0;
    for (let line = 0; line < lines; line += 1) {
      const count = base + (line < extra ? 1 : 0);
      rows.push(figures.slice(at, at + count));
      at += count;
    }
    const fits = rows.every((row) => row.reduce((sum, leaf) => sum + need(leaf), 0) <= area.w);
    if (!fits && lines < figures.length) continue;
    return rows.flatMap((row, line) => {
      const free = row.filter((leaf) => !wanted.has(leaf.id));
      const fixed = row.reduce((sum, leaf) => sum + (wanted.get(leaf.id) ?? 0), 0);
      const parts = share(area.w - fixed, row.map((leaf) => (free.length === 0 || !wanted.has(leaf.id) ? 1 : 0)));
      let x = area.x;
      return row.map((leaf, index) => {
        const w = (wanted.get(leaf.id) ?? 0) + parts[index]!;
        const placed: Leaf = { ...leaf, x, y: area.y + line * height, w, h: height };
        x += w;
        return placed;
      });
    });
  }
}

function replaceFigures(
  root: Group,
  path: readonly Node[],
  lines: NonNullable<ReturnType<typeof figureLines>>,
  figures: readonly Leaf[],
  wanted: ReadonlyMap<string, number>,
  ctx: SectionContext,
): Group | null {
  const { group, depth, from, to } = lines;
  const old = group.children.slice(from, to + 1);
  const box = bounds(old);
  const height = old[0]!.h;
  const placed = layFigures(figures, wanted, { x: group.x, y: box.y, w: group.w }, height);
  const block = build(placed);
  const blocks = block.kind === 'stack' ? block.children : [block];
  const children = [...group.children.slice(0, from), ...blocks, ...group.children.slice(to + 1)];
  if (depth === 0) return keepOneScreen(restack(root, children), root, ctx, true);
  const tight = pack('stack', children, { x: group.x, y: group.y }, group.w);
  const fitted = resizeNode(tight, group, ctx);
  return fitted ? swapGroup(path, depth, fitted as Group) : null;
}

function rebalanceFigures(root: Group, path: readonly Node[], id: string, w: number, ctx: SectionContext): Group | null {
  const lines = figureLines(path, ctx);
  if (!lines) return null;
  const figures = lines.group.children.slice(lines.from, lines.to + 1).flatMap(leavesOf);
  if (figures.length < 2 || w > lines.group.w - FIGURE_MIN) return null;
  return replaceFigures(root, path, lines, figures, new Map([[id, w]]), ctx);
}

function heighten(root: Group, id: string, height: number, edge: 's' | 'n' | undefined, ctx: SectionContext): Group | null {
  const path = pathTo(root, id);
  if (!path) return null;
  const leaf = path[path.length - 1] as Leaf;
  const delta = Math.max(height, minimum(leaf, 'h', ctx)) - leaf.h;
  if (delta === 0) return root;
  const oneScreen = bottom(root) <= ONE_SCREEN_ROWS;

  const below = edge === 'n' ? null : dividerFor(path, 'stack', 1);
  const above = edge === 's' ? null : dividerFor(path, 'stack', -1);
  // Inside a column, or on a page shown whole: the neighbour gives the room.
  for (const [divider, side] of [[below, 1], [above, -1]] as const) {
    if (!divider || (divider.depth === 0 && !oneScreen)) continue;
    const group = path[divider.depth] as Group;
    const next = moveBorder(group, divider.index, side, delta, ctx, id);
    if (next && next !== group) return swapGroup(path, divider.depth, next);
  }
  // A page that scrolls: the whole band grows and what is below moves down.
  if (oneScreen) return null;
  const band = path[1]!;
  const h = Math.max(minimum(band, 'h', ctx), band.h + delta);
  const next = resizeNode(band, { ...boxOf(band), h }, ctx, id);
  if (!next) return null;
  return restackAfter(root, band, next);
}

function restackAfter(root: Group, old: Node, next: Node): Group {
  const index = root.children.indexOf(old);
  const dy = next.h - old.h;
  return {
    ...root,
    h: root.h + dy,
    children: root.children.map((child, at) => (at < index ? child : at === index ? next : shift(child, 0, dy))),
  };
}

/** The widths worth offering for a card, narrowest first: those the page can really give it. */
export function widthChoices(placements: readonly Placement[], id: string, ctx: SectionContext): readonly number[] {
  const current = placements.find((placement) => placement.instanceId === id);
  if (!current) return [];
  const min = widgetDefinition(ctx.typeOf(id) ?? '')?.minSize.w ?? 1;
  const choices: number[] = [];
  for (let w = min; w <= maxWidth(ctx, id); w += 1) {
    if (w === current.w || resizeCard(placements, id, { w }, ctx)?.find((box) => box.instanceId === id)?.w === w) {
      choices.push(w);
    }
  }
  return choices;
}

/* ------------------------------------------------------------------ remove */

/** Takes a card out; what is around it fills the place. */
export function removeCard(placements: readonly Placement[], id: string, ctx: SectionContext): Placement[] {
  const rest = placements.filter((placement) => placement.instanceId !== id);
  const root = parse(placements, ctx);
  const path = root && pathTo(root, id);
  if (!root || !path || rest.length === 0) return rest;

  const lines = familyOf(ctx.typeOf(id)) === 'figure' ? figureLines(path, ctx) : null;
  const figures = lines
    ? lines.group.children.slice(lines.from, lines.to + 1).flatMap(leavesOf).filter((leaf) => leaf.id !== id)
    : [];
  const next =
    lines && figures.length > 0 && path[path.length - 2]!.kind === 'row'
      ? lines.from === lines.to
        ? replace(path, null, ctx)
        : replaceFigures(root, path, lines, figures, new Map(), ctx)
      : replace(path, null, ctx);
  if (!next) return rest;
  return respectLocks(rest, write(rest, keepOneScreen(next, root, ctx, true))) ?? rest;
}

/* ------------------------------------------------------------------ insert */

export interface NewCard {
  readonly id: string;
  readonly type: string;
  readonly w: number;
  readonly h: number;
}

/**
 * Adds a card. With a `point` it goes next to the card under the pointer, on the side the
 * pointer is closest to; without one (a click in the list) it goes where that kind of card
 * belongs: figures with the figures, sale tools under the products, the rest at the end.
 */
export function insertCard(
  placements: readonly Placement[],
  card: NewCard,
  point: CellPoint | null,
  baseCtx: SectionContext,
): Placement[] {
  const ctx: SectionContext = {
    columns: baseCtx.columns,
    typeOf: (id) => (id === card.id ? card.type : baseCtx.typeOf(id)),
  };
  const blank: Placement = { instanceId: card.id, x: 0, y: 0, w: card.w, h: card.h };
  const all = [...placements, blank];
  const root = parse(placements, ctx);
  const done = (next: Group | null): Placement[] | null =>
    next ? respectLocks(all.slice(0, -1), write(all, next)) : null;

  const leaf: Leaf = { kind: 'leaf', id: card.id, x: 0, y: 0, w: card.w, h: card.h };
  if (!root) return write(all, { ...leaf, w: ctx.columns });

  const family = familyOf(card.type);

  if (family === 'figure') {
    const target = point ? cardAt(root, point) : null;
    const near =
      target && familyOf(ctx.typeOf(target.id)) === 'figure'
        ? target
        : [...leavesOf(root)].reverse().find((other) => familyOf(ctx.typeOf(other.id)) === 'figure');
    const path = near ? pathTo(root, near.id) : null;
    const lines = path && figureLines(path, ctx);
    if (near && path && lines) {
      const figures = [...lines.group.children.slice(lines.from, lines.to + 1).flatMap(leavesOf)];
      const before = target === near && point !== null && point.x < near.x + near.w / 2;
      figures.splice(figures.indexOf(near) + (before ? 0 : 1), 0, leaf);
      const next = done(replaceFigures(root, path, lines, figures, new Map(), ctx));
      if (next) return next;
    }
  }

  if (point && point.y < bottom(root)) {
    const next = done(insertBeside(root, leaf, point, ctx));
    if (next) return next;
  }

  if (!point && family === 'sale') {
    const products = leavesOf(root).find((other) => ctx.typeOf(other.id) === 'product-grid');
    const next = products && done(split(root, products, leaf, 's', ctx));
    if (next) return next;
  }

  // A band of its own at the end of the page.
  const last: Leaf = {
    ...leaf,
    w: ctx.columns,
    y: bottom(root),
  };
  const grown = restack(root, [...root.children, last]);
  return done(keepOneScreen(grown, root, ctx, false)) ?? write(all, grown);
}

function insertBeside(root: Group, leaf: Leaf, point: CellPoint, ctx: SectionContext): Group | null {
  const target = cardAt(root, point);
  const across = (point.x - target.x) / target.w;
  const down = (point.y - target.y) / target.h;
  const order = (
    [
      ['w', across],
      ['e', 1 - across],
      ['n', down],
      ['s', 1 - down],
    ] as [Edge, number][]
  ).sort((a, b) => a[1] - b[1]);
  for (const [edge] of order) {
    const next = split(root, target, leaf, edge, ctx);
    if (next) return next;
  }
  return null;
}

/** Shares a card's place with a new one, on the given side. */
function split(root: Group, target: Leaf, leaf: Leaf, edge: Edge, ctx: SectionContext): Group | null {
  const path = pathTo(root, target.id);
  if (!path) return null;
  const sideways = edge === 'e' || edge === 'w';
  const axis: Axis = sideways ? 'w' : 'h';
  const size = widgetDefinition(ctx.typeOf(leaf.id) ?? '');
  const min = size?.minSize ?? { w: 1, h: 1 };
  const max = size?.maxSize ?? { w: ctx.columns, h: 99 };
  const cross: Axis = sideways ? 'h' : 'w';
  if (target[cross] < min[cross]) return null;

  // A band of its own on a page that scrolls: nothing has to shrink.
  if (!sideways && path.length === 2 && bottom(root) > ONE_SCREEN_ROWS) {
    const index = root.children.indexOf(target) + (edge === 's' ? 1 : 0);
    const children = [...root.children];
    children.splice(index, 0, { ...leaf, x: target.x, w: target.w });
    return restack(root, children);
  }

  const targetMin = widgetDefinition(ctx.typeOf(target.id) ?? '')?.minSize[axis] ?? 1;
  const wanted = sideways ? Math.floor(target.w / 2) : Math.min(leaf.h, Math.floor(target.h / 2));
  const own = Math.min(max[axis], Math.max(min[axis], wanted));
  if (target[axis] - own < targetMin) return null;

  const first = edge === 'w' || edge === 'n';
  const start = sideways ? 'x' : 'y';
  const kept: Leaf = { ...target, [axis]: target[axis] - own, [start]: first ? target[start] + own : target[start] };
  const added: Leaf = {
    ...leaf,
    x: target.x,
    y: target.y,
    w: target.w,
    h: target.h,
    [axis]: own,
    [start]: first ? target[start] : target[start] + target[axis] - own,
  };
  const group: Group = {
    kind: sideways ? 'row' : 'stack',
    children: first ? [added, kept] : [kept, added],
    ...boxOf(target),
  };
  return swapGroup(path, path.length - 1, group);
}
