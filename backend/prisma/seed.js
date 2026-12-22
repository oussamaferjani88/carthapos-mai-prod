/**
 * npm run db:seed — what the server does by itself at every boot (utils/autoSeed.js):
 * permissions, the BI dashboard catalogue and the modules of the catalogue
 * (config/moduleCatalog.json through utils/moduleCatalog.js), plus a demo client and
 * licence on an empty database outside production.
 *
 * It creates no user: the first SUPER_ADMIN comes from ADMIN_INITIAL_USERNAME /
 * ADMIN_INITIAL_EMAIL / ADMIN_INITIAL_PASSWORD (utils/bootstrapAdmin.js) or
 * `npm run db:create-admin`.
 */
require('dotenv').config();
const autoSeed = require('../utils/autoSeed');
const { databaseRows } = require('../utils/moduleCatalog');

autoSeed()
  .then(() => {
    console.log(`✅ Seed done (${databaseRows().length} modules in the catalogue).`);
    process.exit(0);
  })
  .catch((error) => {
    console.error('❌ Seed failed:', error);
    process.exit(1);
  });
