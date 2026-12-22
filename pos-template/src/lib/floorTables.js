/** The restaurant's tables as the floor plan draws them (Tables page, table picker of the sale screen). */

export const localDay = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

/** Today's confirmed bookings, the next one first. */
export const reservationsToday = (reservations, today = localDay()) => reservations
  .filter((r) => r.reservation_date === today && r.status === 'confirmed')
  .sort((a, b) => String(a.reservation_time).localeCompare(String(b.reservation_time)));

/** `orders`: the held tickets; a table's open order is the one that carries its number. */
export function floorTablesOf({ tables, orders, reservations, money }) {
  const booked = reservationsToday(reservations);
  return tables.filter((t) => t.status !== 'merged').map((t) => {
    const order = orders.find((candidate) => candidate.tableNumber === t.table_number);
    const reservation = booked.find((r) => r.table_id === t.id);
    const status = t.status === 'out_of_service' ? 'out'
      : order ? (order.billRequested ? 'bill' : 'busy')
        : t.status === 'occupied' ? 'busy'
          : t.status === 'cleaning' ? 'cleaning'
            // A booking for another day leaves the table free today.
            : reservation || (t.status === 'reserved' && !reservations.some((r) => r.table_id === t.id)) ? 'reserved' : 'free';
    return {
      id: String(t.id), name: t.table_number, seats: t.capacity || 0, shape: t.shape || 'square', x: t.x ?? 50, y: t.y ?? 50, zone: t.zone || '', status,
      kitchen: order?.kitchen ?? undefined,
      info: order ? money(order.totalCents) : status === 'reserved' && reservation ? String(reservation.reservation_time).slice(0, 5) : undefined,
    };
  });
}
