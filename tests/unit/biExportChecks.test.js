/**
 * Which exports the BI pipeline accepts (backend/services/bi-schema-registry.js and
 * backend/services/etl-pipeline.js).
 *
 *  - The export's format version: any version with the server's MAJOR version loads, so a
 *    POS installed months ago keeps working after a server update (it used to need the
 *    exact same version).
 *  - The shop: an export whose metadata names another client is refused, at upload and at
 *    load, instead of replacing this client's dashboards with another shop's figures (it
 *    used to be only logged).
 */
const { describe, it, expect, beforeEach, afterEach } = require('@jest/globals');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const BACKEND = path.join(ROOT, 'backend');
const PRISMA_CLIENT = require.resolve('@prisma/client', { paths: [path.join(BACKEND, 'services')] });
const WAREHOUSE_CLIENT = path.join(BACKEND, 'prisma-warehouse', 'client.js');
const ETL = path.join(BACKEND, 'services', 'etl-pipeline.js');
const registry = require(path.join(BACKEND, 'services', 'bi-schema-registry.js'));
const { IPCBiExportHandler } = require(path.join(ROOT, 'pos-template', 'src', 'electron', 'handlers', 'ipc-bi-export-handler.cjs'));

const A = 'cmtenantaaaa0000000000001';
const B = 'cmtenantbbbb0000000000002';

function loadEtl(upload) {
  let etl;
  jest.isolateModules(() => {
    jest.doMock(PRISMA_CLIENT, () => ({ PrismaClient: function PrismaClient() {
      return { biUpload: { findUnique: async () => upload } };
    } }));
    jest.doMock(WAREHOUSE_CLIENT, () => ({}));
    etl = require(ETL);
  });
  return etl;
}

/** A small export ZIP, written by the POS's own ZIP writer. */
async function exportZip(dir, metadata) {
  // Every dataset the server requires, as a header line (the server's own column list).
  const files = registry.REQUIRED_DATASETS.map((ds) => ({
    name: `${ds}.csv`,
    data: `${registry.SCHEMAS[ds].columns.map((c) => c.name).join(',')}\n`,
  }));
  files.push({ name: 'metadata.json', data: JSON.stringify({ business_type: 'restaurant', ...metadata }) });
  const file = path.join(dir, `export_${Date.now()}_${Math.random().toString(16).slice(2)}.zip`);
  await IPCBiExportHandler.prototype._createZip(files, file);
  return file;
}

describe('export format version', () => {
  it('the server is on major version 2', () => {
    expect(registry.parseSchemaVersion(registry.BI_SCHEMA_VERSION).major).toBe(2);
  });

  it('accepts every 2.x export, older or newer than the server', () => {
    for (const v of ['2.0.0', '2.1.3', registry.BI_SCHEMA_VERSION, '2.9.0']) {
      expect(registry.schemaVersionProblem(v)).toBeNull();
    }
  });

  it('refuses another major version or an unreadable one, saying what to do', () => {
    expect(registry.schemaVersionProblem('1.4.0')).toMatch(/trop ancienne.*Mettez le POS à jour/);
    expect(registry.schemaVersionProblem('3.0.0')).toMatch(/plus récente/);
    for (const v of ['', '2.2', 'abc', null, undefined]) {
      expect(registry.schemaVersionProblem(v)).toMatch(/illisible/);
    }
  });
});

describe('the shop that made the export', () => {
  let dir;
  beforeEach(() => {
    jest.resetModules();
    jest.spyOn(console, 'log').mockImplementation(() => {});
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bi-checks-'));
  });
  afterEach(() => {
    jest.restoreAllMocks();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('an upload of the client\'s own export validates', async () => {
    const etl = loadEtl({ id: 'u1', clientId: A });
    const zip = await exportZip(dir, { schema_version: '2.0.0', client_id: A });
    const result = await etl.extractAndValidate('u1', zip);
    expect(result.metadata.biSchemaVersion).toBe('2.0.0');
  });

  it('an upload of another shop\'s export is refused, as a data problem (no retry)', async () => {
    const etl = loadEtl({ id: 'u1', clientId: A });
    const zip = await exportZip(dir, { schema_version: registry.BI_SCHEMA_VERSION, client_id: B });
    const error = await etl.extractAndValidate('u1', zip).catch((e) => e);
    expect(error.message).toMatch(/autre établissement/);
    expect(error.permanent).toBe(true);
  });

  it('an export of another major version is refused at upload', async () => {
    const etl = loadEtl({ id: 'u1', clientId: A });
    const zip = await exportZip(dir, { schema_version: '1.0.0', client_id: A });
    await expect(etl.extractAndValidate('u1', zip)).rejects.toThrow(/trop ancienne/);
  });

  it('an export that names no shop (an old POS) cannot be checked and is let through', async () => {
    const etl = loadEtl({ id: 'u1', clientId: A });
    for (const client_id of [undefined, 'unknown-client']) {
      const zip = await exportZip(dir, { schema_version: registry.BI_SCHEMA_VERSION, client_id });
      await expect(etl.extractAndValidate('u1', zip)).resolves.toBeTruthy();
    }
  });

  it('the load refuses it too, and its tenant stays the upload\'s owner', async () => {
    const etl = loadEtl({ id: 'u1', clientId: A });
    await expect(etl._tenantOfUpload('u1', { clientId: B })).rejects.toThrow(/autre établissement/);
    await expect(etl._tenantOfUpload('u1', { clientId: A })).resolves.toBe(A);
    await expect(etl._tenantOfUpload('u1', { clientId: 'unknown-client' })).resolves.toBe(A);
  });
});
