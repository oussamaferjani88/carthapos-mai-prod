import type { Page, Placement } from '../contract/layoutDocument';

export type TicketSide = 'left' | 'right';

/** The boxes standing in the ticket's own columns (a pad under it moves with it). */
function columnOf(placements: readonly Placement[], ticket: Placement) {
  const end = ticket.x + ticket.w;
  const inside = (box: Placement) => box.x >= ticket.x && box.x + box.w <= end;
  const outside = (box: Placement) => box.x + box.w <= ticket.x || box.x >= end;
  return { inside, clean: placements.every((box) => inside(box) || outside(box)) };
}

/** Which side of the page the ticket is on; null when it stands in the middle. */
export function ticketSideOf(placements: readonly Placement[], ticketId: string): TicketSide | null {
  const ticket = placements.find((box) => box.instanceId === ticketId);
  if (!ticket) return null;
  if (ticket.x === 0) return 'left';
  return ticket.x + ticket.w >= Math.max(...placements.map((box) => box.x + box.w)) ? 'right' : null;
}

/** The boxes with the ticket's column moved to `side`; the same array when it cannot or need not. */
export function withTicketSide(placements: readonly Placement[], ticketId: string, side: TicketSide): readonly Placement[] {
  const ticket = placements.find((box) => box.instanceId === ticketId);
  if (!ticket || ticketSideOf(placements, ticketId) === side) return placements;
  const { inside, clean } = columnOf(placements, ticket);
  if (!clean) return placements; // a full-width block crosses the column: moved by hand, not here
  const edge = Math.max(...placements.map((box) => box.x + box.w));
  const target = side === 'left' ? 0 : edge - ticket.w;
  return placements.map((box) => {
    if (inside(box)) return { ...box, x: box.x - ticket.x + target };
    if (side === 'left') return box.x < ticket.x ? { ...box, x: box.x + ticket.w } : box;
    return box.x > ticket.x ? { ...box, x: box.x - ticket.w } : box;
  });
}

/** A page with its ticket on `side`, at every screen size that allows it. */
export function pageWithTicketSide(page: Page, ticketId: string, side: TicketSide): Page {
  const placements = Object.fromEntries(
    Object.entries(page.placements).map(([breakpoint, boxes]) => [breakpoint, boxes ? [...withTicketSide(boxes, ticketId, side)] : boxes]),
  ) as Page['placements'];
  return { ...page, placements };
}
