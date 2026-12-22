const { PrismaClient } = require('@prisma/client');

// Use existing prisma instance if passed, or create new one
const prisma = new PrismaClient();

async function autoSeed() {
    // RBAC permissions are seeded + users normalized on EVERY startup (idempotent).
    try {
        const { seedPermissions, normalizeUsers } = require('./seedPermissions');
        const seeded = await seedPermissions(prisma);
        console.log(`🔑 Permission catalog ensured: ${seeded} permissions`);
        const changes = await normalizeUsers(prisma);
        if (changes.length) {
            console.log('👤 User normalization changes:');
            changes.forEach((c) => console.log(`   - ${c}`));
        }
    } catch (error) {
        console.error('❌ Permission seed failed:', error);
    }

    // The BI dashboard catalogue (utils/biTemplateCatalog.js), synced at every boot.
    // A dashboard id already stored is kept: it is the real Metabase master's.
    try {
        const { syncBiTemplates } = require('./biTemplateCatalog');
        const r = await syncBiTemplates(prisma);
        console.log(`📊 BI dashboard catalogue ensured: ${r.created} created, ${r.updated} updated, ${r.retired} retired`);
    } catch (error) {
        console.error('❌ BI dashboard template seed failed:', error);
    }

    try {
        // 1. The module catalogue (config/moduleCatalog.json) is the one source of truth:
        //    its rows are upserted on EVERY boot, so names, categories and the mandatory
        //    flag can never drift from it (MODULES_AUDIT.md, item 1).
        const { databaseRows } = require('./moduleCatalog');
        const modules = databaseRows();
        const alreadySeeded = (await prisma.module.count()) > 0;
        for (const moduleData of modules) {
            await prisma.module.upsert({
                where: { name: moduleData.name },
                update: moduleData,
                create: moduleData
            });
        }
        console.log(`📦 Module catalogue ensured: ${modules.length} modules`);

        // 2. Test data, only on a database that had no module before this boot (the
        //    previous rule, unchanged).
        if (alreadySeeded) {
            console.log('✅ Database already seeded (Modules exist).');
            return;
        }

        // Demo data (a test client and licence) never goes into a production database.
        if (process.env.NODE_ENV === 'production') {
            console.log('✅ Auto-Seed completed (production: catalogue only, no demo data).');
            return;
        }

        console.log('🌱 Database is empty. Starting Auto-Seed...');

        // 3. Create Test Client
        console.log('👤 Creating test client...');
        const testClient = await prisma.client.upsert({
            where: { email: 'test@example.com' },
            update: {},
            create: {
                name: 'Restaurant Le Gourmet',
                email: 'test@example.com',
                phone: '+33 1 23 45 67 89',
                address: '123 Rue de la Paix, 75001 Paris'
            }
        });

        // 4. No default user: there is no admin/admin123 any more. The first SUPER_ADMIN comes
        //    from ADMIN_INITIAL_USERNAME / ADMIN_INITIAL_EMAIL / ADMIN_INITIAL_PASSWORD
        //    (utils/bootstrapAdmin.js), or `npm run db:create-admin`.

        // 5. Create Test License
        console.log('📄 Creating test license...');
        // We need to fetch modules we just created to link them
        const { sectorPreset } = require('./moduleCatalog');
        const restaurantModules = await prisma.module.findMany({
            where: { name: { in: sectorPreset('restaurant') } }
        });

        const testLicense = await prisma.license.upsert({
            where: { licenseKey: 'POS-TEST-LICENSE-2024' },
            update: {},
            create: {
                clientId: testClient.id,
                licenseKey: 'POS-TEST-LICENSE-2024',
                sector: 'restaurant',
                licenseType: 'LIFETIME',
                expirationDate: null,
                isActive: true,
                machineId: null
            }
        });

        // Link modules to license
        for (const module of restaurantModules) {
            await prisma.licenseModule.upsert({
                where: {
                    licenseId_moduleId: {
                        licenseId: testLicense.id,
                        moduleId: module.id
                    }
                },
                update: { isEnabled: true },
                create: {
                    licenseId: testLicense.id,
                    moduleId: module.id,
                    isEnabled: true
                }
            });
        }

        // License Configuration
        await prisma.licenseConfiguration.upsert({
            where: { licenseId: testLicense.id },
            update: {},
            create: {
                licenseId: testLicense.id,
                businessName: 'Restaurant Le Gourmet',
                logo: null,
                primaryColor: '#D97706',
                secondaryColor: '#92400E',
                accentColor: '#F59E0B',
                backgroundColor: '#FFFFFF',
                textColor: '#1F2937',
                currency: 'TND',
                taxRate: 20.0,
                language: 'fr',
                timezone: 'Europe/Paris'
            }
        });

        console.log('✅ Auto-Seed completed successfully!');

    } catch (error) {
        console.error('❌ Auto-Seed failed:', error);
    }
}

module.exports = autoSeed;
