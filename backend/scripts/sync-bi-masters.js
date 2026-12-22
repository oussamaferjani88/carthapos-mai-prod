#!/usr/bin/env node
/**
 * Create or update the master BI dashboards in Metabase from bi-masters/dashboards.js and link
 * them in the dashboard catalogue. Idempotent: run it after changing a dashboard definition,
 * and once on each new environment (after Metabase is up and the warehouse is connected).
 *
 *   npm run bi:sync-masters                    all business types
 *   npm run bi:sync-masters -- restaurant cafe some of them
 *   npm run bi:sync-masters -- --dry-run       what would change, writes nothing
 *   npm run bi:sync-masters -- --force         rebuild even unchanged masters
 */
require('dotenv').config();
const { PrismaClient } = require('@prisma/client');
const { syncMasters } = require('../services/bi-masters-sync');

(async () => {
  const args = process.argv.slice(2);
  const types = args.filter((a) => !a.startsWith('--'));
  const prisma = new PrismaClient();
  try {
    const { databaseId, formatting, results } = await syncMasters({
      prisma,
      types: types.length ? types : undefined,
      force: args.includes('--force'),
      dryRun: args.includes('--dry-run'),
    });
    console.log(`Warehouse database in Metabase: ${databaseId}`);
    console.log(`French number and date format: ${formatting.length ? `set (${formatting.join(", ")})` : "already set"}`);
    for (const r of results) console.log(`  ${r.type.padEnd(11)} ${r.status.padEnd(12)} dashboard ${r.dashboardId ?? '—'}${r.catalogue ? ` (${r.catalogue})` : ''}`);
  } catch (e) {
    console.error(`❌ ${e.message}`);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
})();
