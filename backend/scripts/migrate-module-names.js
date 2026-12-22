
/**
 * Moves stored licences onto the module catalogue (MODULES_AUDIT.md item 6).
 *
 *   node backend/scripts/migrate-module-names.js            # dry run: prints the plan
 *   node backend/scripts/migrate-module-names.js --apply    # writes it
 *
 * What it changes (the plan is computed first by `planMigration`, a pure function):
 *   - a LicenseModule pointing at a module row with an OLD name (`kitchen-printer`,
 *     `table-management`...) is moved to the catalogue row of the same module;
 *   - License.sector with an old id (`grocery`, `services`, `boutique`...) becomes the
 *     canonical id (catalogue `sectors`);
 *   - LicenseConfiguration.rawConfig.modules entries become catalogue ids.
 *
 * What it NEVER changes: a signed licence (`signature`, `signedLicensePayload`) or a
 * licence file a client holds. A POS reading an old-format licence maps the old names
 * itself (pos-template/src/electron/security/enabledModules.cjs). Licences whose signed
 * payload still names old modules, or lacks a mandatory module, are only LISTED as
 * "to re-issue": re-issuing is the explicit PUT /api/licenses/:id/modules, which signs a
 * NEW file (licenseService.changeModules).
 */

const catalog = require('../utils/moduleCatalog');

/**
 * @param {{ modules: {id,name}[], licenseModules: {id,licenseId,moduleId,isEnabled}[],
 *           licenses: {id,sector,signedLicensePayload?}[], configurations: {licenseId,rawConfig}[] }} data
 * @returns {{ moveLicenseModules, sectors, rawConfigs, toReissue, unknown }}
 */
function planMigration({ modules = [], licenseModules = [], licenses = [], configurations = [] }) {
  const rowByName = new Map(modules.map((m) => [m.name, m]));
  const rowById = new Map(modules.map((m) => [m.id, m]));
  const moveLicenseModules = [];
  const unknown = [];

  for (const lm of licenseModules) {
    const row = rowById.get(lm.moduleId);
    if (!row) continue;
    if (catalog.getModule(row.name)) continue; // already a catalogue module
    const id = catalog.normalizeModuleId(row.name);
    const target = id ? rowByName.get(id) : null;
    if (!target) {
      unknown.push({ licenseId: lm.licenseId, module: row.name });
      continue;
    }
    const duplicate = licenseModules.some((other) => other.licenseId === lm.licenseId && other.moduleId === target.id);
    moveLicenseModules.push({ licenseModuleId: lm.id, licenseId: lm.licenseId, from: row.name, to: id, toModuleId: target.id, duplicate });
  }

  const sectors = licenses
    .map((l) => ({ licenseId: l.id, from: l.sector, to: catalog.normalizeSectorId(l.sector) }))
    .filter((s) => s.to && s.to !== s.from);

  const rawConfigs = [];
  for (const c of configurations) {
    const list = c.rawConfig && Array.isArray(c.rawConfig.modules) ? c.rawConfig.modules : null;
    if (!list) continue;
    const mapped = list.map((entry) => {
      if (typeof entry !== 'string') return entry;
      const row = rowById.get(entry);
      return row ? entry : catalog.normalizeModuleId(entry) || entry;
    });
    if (mapped.some((v, i) => v !== list[i])) rawConfigs.push({ licenseId: c.licenseId, from: list, to: mapped });
  }

  const mandatory = catalog.mandatoryIds();
  const toReissue = licenses
    .filter((l) => l.signedLicensePayload && Array.isArray(l.signedLicensePayload.modules))
    .map((l) => {
      const names = l.signedLicensePayload.modules.map((m) => (typeof m === 'string' ? m : m && m.name)).filter(Boolean);
      const oldNames = names.filter((n) => !catalog.getModule(n));
      const missingMandatory = mandatory.filter((id) => !names.map(catalog.normalizeModuleId).includes(id));
      return { licenseId: l.id, oldNames, missingMandatory };
    })
    .filter((r) => r.oldNames.length || r.missingMandatory.length);

  return { moveLicenseModules, sectors, rawConfigs, toReissue, unknown };
}

/** Writes a plan (no signature, no signed payload touched). */
async function applyMigration(prisma, plan) {
  for (const move of plan.moveLicenseModules) {
    if (move.duplicate) await prisma.licenseModule.delete({ where: { id: move.licenseModuleId } });
    else await prisma.licenseModule.update({ where: { id: move.licenseModuleId }, data: { moduleId: move.toModuleId } });
  }
  for (const s of plan.sectors) await prisma.license.update({ where: { id: s.licenseId }, data: { sector: s.to } });
  for (const c of plan.rawConfigs) {
    const row = await prisma.licenseConfiguration.findUnique({ where: { licenseId: c.licenseId } });
    await prisma.licenseConfiguration.update({ where: { licenseId: c.licenseId }, data: { rawConfig: { ...row.rawConfig, modules: c.to } } });
  }
}

async function main() {
  const apply = process.argv.includes('--apply');
  const { PrismaClient } = require('@prisma/client');
  const prisma = new PrismaClient();
  try {
    const data = {
      modules: await prisma.module.findMany({ select: { id: true, name: true } }),
      licenseModules: await prisma.licenseModule.findMany(),
      licenses: await prisma.license.findMany({ select: { id: true, sector: true, signedLicensePayload: true } }),
      configurations: await prisma.licenseConfiguration.findMany({ select: { licenseId: true, rawConfig: true } }),
    };
    const plan = planMigration(data);
    console.log(JSON.stringify(plan, null, 2));
    if (apply) {
      await applyMigration(prisma, plan);
      console.log('applied');
    } else {
      console.log('dry run: nothing written (pass --apply to write)');
    }
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}

module.exports = { planMigration, applyMigration };
