/** What the staff read in place of the ids the API sends. */

/** plural(2, 'licence') -> « 2 licences ». Zero is singular in French. */
export const plural = (count, one, many = `${one}s`) => `${Number(count || 0).toLocaleString('fr-FR')} ${Math.abs(count) >= 2 ? many : one}`;

// Same ids and names as backend/config/moduleCatalog.json; tests/unit/moduleCatalog.test.js compares them.
export const SECTOR_NAMES = {
  restaurant: 'Restaurant',
  'fast-food': 'Fast-food / Restauration rapide',
  cafe: 'Café / Bar',
  bakery: 'Boulangerie / Pâtisserie',
  retail: 'Commerce de détail',
  pharmacy: 'Pharmacie',
  beauty: 'Salon de beauté',
};
const OLD_SECTORS = { grocery: 'bakery', services: 'beauty', boulangerie: 'bakery', fastfood: 'fast-food', salon: 'beauty', commerce: 'retail', boutique: 'retail' };
export const sectorName = (id) => SECTOR_NAMES[id] || SECTOR_NAMES[OLD_SECTORS[String(id || '').toLowerCase()]] || id || '—';

export const CATEGORY_NAMES = {
  essentials: 'Indispensables',
  stock: 'Stock & produits',
  customers: 'Clients & fidélité',
  restaurant: 'Restauration',
  payments: 'Paiements',
  appointments: 'Beauté & rendez-vous',
  trades: 'Métiers spécialisés',
  management: 'Gestion',
};
export const categoryName = (id) => CATEGORY_NAMES[id] || id || '—';

/** « OUSSAMA [CLIENT] cmt29x… » is stored for a till made in the portal. */
export const personName = (stored) => {
  if (!stored || stored === 'admin') return 'Administration';
  const [, name, role] = /^(.*?)\s*\[(\w+)\]/.exec(stored) || [null, stored];
  return role === 'CLIENT' ? `${name} (client)` : name;
};

export const ROLE_NAMES = { SUPER_ADMIN: 'Super administrateur', ADMIN: 'Administrateur', MANAGER: 'Responsable', USER: 'Utilisateur', CLIENT: 'Client' };

const TARGETS = {
  auth: 'Connexion', client: 'Client', licence: 'Licence', license: 'Licence', sale: 'Vente', user: 'Utilisateur', pos: 'Caisse', usb: 'Clé USB',
  bi: 'BI', module: 'Module', affiliate: 'Parrainage', referral: 'Commission', upload: 'Import', request: 'Demande BI', dashboard: 'Tableau de bord',
};
const VERBS = {
  login: 'connexion', lockout: 'compte bloqué après trop d’essais', 'password.change': 'mot de passe changé', 'password.reset': 'mot de passe réinitialisé',
  create: 'création', update: 'modification', delete: 'suppression', invite: 'invitation', restore: 'restauration', record: 'enregistrement', cancel: 'annulation',
  issue: 'création', configuration: 'configuration modifiée', toggle: 'activée ou désactivée', reissue: 'nouvelle signature', deactivate: 'désactivation',
  suspend: 'suspension', resume: 'reprise', revoke: 'révocation', renew: 'renouvellement', extend: 'prolongation', transfer: 'transfert', modules: 'modules modifiés',
  permissions: 'droits modifiés', generate: 'génération', build: 'construction', cleanup: 'nettoyage', download: 'téléchargement', write: 'écriture', view: 'consultation',
  publish: 'publication', import: 'import', requests: 'demande', assignments: 'attribution', notifications: 'notifications', history: 'historique', manage: 'modification',
};
/** An audit code (`licence.revoke`) in words; an unknown one stays readable as it is. */
export const auditAction = (code) => {
  const [target, ...rest] = String(code || '').split('.');
  if (code === 'auth.login') return 'Connexion';
  const verb = VERBS[rest.join('.')];
  return TARGETS[target] && verb ? `${TARGETS[target]} : ${verb}` : code;
};

/** A message without the database ids it carries: they mean nothing to a reader. */
export const withoutIds = (text) => String(text || '').replace(/[(#«]?\s*\bc[a-z0-9]{23,}\b\s*[)»]?/g, ' ').replace(/traitement ETL/g, 'traitement').replace(/\s+([.,])/g, '$1').replace(/\s{2,}/g, ' ').trim();
