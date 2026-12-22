/**
 * The BI dashboard catalogue: one entry per business type the platform sells
 * (config/moduleCatalog.json sectors), shown to clients in the portal's request wizard.
 *
 * Each entry promises only figures the warehouse can give (BI_DASHBOARDS_PLAN.md §3).
 * `metabaseDashboardId` is a placeholder until the business type's master dashboard is
 * created in Metabase; the dashboard script then records the real id, and the boot sync
 * (syncBiTemplates) never overwrites an id already stored.
 *
 * RETIRED_BUSINESS_TYPES stay in the table (old requests point at them) but are hidden.
 */

const SHARED_KPIS = ['Chiffre d’affaires', 'Panier moyen', 'Ventes par heure', 'Écarts de caisse'];

const TEMPLATES = [
  {
    businessType: 'restaurant',
    metabaseDashboardId: 3,
    name: 'Restaurant',
    description: 'Ventes, cuisine, tables, caisse, stock et clients d’un restaurant.',
    image: 'ChefHat',
    kpis: [...SHARED_KPIS, 'Temps de préparation', 'Chiffre par table'],
    dimensions: ['Jour / Heure', 'Produit / Catégorie', 'Table', 'Caissier', 'Poste de cuisine'],
    facts: ['Ventes', 'Commandes cuisine', 'Caisse', 'Stock', 'Clients'],
    active: true,
  },
  {
    businessType: 'fast-food',
    metabaseDashboardId: 1007,
    name: 'Fast-food',
    description: 'Ventes, cuisine, heures de pointe, sur place et à emporter d’un fast-food.',
    image: 'Sandwich',
    kpis: [...SHARED_KPIS, 'Temps de préparation', 'Sur place / à emporter'],
    dimensions: ['Jour / Heure', 'Produit / Catégorie', 'Type de commande', 'Caissier', 'Poste de cuisine'],
    facts: ['Ventes', 'Commandes cuisine', 'Caisse', 'Stock', 'Clients'],
    active: true,
  },
  {
    businessType: 'cafe',
    metabaseDashboardId: 1002,
    name: 'Café / Bar',
    description: 'Heures de pointe, produits, tables, caisse et clients fidèles d’un café ou d’un bar.',
    image: 'Coffee',
    kpis: [...SHARED_KPIS, 'Heures de pointe', 'Clients fidèles'],
    dimensions: ['Jour / Heure', 'Produit / Catégorie', 'Table', 'Caissier'],
    facts: ['Ventes', 'Caisse', 'Stock', 'Clients'],
    active: true,
  },
  {
    businessType: 'bakery',
    metabaseDashboardId: 1003,
    name: 'Boulangerie / Pâtisserie',
    description: 'Pic du matin, produits les plus vendus, pertes et stock d’une boulangerie.',
    image: 'Croissant',
    kpis: [...SHARED_KPIS, 'Pièces vendues', 'Pertes (casse, invendus)'],
    dimensions: ['Jour / Heure', 'Produit / Catégorie', 'Caissier'],
    facts: ['Ventes', 'Mouvements de stock', 'Caisse'],
    active: true,
  },
  {
    businessType: 'retail',
    metabaseDashboardId: 1004,
    name: 'Commerce de détail',
    description: 'Marge, rotation du stock, ruptures et fournisseurs d’un commerce.',
    image: 'ShoppingCart',
    kpis: [...SHARED_KPIS, 'Marge', 'Rotation du stock', 'Stock bas'],
    dimensions: ['Jour / Mois', 'Produit / Catégorie', 'Fournisseur', 'Caissier'],
    facts: ['Ventes', 'Stock', 'Mouvements de stock', 'Caisse'],
    active: true,
  },
  {
    businessType: 'pharmacy',
    metabaseDashboardId: 1005,
    name: 'Pharmacie',
    description: 'Ventes, stock critique, marge et fournisseurs d’une pharmacie.',
    image: 'Pill',
    kpis: [...SHARED_KPIS, 'Stock critique', 'Marge'],
    dimensions: ['Jour / Mois', 'Produit / Catégorie', 'Fournisseur', 'Caissier'],
    facts: ['Ventes', 'Stock', 'Mouvements de stock', 'Caisse'],
    active: true,
  },
  {
    businessType: 'beauty',
    metabaseDashboardId: 1006,
    name: 'Salon de beauté',
    description: 'Rendez-vous, absences, chiffre par prestation et clientes fidèles d’un salon.',
    image: 'Sparkles',
    kpis: [...SHARED_KPIS, 'Rendez-vous', 'Taux d’absence', 'Chiffre par prestation'],
    dimensions: ['Jour / Heure', 'Prestation', 'Caissier', 'Client'],
    facts: ['Ventes', 'Rendez-vous', 'Caisse', 'Clients'],
    active: true,
  },
];

/** Old business types: kept for existing requests, hidden from new ones. */
const RETIRED_BUSINESS_TYPES = ['salon', 'hotel'];

/**
 * Make the catalogue table match TEMPLATES (idempotent, run at every boot).
 * Never overwrites a dashboard id already stored: that id is the real master's.
 */
async function syncBiTemplates(prisma) {
  let created = 0;
  let updated = 0;
  for (const t of TEMPLATES) {
    const existing = await prisma.biDashboardTemplate.findUnique({ where: { businessType: t.businessType } });
    const { metabaseDashboardId, ...content } = t;
    if (existing) {
      await prisma.biDashboardTemplate.update({ where: { businessType: t.businessType }, data: content });
      updated += 1;
    } else {
      await prisma.biDashboardTemplate.create({ data: t });
      created += 1;
    }
  }
  const retired = await prisma.biDashboardTemplate.updateMany({
    where: { businessType: { in: RETIRED_BUSINESS_TYPES }, active: true },
    data: { active: false },
  });
  return { created, updated, retired: retired.count };
}

module.exports = { TEMPLATES, RETIRED_BUSINESS_TYPES, syncBiTemplates };
