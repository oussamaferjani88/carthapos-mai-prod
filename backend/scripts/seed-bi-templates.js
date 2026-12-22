// ─── Seed: BI dashboard templates ─────────────────────────────
// Registers the dashboard templates used by the RequestWizard and by
// dashboard generation (bi-dashboards generate/publish). Idempotent —
// upserts on businessType, never deletes.
//
// The catalogue itself lives in utils/biTemplateCatalog.js (also synced at every boot).
//
// Usage: npm run seed:bi-templates   (or node scripts/seed-bi-templates.js)
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

const { syncBiTemplates } = require('../utils/biTemplateCatalog');

async function main() {
  console.log('🌱 Seeding BI dashboard templates...');
  const r = await syncBiTemplates(prisma);
  console.log(`✅ BI dashboard templates: ${r.created} created, ${r.updated} updated, ${r.retired} retired.`);
}

main()
  .catch((e) => {
    console.error('❌ Error seeding BI dashboard templates:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
