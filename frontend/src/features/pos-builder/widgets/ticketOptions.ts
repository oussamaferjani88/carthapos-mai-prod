/**
 * What the Comptoir ticket offers the cashier, chosen in the editor's « Ticket »
 * settings and honoured by the POS (the same block draws both).
 *
 * Stored on the block's own props, absent = the default below, so older designs are
 * unchanged. At least one payment always remains: a ticket nobody can pay is a dead till
 * ({@link ticketOptions} puts « Espèces » back).
 */
export interface TicketOptions {
  readonly payCash: boolean;
  readonly payCard: boolean;
  readonly payOther: boolean;
  readonly showVat: boolean;
  /** The table and its covers at the top; only a shop with tables has one. */
  readonly showTable: boolean;
  readonly btnDiscount: boolean;
  readonly btnHold: boolean;
  readonly btnClear: boolean;
}

export const TICKET_DEFAULTS: TicketOptions = {
  payCash: true,
  payCard: true,
  payOther: false,
  showVat: true,
  showTable: true,
  btnDiscount: true,
  btnHold: true,
  btnClear: true,
};

export function ticketOptions(props: Readonly<Record<string, unknown>>): TicketOptions {
  const read = (key: keyof TicketOptions) => (typeof props[key] === 'boolean' ? (props[key] as boolean) : TICKET_DEFAULTS[key]);
  const options = {
    payCash: read('payCash'),
    payCard: read('payCard'),
    payOther: read('payOther'),
    showVat: read('showVat'),
    showTable: read('showTable'),
    btnDiscount: read('btnDiscount'),
    btnHold: read('btnHold'),
    btnClear: read('btnClear'),
  };
  return options.payCash || options.payCard || options.payOther ? options : { ...options, payCash: true };
}
