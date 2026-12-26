/**
 * The titles and rows the summary cards come with. The data names them in French (a row is
 * found by that name); on screen they are in the language of the screen. A title the owner
 * typed is not one of them and stays as it is.
 */
const KEYS: Readonly<Record<string, string>> = {
  'Santé du business': 'health',
  'Revenus du jour': 'revenue',
  'Stock faible': 'lowStock',
  'Produits en rupture': 'outOfStock',
  'Ticket moyen': 'averageTicket',
  'Inventaire': 'inventory',
  'Total produits': 'totalProducts',
  'Valeur stock': 'stockValue',
  'Rupture': 'out',
  'Caisse': 'till',
  'Départ': 'float',
  'Ventes du jour': 'sales',
  'Nombre de ventes': 'salesCount',
};

export const summaryLabel = (text: string, t: (key: string) => string): string =>
  (KEYS[text] ? t(`widgets.keyValueCard.rows.${KEYS[text]}`) : text);
