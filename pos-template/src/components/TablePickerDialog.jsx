import { useCallback, useEffect, useState } from 'react';
import { Minus, Plus } from 'lucide-react';

import { ALL_ZONES, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, FloorPlan } from '../vendor/pos-ui';
import { floorTablesOf } from '../lib/floorTables';
import { tr } from '@/lib/i18n';

const MAX_COVERS = 99;

/** What touching a table will do with the order on screen. */
function hintFor({ opened, split, hasLines }) {
  if (split) return tr('Partage d\'addition en cours : touchez une table occupée pour ouvrir sa commande.');
  if (opened) return tr('Touchez une table libre pour y déplacer la commande de {opened}, ou une table occupée pour ouvrir la sienne.', { opened });
  if (hasLines) return tr('Touchez la table de cette commande. Sur une table occupée, les articles s’ajoutent à sa commande.');
  return tr('Touchez une table libre pour commencer, ou une table occupée pour ouvrir sa commande.');
}

/**
 * The sale screen's table choice: every table with its state, one touch picks it.
 * `ticket`: the order on screen ({ table, covers, opened, split, hasLines }).
 */
export default function TablePickerDialog({ open, api, ticket, money, onPick, onNone, onClose }) {
  const [room, setRoom] = useState(null); // null: loading
  const [failed, setFailed] = useState(false);
  const [zone, setZone] = useState(ALL_ZONES);
  const [covers, setCovers] = useState(0);

  const load = useCallback(async () => {
    try {
      const [tables, orders, reservations] = await Promise.all([
        api.getTables(),
        api.posHeldTickets().catch(() => []),
        api.getReservations ? api.getReservations().catch(() => []) : [],
      ]);
      setRoom({ tables: tables || [], orders: orders || [], reservations: reservations || [] });
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [api]);

  useEffect(() => {
    if (!open) return;
    setRoom(null);
    setZone(ALL_ZONES);
    setCovers(Number(ticket.covers) || 0);
    load();
    // Read once per opening: the covers typed here are not overwritten while it is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, load]);

  if (!open) return null;
  const tables = room ? floorTablesOf({ ...room, money }) : [];
  const zones = [...new Set(tables.map((table) => table.zone).filter(Boolean))].map((name) => ({ id: name, name }));
  const pick = (id) => {
    const table = tables.find((candidate) => candidate.id === id);
    if (table) onPick(table.name, room.orders.find((order) => order.tableNumber === table.name) ?? null, covers);
  };
  const step = 'flex h-11 w-11 items-center justify-center rounded-lg border disabled:opacity-40';

  return (
    <Dialog open onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent data-testid="table-picker" data-pos-ui="" className="flex h-[92vh] w-[96vw] max-w-6xl flex-col gap-3 p-4" style={{ background: 'var(--pb-bg, var(--background))' }}>
        <DialogHeader className="pe-10">
          <DialogTitle className="text-xl">{tr('Choisir une table')}</DialogTitle>
          <DialogDescription className="text-base">{hintFor(ticket)}</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1">
          {room || failed ? (
            <FloorPlan
              tables={tables}
              zones={zones}
              zone={zone}
              onZone={setZone}
              columns={8}
              selectedId={tables.find((table) => table.name === ticket.table)?.id ?? null}
              onSelect={pick}
              pickable={(table) => table.status !== 'out' && (!ticket.split || table.status === 'busy' || table.status === 'bill')}
              empty={failed ? tr('Les tables n’ont pas pu être lues. Fermez et réessayez.') : tr('Aucune table pour le moment : ajoutez vos tables dans la page Tables.')}
              actions={(
                <div className="flex items-center gap-2 text-[15px] font-semibold">
                  <span>{tr('Couverts')}</span>
                  <button type="button" aria-label={tr('Moins de couverts')} data-testid="table-covers-less" className={step} disabled={covers <= 0} onClick={() => setCovers((n) => Math.max(0, n - 1))}><Minus className="h-4 w-4" /></button>
                  <span data-testid="table-covers" className="w-8 text-center tabular-nums">{covers || '—'}</span>
                  <button type="button" aria-label={tr('Plus de couverts')} data-testid="table-covers-more" className={step} disabled={covers >= MAX_COVERS} onClick={() => setCovers((n) => Math.min(MAX_COVERS, n + 1))}><Plus className="h-4 w-4" /></button>
                  {ticket.table && !ticket.opened ? (
                    <button type="button" data-testid="table-none" className="ms-2 h-11 rounded-lg border px-4" onClick={onNone}>{tr('Sans table')}</button>
                  ) : null}
                </div>
              )}
            />
          ) : <p className="p-8 text-center text-base">{tr('Chargement des tables…')}</p>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
