/**
 * Shows, in the till's language, a text the till itself wrote in the database (always in
 * French: a stock movement's reason, a department, the audit log). A text the owner typed
 * is not one of these and comes back as it is.
 */
import { getLanguage, tr } from './i18n';

/** Sentences with a name or a number in them; the most precise first. */
export const SENTENCES = [
  'Vente #{number} (complétée)', 'Ingrédients de la vente #{number}', 'Vente #{number}',
  'Réception annulée ({number})', 'Réception {number}', 'Production annulée : {name}', 'Production : {name}',
  'Retour {number} du ticket {ticket} : {reason}', 'Retour {number} du ticket {ticket}',
  'Seuil d\'alerte de « {name} » : {from} → {to}',
  'Compte verrouillé après {count} tentatives PIN échouées', 'Compte verrouillé après {count} tentatives échouées',
  'Tentative de connexion échouée ({count}/{max})', 'Tentative PIN échouée ({count}/{max})',
  'Utilisateur {name} créé', 'Utilisateur {name} mis à jour', 'Utilisateur {name} désactivé',
  'Client "{name}" créé', 'Client "{name}" modifié', 'Client "{name}" activé', 'Client "{name}" désactivé', 'Client #{number} supprimé',
  'Fournisseur "{name}" créé', 'Fournisseur "{name}" modifié', 'Fournisseur #{number} supprimé', 'Fournisseur #{number} activé', 'Fournisseur #{number} désactivé',
  'Famille "{name}" renommée en "{to}" ({count} produits déplacés)', 'Famille "{name}" créée', 'Famille "{name}" supprimée',
  'Caisse ouverte avec un fonds de {amount} TND', 'Ouverture de caisse #{number} — fonds: {amount} TND',
  'Caisse fermée. Écart: {amount} TND', 'Fermeture de caisse #{number} — écart: {amount} TND',
];
/** Whole texts and words, translated by `tr` directly: listed so that the dictionaries hold them. */
export const WORDS = [
  'Cuisine', 'Bar', 'Caféteria', 'Pâtisserie', 'Boulangerie', 'Grill', 'Pizza', 'Salades', 'Comptoir', 'À emporter', 'Livraison', 'Sur place',
  'pièce', 'kg', 'g', 'L', 'cl', 'ml', 'm', 'boîte', 'paquet', 'litre', 'mètre', 'lot', 'unité', 'carton', 'sachet', 'bouteille',
  'Ingrédients', 'Services', 'Menus', 'Non classé', 'Administrateur', 'Inconnu', 'Caisse',
  'Invendu', 'Abîmé', 'Raté', 'Perte', 'Périmé', 'Lot retiré', 'Production', 'Stock de départ', 'Inventaire', 'Import de la liste de produits',
  'Taille ou couleur retirée', 'Correction (tailles et couleurs)', 'Réparti par taille et couleur',
  'Ajustement (page Stock)', 'Réapprovisionnement (page Stock)', 'Vente annulée', 'Fiche du client',
  'Le client a changé d\'avis', 'Produit abîmé', 'Mauvais article', 'Erreur de caisse', 'Autre raison',
  'Connexion réussie', 'Connexion réussie (PIN)', 'Déconnexion', 'Mot de passe modifié', 'Mot de passe réinitialisé par admin', 'PIN configuré', 'PIN supprimé',
  'Caisse automatiquement fermée pour l\'ouverture d\'une nouvelle caisse', 'Platine', 'Or', 'Argent', 'Bronze',
  'Non authentifié', 'Accès refusé', 'Lecture', 'Écriture', 'Suppression',
  'Tableau de bord', 'Ventes', 'Produits', 'Stocks', 'Caisse enregistreuse', 'Clients', 'Fidélité', 'Promotions', 'Tables', 'Menus et suppléments',
  'Rendez-vous', 'Paiements avancés', 'Cartes cadeaux', 'Ordonnances', 'Fournisseurs', 'Utilisateurs', 'Rapports', 'Paramètres', 'Matériel',
  'Accès refusé: réservé aux administrateurs', 'Module non inclus dans la licence', 'Non authentifié: session absente ou expirée, reconnectez-vous',
];

/** The titles the editor's models come with: a design keeps them in French, as it was saved. */
export const DESIGN_TEXTS = [
  "Chiffre d'Affaires", "Taux d'utilisation", 'Cartes actives', 'Catégories', 'Clients Uniques', 'Clients', 'Commandes', 'Disponibles', 'En attente',
  'En préparation', 'Indisponibles', 'Livraisons', 'Panier Moyen', 'Partielles', 'Profit du jour', 'Prêtes', 'Revenus du jour', 'Ruptures', 'Stock faible',
  'Tables ouvertes', 'Taux succès', 'Terminées', 'Ticket moyen', 'Total Ventes', 'Total articles', 'Total cartes', 'Total commandes', 'Total journalier', 'Total produits',
  'Total', 'Transactions', 'Valeur du stock', 'Valeur restante', 'Valeur stock', 'Valeur totale', 'À emporter', 'Modes de Paiement', 'Paramètres',
  'Top 5 Produits', 'Évolution des Ventes', 'Revenus par période',
];

/** A block of the design with those titles in the till's language; a title the owner wrote stays theirs. */
export function designBlock(instance) {
  if (getLanguage() === 'fr' || !instance?.props) return instance;
  const props = { ...instance.props };
  for (const name of ['label', 'title', 'subtitle', 'heading', 'body']) if (typeof props[name] === 'string') props[name] = tr(props[name]);
  return { ...instance, props };
}

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const PATTERNS = SENTENCES.map((sentence) => {
  const names = [];
  const source = sentence.split(/(\{\w+\})/).map((part) => {
    if (!/^\{\w+\}$/.test(part)) return escape(part);
    names.push(part.slice(1, -1));
    return '(.+?)';
  }).join('');
  return { sentence, names, pattern: new RegExp(`^${source}$`, 's') };
});

export function trSaved(text) {
  if (typeof text !== 'string' || !text || getLanguage() === 'fr') return text;
  const whole = tr(text);
  if (whole !== text) return whole;
  for (const { sentence, names, pattern } of PATTERNS) {
    const found = pattern.exec(text);
    if (found) return tr(sentence, Object.fromEntries(names.map((name, index) => [name, name === 'reason' ? trSaved(found[index + 1]) : found[index + 1]])));
  }
  // « Produit abîmé — boîte ouverte »: the reason, then the cashier's own words.
  const [first, ...rest] = text.split(' — ');
  return rest.length > 0 && tr(first) !== first ? [tr(first), ...rest].join(' — ') : text;
}
