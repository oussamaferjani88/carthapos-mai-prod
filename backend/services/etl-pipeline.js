const fs = require('fs');
const { safeRemove } = require('../utils/safeRemove');
const path = require('path');
const os = require('os');
const readline = require('readline');
const { extractZipBounded } = require('./zipExtract');
const BiSchemaRegistry = require('./bi-schema-registry');
const dataPreparationService = require('./data-preparation-service');
const { parseInteger, parseNumber, parseDate } = require('./bi-data-utils');
const { DATASET_RULES } = require('./data-preparation-service');
const businessTime = require('./bi-business-time');

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
const warehousePrisma = require('../prisma-warehouse/client');

const DEBUG = process.env.BI_DEBUG === 'true';
const { assertTenant } = require('../utils/sql-tenant-filter');

// One warehouse transaction per run (all or nothing). Large exports need a long timeout.
const ETL_TX_TIMEOUT_MS = Number(process.env.BI_ETL_TX_TIMEOUT_MS) || 10 * 60 * 1000;
// Refuse oversized or zip-bomb exports before extracting anything.
const MAX_UNZIPPED_BYTES = Number(process.env.BI_MAX_UNZIPPED_BYTES) || 500 * 1024 * 1024;
const MAX_ZIP_ENTRIES = Number(process.env.BI_MAX_ZIP_ENTRIES) || 200;
const MAX_ROWS_PER_DATASET = Number(process.env.BI_MAX_ROWS_PER_DATASET) || 1000000;
// Read at each extraction (not only at load), so a job and a test see the current value.
const zipLimits = () => ({
  maxBytes: Number(process.env.BI_MAX_UNZIPPED_BYTES) || 500 * 1024 * 1024,
  maxEntries: Number(process.env.BI_MAX_ZIP_ENTRIES) || 200,
});
const maxRows = () => Number(process.env.BI_MAX_ROWS_PER_DATASET) || 1000000;
// readline.close() leaves the file open; on Windows an open file cannot be deleted, so the
// temp folder's cleanup would fail. Close the descriptor and wait for it.
const closeStream = (stream) => new Promise((resolve) => {
  if (stream.closed) return resolve();
  stream.once('close', resolve);
  stream.destroy();
});

// Columns a reviewer correction (overlay) may never set: the tenant and the row keys.
const KEY_COLUMNS = new Set(['tenantid', 'tenant_id', 'clientid', 'client_id', 'exportid', 'export_id', 'id', 'dimclientid']);
function withoutKeyColumns(changes) {
  if (!changes) return changes;
  const out = {};
  for (const [k, v] of Object.entries(changes)) if (!KEY_COLUMNS.has(String(k).toLowerCase())) out[k] = v;
  return out;
}

function log(...args) {
  console.log('[ETL]', ...args);
}

function debug(...args) {
  if (DEBUG) console.log('[ETL:DEBUG]', ...args);
}

class EtlPipeline {

  /**
   * The whole load of one uploaded export. With { managed: true } the job queue
   * (services/etlQueue.js) owns the job row's status, attempts and failure handling; run()
   * only logs to it. A thrown error carries `etlStep` and `permanent` (a data problem that a
   * retry cannot fix: unreadable ZIP, limits, metadata, schema version, validation).
   */
  async run(uploadId, zipPath, { managed = false } = {}) {
    const startTime = Date.now();
    let tempDir = null;
    let step = 'init';

    log(`START uploadId=${uploadId} zipPath=${zipPath}`);

    try {
      /* ── STEP 1: Extract ZIP ──────────────────────────────── */
      step = 'extract';
      log(`STEP 1: Extract ZIP`);
      const t1 = Date.now();
      tempDir = await this._extractZip(zipPath);
      log(`STEP 1 COMPLETE (${Date.now() - t1}ms)`);

      /* ── ZIP inspection ──────────────────────────────────── */
      this._inspectZip(tempDir);

      /* ── STEP 2: Read metadata ──────────────────────────────── */
      step = 'metadata';
      log(`STEP 2: Read metadata.json`);
      const t2 = Date.now();
      const metadata = this._readMetadata(tempDir);
      log(`STEP 2 COMPLETE (${Date.now() - t2}ms)`);
      log(`  clientId=${metadata.clientId}`);
      log(`  businessType=${metadata.businessType}`);
      log(`  schemaVersion=${metadata.biSchemaVersion}`);

      /* ── Tenant: ONLY the upload record's owner, never the ZIP ── */
      metadata.clientId = await this._tenantOfUpload(uploadId, metadata);

      /* ── STEP 3: Schema enforcement ─────────────────────────── */
      step = 'schema-check';
      log(`STEP 3: Validate schema version`);
      const t3 = Date.now();
      this._assertSchemaVersion(metadata);
      log(`STEP 3 COMPLETE (${Date.now() - t3}ms)`);

      /* ── STEP 4: Validate datasets ──────────────────────────── */
      step = 'validate';
      log(`STEP 4: Validate datasets`);
      const t4 = Date.now();
      const { datasets, validation } = await this._validateDatasets(tempDir, metadata);
      log(`STEP 4 COMPLETE (${Date.now() - t4}ms)`);
      for (const [key, v] of Object.entries(validation)) {
        log(`  ${key}: ${v.status}, ${v.rows} rows`);
      }

      /* ── Dev validation report ────────────────────────────── */
      if (DEBUG) this._printValidationReport(uploadId, metadata, validation);

      /* ── STEP 4b: Single preparation pipeline ──────────────── */
      // Both the legacy run() path and the wizard path now go through the
      // exact same dataPreparationService.prepare() so that coercion,
      // enum normalization, dedup and reconciliation behave identically.
      step = 'prepare';
      log(`STEP 4b: Data preparation (single pipeline)`);
      const prepStart = Date.now();
      const preparation = this._prepareDatasets(datasets);
      log(`STEP 4b COMPLETE (${Date.now() - prepStart}ms) — fixes=${preparation.statistics.automaticFixes} warnings=${preparation.statistics.warnings} errors=${preparation.statistics.errors} duplicatesRemoved=${preparation.statistics.duplicatesRemoved}`);

      const preparedDatasets = this._rowsToDatasets(preparation.preparedDatasets, datasets);
      const errorSkip = this._errorSkipMap(preparation.changes);

      /* ── STEP 5-6: Split across main DB + warehouse DB ──────── */
      step = 'transaction';
      log(`STEP 5: Begin DB operations`);
      const t5 = Date.now();

      /* ── Phase 1: Main DB — mark job PROCESSING ────────────── */
      log(`[DB] Phase 1: Mark job PROCESSING`);
      const job = await prisma.$transaction(async (tx) => {
        let job = await tx.biProcessingJob.findFirst({ where: { uploadId } });
        if (job && managed) {
          await this._log(tx, job.id, 'INFO', 'EXTRACT', `ETL started (attempt ${job.attempts})`);
          return job;
        }
        if (job) {
          job = await tx.biProcessingJob.update({
            where: { id: job.id },
            data: { status: 'PROCESSING', startedAt: new Date(), errorMessage: null, completedAt: null, recordsLoaded: 0 },
          });
        } else {
          job = await tx.biProcessingJob.create({
            data: { uploadId, status: 'PROCESSING', startedAt: new Date() },
          });
        }
        await this._log(tx, job.id, 'INFO', 'EXTRACT', 'ETL started');
        return job;
      }, { timeout: 10000 });
      log(`[DB] BiProcessingJob id=${job.id}`);

      /* ── Phase 2: Warehouse DB — load dimensions + facts ───── */
      log(`STEP 5a-b: Load dimensions + facts (one warehouse transaction)`);
      const loadStart = Date.now();
      const { factResult } = await this._loadWarehouse(prisma, preparedDatasets, metadata, uploadId, job, errorSkip, null);
      const recordsLoaded = factResult.recordsLoaded;
      log(`STEP 5a-b COMPLETE (${Date.now() - loadStart}ms) — ${recordsLoaded} records loaded, ${factResult.skippedRows.length} skipped, ${factResult.orphanWarnings.length} orphan rows`);

      const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);

      /* ── Phase 3: Main DB — mark COMPLETED + create analysis request ── */
      log(`STEP 5c: Mark job COMPLETED`);
      await prisma.$transaction(async (tx) => {
        if (!managed) {
          await tx.biProcessingJob.update({
            where: { id: job.id },
            data: { status: 'COMPLETED', completedAt: new Date(), recordsLoaded },
          });
        }

        await tx.biUpload.update({
          where: { id: uploadId },
          data: { status: 'COMPLETED', totalRows: recordsLoaded },
        });

        if (factResult.skippedRows.length > 0) {
          await this._log(tx, job.id, 'WARN', 'LOAD', `${factResult.skippedRows.length} invalid row(s) skipped`);
        }
        for (const [table, n] of Object.entries(factResult.duplicateRows || {})) {
          await this._log(tx, job.id, 'WARN', 'LOAD', `${table}: ${n} duplicate row(s) not loaded (same key twice in the export)`);
        }
        if (factResult.orphanWarnings.length > 0) {
          await this._log(tx, job.id, 'WARN', 'LOAD', `${factResult.orphanWarnings.length} orphan row(s) skipped`);
        }

        await this._log(tx, job.id, 'INFO', 'LOAD', `Pipeline completed in ${elapsed}s — ${recordsLoaded} records`);

        log(`STEP 5d: Create BiAnalysisRequest`);
        try {
          const upload = await tx.biUpload.findUnique({ where: { id: uploadId }, select: { clientId: true, businessType: true } });
          if (upload) {
            await tx.biAnalysisRequest.create({
              data: {
                clientId: upload.clientId,
                uploadId: uploadId,
                businessType: upload.businessType,
                status: 'PENDING',
              },
            });
            log(`BiAnalysisRequest created for uploadId=${uploadId}`);
          }
        } catch (arErr) {
          log(`WARN: Could not create BiAnalysisRequest: ${arErr.message}`);
        }
      }, { timeout: 10000 });

      debug('[DB] All phases committed');
      log(`STEP 6: All DB operations COMMITTED (${Date.now() - t5}ms)`);
      log(`FINISHED SUCCESSFULLY in ${elapsed}s`);

      const result = { success: true, recordsLoaded, elapsed };
      return result;

    } catch (error) {
      log(`FAILED at step "${step}"`);
      log(`error=${error.message}`);
      if (DEBUG) console.error(error.stack);

      error.etlStep = step;
      if (error.permanent === undefined) error.permanent = ['extract', 'metadata', 'schema-check', 'validate', 'prepare'].includes(step);
      if (managed) throw error; // the queue decides: retry, or fail with the reason

      // Try to mark upload failed for visibility
      try {
        await prisma.biUpload.update({
          where: { id: uploadId },
          data: { status: 'FAILED', errorMessage: `[${step}] ${error.message}` },
        });
      } catch {}
      try {
        await prisma.biProcessingJob.updateMany({
          where: { uploadId },
          data: { status: 'FAILED', errorMessage: `[${step}] ${error.message}`, completedAt: new Date() },
        });
      } catch {}

      throw error;
    } finally {
      if (tempDir) {
        safeRemove(tempDir, { retries: 3 });
        debug('Temp directory cleaned up');
      }
    }
  }

  // ─── ZIP inspection ─────────────────────────────────────────

  _inspectZip(extractDir) {
    // Sizes only: the files are read once, streamed, by _validateDatasets.
    log(`[ZIP] Files discovered:`);
    for (const entry of fs.readdirSync(extractDir).sort()) {
      const stat = fs.statSync(path.join(extractDir, entry));
      log(`  ${entry}  size=${stat.size}b`);
    }
  }

  // ─── Extract ──────────────────────────────────────────────────

  /**
   * Refuse an export whose declared uncompressed size, entry count or paths are unsafe
   * (zip bomb, path traversal) before anything is written to disk.
   */
  _checkZipLimits(zipPath) {
    const AdmZip = require('adm-zip');
    let entries;
    try {
      entries = new AdmZip(zipPath).getEntries();
    } catch (e) {
      throw new Error(`Cannot read ZIP: ${e.message}`);
    }
    if (entries.length > MAX_ZIP_ENTRIES) throw new Error(`ZIP has ${entries.length} entries (limit ${MAX_ZIP_ENTRIES}).`);
    let total = 0;
    for (const e of entries) {
      const name = e.entryName.replace(/\\/g, '/');
      if (name.startsWith('/') || name.split('/').includes('..') || /^[a-zA-Z]:/.test(name)) throw new Error(`ZIP entry "${e.entryName}" has an unsafe path.`);
      total += Number(e.header && e.header.size) || 0;
      if (total > MAX_UNZIPPED_BYTES) throw new Error(`ZIP expands to more than ${MAX_UNZIPPED_BYTES} bytes (limit BI_MAX_UNZIPPED_BYTES).`);
    }
    return { entries: entries.length, bytes: total };
  }

  /**
   * Extract the export into a new temp folder, asynchronously, with the entry count, the
   * paths and the INFLATED byte count enforced while extracting (services/zipExtract.js).
   * The folder is removed on any error; the caller removes it after use.
   */
  async _extractZip(zipPath) {
    this._checkZipLimits(zipPath); // declared sizes: a cheap first refusal
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bi-etl-'));
    try {
      await extractZipBounded(zipPath, tempDir, zipLimits());
      return tempDir;
    } catch (e) {
      safeRemove(tempDir, { retries: 3 });
      throw e;
    }
  }

  // ─── Read metadata ─────────────────────────────────────────────

  _readMetadata(extractDir) {
    const metaPath = path.join(extractDir, 'metadata.json');
    if (!fs.existsSync(metaPath)) {
      throw new Error('metadata.json not found in ZIP archive');
    }

    const raw = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
    return {
      // Informational only: the tenant is always the upload record's owner (_tenantOfUpload).
      clientId: raw.client_id || null,
      businessName: raw.business_name || null,
      businessType: raw.business_type || 'unknown',
      biSchemaVersion: raw.schema_version ?? raw.bi_schema_version ?? '0.0.0',
      enabledModules: raw.enabled_modules || [],
      exportTimestamp: raw.export_timestamp || null,
      // The shop's timezone: UTC timestamps are converted to it (bi-business-time.js).
      timezone: raw.timezone || null,
    };
  }

  // ─── Validate datasets ─────────────────────────────────────────

  /**
   * Read a CSV line by line (never the whole file in memory). Calls onRow(line, index) for
   * each non-empty data line; stops reading as soon as the row limit is exceeded.
   * @returns {Promise<{ header: string|null, rows: number }>}
   */
  async _streamCsv(csvPath, ds, onRow) {
    const input = fs.createReadStream(csvPath, { encoding: 'utf8' });
    const rl = readline.createInterface({ input, crlfDelay: Infinity });
    let header = null;
    let rows = 0;
    const limit = maxRows();
    try {
      for await (const raw of rl) {
        const line = header === null ? raw.replace(/^\uFEFF/, '') : raw;
        if (header === null) {
          if (!line.trim()) continue;
          header = line;
          continue;
        }
        if (!line.trim()) continue;
        rows += 1;
        if (rows > limit) throw new Error(`Dataset "${ds}.csv" has more than ${limit} rows (limit BI_MAX_ROWS_PER_DATASET).`);
        onRow(line, rows - 1);
      }
    } finally {
      rl.close();
      await closeStream(input);
    }
    return { header, rows };
  }

  async _validateDatasets(extractDir, metadata, lenient = false) {
    const datasets = {};
    const validation = {};
    const required = BiSchemaRegistry.REQUIRED_DATASETS;
    const optional = BiSchemaRegistry.OPTIONAL_DATASETS;
    const businessType = metadata.businessType;
    const enabledModules = Array.isArray(metadata.enabledModules) ? metadata.enabledModules : [];

    for (const ds of required) {
      const csvPath = path.join(extractDir, `${ds}.csv`);
      if (!fs.existsSync(csvPath)) {
        throw new Error(`Required dataset "${ds}.csv" not found in ZIP`);
      }
    }

    // Only optional datasets applicable to this business configuration are
    // expected. Datasets whose module is disabled or whose business type does
    // not match are hidden (the export legitimately never produces them).
    const applicableOptional = optional.filter((ds) =>
      BiSchemaRegistry.isDatasetApplicable(ds, businessType, enabledModules)
    );

    for (const ds of [...required, ...applicableOptional]) {
      const isRequired = required.includes(ds);
      const csvPath = path.join(extractDir, `${ds}.csv`);
      if (!fs.existsSync(csvPath)) {
        // Required files are enforced above; only optional files reach here.
        validation[ds] = {
          status: 'NOT_EXPORTED',
          rows: 0,
          required: false,
          severity: 'INFO',
          warnings: ['Non exporté — jeu optionnel non requis pour ce business ou cet export'],
        };
        continue;
      }

      // Header first (one line), then the rows streamed one by one: the whole file is never
      // held in memory, and reading stops at the row limit.
      const first = await this._firstLine(csvPath);
      if (first === null) {
        validation[ds] = {
          status: 'EMPTY',
          rows: 0,
          required: isRequired,
          severity: isRequired ? 'WARN' : 'INFO',
          warnings: ['Fichier présent mais vide'],
        };
        continue;
      }
      const headerColumns = first.split(',').map(c => c.trim());
      const colValidation = BiSchemaRegistry.validateCsvColumns(ds, headerColumns);
      if (!colValidation.valid) {
        if (required.includes(ds)) {
          throw new Error(`Validation failed for required dataset ${ds}.csv: ${colValidation.errors.join('; ')}`);
        }
        validation[ds] = {
          status: 'SKIPPED',
          rows: 0,
          required: false,
          severity: 'ERROR',
          errors: colValidation.errors,
        };
        continue;
      }

      const parsedRows = [];
      const typeErrors = [];
      let refused = false;
      await this._streamCsv(csvPath, ds, (line, idx) => {
        if (refused) return;
        const row = BiSchemaRegistry.parseCsvRow(headerColumns, line);
        for (const err of BiSchemaRegistry.validateCsvTypes(ds, row)) {
          typeErrors.push(`Row ${idx + 2}: ${err}`);
          // Strict mode refuses the file anyway: stop keeping rows after 10 errors.
          if (!lenient && typeErrors.length >= 10) refused = true;
        }
        if (!refused) parsedRows.push({ row, lineIndex: idx });
      });

      if (typeErrors.length > 0 && !lenient) {
        throw new Error(
          `Type validation failed for ${ds}.csv with ${typeErrors.length}${refused ? '+' : ''} error(s):\n  ${typeErrors.slice(0, 10).join('\n  ')}`
        );
      }

      const dupSummary = this._detectDuplicateRows(ds, parsedRows.map(p => p.row));

      datasets[ds] = { header: headerColumns, rows: parsedRows.map(p => p.row) };
      validation[ds] = {
        status: 'OK',
        rows: parsedRows.length,
        required: isRequired,
        duplicateRows: dupSummary.duplicateCount,
      };
      if (typeErrors.length > 0) {
        validation[ds].typeErrors = typeErrors.length;
        validation[ds].warnings = [`${typeErrors.length} type validation error(s) — review during preparation`];
      }
    }

    // Unexpected datasets: files present in the ZIP that the export contract
    // does not recognize. Informational only — never blocks the validation.
    for (const file of fs.readdirSync(extractDir)) {
      if (!file.toLowerCase().endsWith('.csv')) continue;
      const key = file.slice(0, -4);
      if (BiSchemaRegistry.KNOWN_POS_DATASETS.includes(key)) continue;
      validation[key] = {
        status: 'UNEXPECTED',
        rows: 0,
        required: false,
        severity: 'WARN',
        warnings: ['Jeu de données inattendu — non reconnu par le schéma BI'],
      };
    }

    return { datasets, validation };
  }

  // ─── Validation report ─────────────────────────────────────────

  _printValidationReport(uploadId, metadata, validation) {
    console.log('');
    console.log('══════════════════════════════════════════════');
    console.log('  BI ETL VALIDATION REPORT (dev mode)');
    console.log('══════════════════════════════════════════════');
    console.log(`  Upload ID:    ${uploadId}`);
    console.log(`  Client ID:    ${metadata.clientId}`);
    console.log(`  Business:     ${metadata.businessType}`);
    console.log(`  Schema:       v${metadata.biSchemaVersion}`);
    console.log(`  Export Time:  ${metadata.exportTimestamp || 'N/A'}`);
    console.log('──────────────────────────────────────────────');
    console.log('  DATASET              ROWS    STATUS');
    for (const [key, info] of Object.entries(validation)) {
      const rows = String(info.rows ?? '-').padStart(6);
      const status = info.status === 'OK' ? '✓' : info.status === 'SKIPPED' ? '–' : '✗';
      console.log(`  ${key.padEnd(20)} ${rows}  ${status}`);
      if (info.duplicateRows > 0) {
        console.log(`    ⚠ ${info.duplicateRows} duplicate row(s)`);
      }
    }
    console.log('──────────────────────────────────────────────');
    console.log('');
  }

  _detectDuplicateRows(datasetKey, rows) {
    if (!rows || rows.length === 0) return { duplicateCount: 0, examples: [] };
    const seen = new Set();
    let dupCount = 0;
    for (const row of rows) {
      const fp = JSON.stringify(row);
      if (seen.has(fp)) dupCount++;
      seen.add(fp);
    }
    return { duplicateCount: dupCount, examples: [] };
  }

  // ─── Single preparation pipeline ──────────────────────────────

  _typedRows(datasets) {
    const out = {};
    for (const [key, ds] of Object.entries(datasets || {})) {
      out[key] = Array.isArray(ds) ? ds : (ds && ds.rows) || [];
    }
    return out;
  }

  _rowsToDatasets(prepared, rawDatasets) {
    const out = {};
    for (const [key, rows] of Object.entries(prepared)) {
      out[key] = { header: (rawDatasets[key] && rawDatasets[key].header) || [], rows };
    }
    return out;
  }

  _prepareDatasets(datasets) {
    return dataPreparationService.prepare({ datasets: this._typedRows(datasets) });
  }

  // Rows carrying an ERROR-severity issue must never reach the warehouse.
  // The wizard blocks them before load; the run() path skips them and warns.
  _errorSkipMap(changes) {
    const map = {};
    for (const c of changes || []) {
      if (c.severity !== 'ERROR') continue;
      if (c.rowIndex === null || c.rowIndex === undefined) continue;
      (map[c.dataset] = map[c.dataset] || new Set()).add(c.rowIndex);
    }
    return map;
  }

  // Union of the local days of every date value across all prepared datasets (real
  // dates only; UTC timestamps are converted to the shop's timezone first).
  _collectDateKeys(datasets, timeZone = businessTime.DEFAULT_TIMEZONE) {
    const dates = new Set();
    for (const [key, ds] of Object.entries(datasets || {})) {
      const rows = Array.isArray(ds) ? ds : (ds && ds.rows) || [];
      const rules = DATASET_RULES[key];
      if (!rules) continue;
      for (const row of rows) {
        for (const col of rules.date) {
          const parts = businessTime.localParts(row && row[col], { utc: businessTime.isUtcColumn(key, col), timeZone });
          if (parts) dates.add(parts.day);
        }
      }
    }
    return dates;
  }

  // ─── Load dimensions (inside transaction) ───────────────────────

  /** The owning client of an upload, from the database. Never the ZIP's metadata. */
  async _tenantOfUpload(uploadId, metadata) {
    const upload = await prisma.biUpload.findUnique({ where: { id: uploadId }, select: { clientId: true } });
    if (!upload || !upload.clientId) {
      throw new Error(`Upload ${uploadId} has no owning client; refusing to load it under a guessed tenant.`);
    }
    if (metadata) this._assertSameShop(metadata, upload.clientId);
    assertTenant(upload.clientId);
    return upload.clientId;
  }

  /** Refuses an export whose format this server does not read (bi-schema-registry.js). */
  _assertSchemaVersion(metadata) {
    const problem = BiSchemaRegistry.schemaVersionProblem(metadata && metadata.biSchemaVersion);
    if (problem) throw Object.assign(new Error(problem), { permanent: true });
  }

  /**
   * Refuses an export made by another shop's POS: loading it would replace this client's
   * dashboards with someone else's figures. The POS writes the portal's client id (from its
   * licence) into metadata.json. An export without one (a POS built before the licence
   * carried it writes "unknown-client") cannot be checked and is let through; the tenant is
   * still the upload's owner. This catches a wrong file, not a forged one: the id is not signed.
   */
  _assertSameShop(metadata, ownerClientId) {
    const id = metadata && metadata.clientId;
    if (!id || id === 'unknown-client' || id === ownerClientId) return;
    log(`  refused: metadata.client_id "${id}" is not the upload owner "${ownerClientId}"`);
    throw Object.assign(new Error(
      "Ce fichier a été exporté par le POS d'un autre établissement. Exportez les données depuis votre propre POS puis renvoyez le fichier."
    ), { permanent: true });
  }

  /**
   * Replace the tenant's warehouse snapshot in ONE transaction: delete its facts and
   * dimensions, insert the new ones. A failure anywhere rolls everything back, so the
   * previous snapshot stays intact. Re-running the same upload gives the same rows (no
   * duplicates). DimTime is shared (calendar only) and DimClient is kept (upserted).
   */
  async _loadWarehouse(tx, datasets, metadata, uploadId, job, skipMap = {}, overlays = null) {
    assertTenant(metadata.clientId);
    return warehousePrisma.$transaction(async (wtx) => {
      await this._deleteTenantSnapshot(wtx, metadata.clientId);
      const dims = await this._loadDimensions(tx, wtx, datasets, metadata, uploadId, job, skipMap, overlays);
      const factResult = await this._loadFacts(tx, wtx, datasets, metadata, uploadId, job, dims, skipMap, overlays);
      return { dims, factResult };
    }, { timeout: ETL_TX_TIMEOUT_MS, maxWait: 60000 });
  }

  async _deleteTenantSnapshot(wtx, tenantId) {
    debug(`[DB] Replacing previous snapshot for tenantId=${tenantId}`);
    // Facts first (they reference the dimensions), then the tenant's dimensions.
    await wtx.factSale.deleteMany({ where: { tenantId } });
    await wtx.factInventory.deleteMany({ where: { tenantId } });
    await wtx.factAppointment.deleteMany({ where: { tenantId } });
    await wtx.factKitchenOrder.deleteMany({ where: { tenantId } });
    await wtx.factSaleItem.deleteMany({ where: { tenantId } });
    await wtx.factKitchenOrderItem.deleteMany({ where: { tenantId } });
    await wtx.factShift.deleteMany({ where: { tenantId } });
    await wtx.factZReport.deleteMany({ where: { tenantId } });
    await wtx.factStockMovement.deleteMany({ where: { tenantId } });
    await wtx.factCashEvent.deleteMany({ where: { tenantId } });
    await wtx.factPurchase.deleteMany({ where: { tenantId } });
    await wtx.factPurchaseItem.deleteMany({ where: { tenantId } });
    await wtx.factSupplierPayment.deleteMany({ where: { tenantId } });
    await wtx.factSalePromotion.deleteMany({ where: { tenantId } });
    await wtx.factBatch.deleteMany({ where: { tenantId } });
    await wtx.factProduction.deleteMany({ where: { tenantId } });
    await wtx.dimCustomer.deleteMany({ where: { tenantId } });
    await wtx.dimProduct.deleteMany({ where: { tenantId } });
    await wtx.dimSupplier.deleteMany({ where: { tenantId } });
  }

  async _loadDimensions(tx, wtx, datasets, metadata, uploadId, job, skipMap = {}, overlays = null) {
    await this._log(tx, job.id, 'INFO', 'LOAD', 'Loading dimension tables');
    const tenantId = metadata.clientId;

    // DimTime — shared calendar, auto-seeded from every date column across all datasets.
    const timeZone = businessTime.businessTimezone(metadata);
    const dates = this._collectDateKeys(datasets, timeZone);
    const snapshotDay = this._inventorySnapshot(metadata, timeZone).dimTimeId;
    if (snapshotDay) dates.add(`${String(snapshotDay).slice(0, 4)}-${String(snapshotDay).slice(4, 6)}-${String(snapshotDay).slice(6, 8)}`);
    const timeRows = [...dates].map((d) => {
      const dt = new Date(`${d}T00:00:00Z`);
      const dayOfWeek = dt.getUTCDay();
      return {
        id: this._dateToInt(dt),
        date: dt,
        year: dt.getUTCFullYear(),
        quarter: Math.floor(dt.getUTCMonth() / 3) + 1,
        month: dt.getUTCMonth() + 1,
        day: dt.getUTCDate(),
        dayOfWeek,
        isWeekend: dayOfWeek === 0 || dayOfWeek === 6,
      };
    });
    if (timeRows.length) await wtx.dimTime.createMany({ data: timeRows, skipDuplicates: true });
    const timeCount = timeRows.length;

    // DimClient — name should be the business_name from metadata.json when present.
    debug('[DB] Upserting DimClient');
    const clientName = metadata.businessName || tenantId;
    const dimClient = await wtx.dimClient.upsert({
      where: { tenantId },
      update: { name: clientName, businessType: metadata.businessType, exportId: uploadId },
      create: { tenantId, exportId: uploadId, name: clientName, businessType: metadata.businessType },
      select: { id: true },
    });
    const dimClientId = dimClient.id;

    // Rows of one dimension dataset, overlays applied WITHOUT key columns, then the tenant
    // and export stamped last so nothing can override them.
    const dimRows = (dsKey, tableName, build) => {
      const out = [];
      const ds = datasets[dsKey];
      if (!ds) return out;
      const skip = skipMap[dsKey];
      const overlayTable = overlays && overlays.dimensions && overlays.dimensions[tableName];
      for (let i = 0; i < ds.rows.length; i++) {
        if (skip && skip.has(i)) continue;
        const data = build(ds.rows[i]);
        const overlay = overlayTable ? withoutKeyColumns(overlayTable[i]) : null;
        if (overlay) Object.assign(data, overlay);
        data.tenantId = tenantId;
        data.exportId = uploadId;
        out.push(data);
      }
      return out;
    };

    const customers = dimRows('customers', 'DimCustomer', (row) => ({
      id: `cust_${tenantId}_${row.customer_id}`,
      customerId: String(row.customer_id),
      name: row.name || 'Unknown Customer',
      // Contact details stay out of the warehouse (#11): the name is enough for the
      // shop's own "top customers"; email, phone and address are never loaded.
      email: null,
      phone: null,
      address: null,
      loyaltyPoints: row.loyalty_points ?? null,
      totalSpent: row.total_spent ?? null,
      visitCount: row.visit_count ?? null,
      lastVisitDate: row.last_visit_date ? this._toDate(row.last_visit_date) : null,
      tags: row.tags || null,
      isActive: row.is_active ?? null,
    }));
    for (const c of customers) c.id = `cust_${tenantId}_${c.customerId}`;
    const dimCustomerIds = new Map(customers.map((c) => [String(c.customerId), c.id]));
    const custCount = customers.length ? await this._insertChunked(wtx, 'dimCustomer', customers) : 0;

    const products = dimRows('products', 'DimProduct', (row) => ({
      id: `prod_${tenantId}_${row.product_id}`,
      productId: String(row.product_id),
      name: row.name,
      category: row.category,
      family: row.family,
      barcode: row.barcode,
      manageStock: row.manage_stock == null ? null : Number(row.manage_stock),
      price: row.price ?? null,
      costPrice: row.cost_price ?? null,
      supplier: row.supplier || null,
    }));
    for (const p of products) p.id = `prod_${tenantId}_${p.productId}`;
    const prodCount = products.length ? await this._insertChunked(wtx, 'dimProduct', products) : 0;

    const suppliers = dimRows('suppliers', 'DimSupplier', (row) => ({
      id: `supp_${tenantId}_${row.supplier_id}`,
      supplierId: String(row.supplier_id),
      name: row.name,
      contact: row.contact,
      phone: row.phone,
      email: row.email,
    }));
    for (const p of suppliers) p.id = `supp_${tenantId}_${p.supplierId}`;
    const suppCount = suppliers.length ? await this._insertChunked(wtx, 'dimSupplier', suppliers) : 0;

    log(`  dims: time=${timeCount} products=${prodCount} suppliers=${suppCount} customers=${custCount}`);

    return { dimClientId, dimCustomerIds };
  }

  // ─── Load facts (inside transaction) ────────────────────────────

  async _loadFacts(tx, wtx, datasets, metadata, uploadId, job, dims = {}, skipMap = {}, overlays = null) {
    const timeZone = businessTime.businessTimezone(metadata);
    await this._log(tx, job.id, 'INFO', 'LOAD', 'Loading fact tables');

    // The tenant's previous snapshot was deleted by _deleteTenantSnapshot in the same
    // transaction: these inserts replace it, they never append to it.

    const dimClientId = dims.dimClientId || null;
    const dimCustomerIds = dims.dimCustomerIds || new Map();
    const skippedRows = [];
    const orphanWarnings = [];
    const duplicateRows = {};
    const insert = async (model, rows) => {
      const n = await this._insertChunked(wtx, model, rows);
      if (n < rows.length) duplicateRows[model] = rows.length - n;
      return n;
    };

    const factRows = (dsKey, tableName) => {
      const rows = (datasets[dsKey] && datasets[dsKey].rows) || [];
      const skip = skipMap[dsKey];
      const overlayTable = overlays && overlays.facts && overlays.facts[tableName];
      const out = [];
      for (let i = 0; i < rows.length; i++) {
        if (skip && skip.has(i)) { skippedRows.push(`${dsKey}:row:${i}`); continue; }
        if (overlayTable && overlayTable[i]) Object.assign(rows[i], overlayTable[i]);
        out.push(rows[i]);
      }
      return out;
    };

    // Referential-integrity guard: a fact referencing a product that is not
    // present in the products dataset is an orphan and must not be loaded.
    const productKeys = new Set();
    if (datasets.products) {
      for (const row of datasets.products.rows) {
        if (row.product_id != null) productKeys.add(String(row.product_id));
      }
    }

    let salesCount = 0, invCount = 0, aptCount = 0, kitCount = 0, siCount = 0, koiCount = 0;
    // Sales that were not paid (pending, cancelled, refunded, voided) are not revenue:
    // they and their lines stay out of the sales facts (bi-business-time.js).
    let nonRevenueSales = new Set();
    let nonRevenueLines = 0;

    // FactSale
    if (datasets.sales) {
      debug('[DB] Inserting Sales');
      const saleRows = factRows('sales', 'FactSale');
      nonRevenueSales = businessTime.nonRevenueSaleIds(datasets.sales.rows);
      const rows = saleRows.filter((row) => businessTime.countsAsRevenue(row)).map(row => ({
        tenantId: metadata.clientId,
        exportId: uploadId,
        dimClientId,
        saleId: String(row.sale_id),
        customerId: row.customer_id == null ? null : String(row.customer_id),
        dimCustomerId: row.customer_id == null ? null : (dimCustomerIds.get(String(row.customer_id)) || null),
        total: row.total ?? 0,
        tax: row.tax ?? null,
        discount: row.discount ?? null,
        paymentMethod: row.payment_method,
        userId: (row.user_id == null ? null : String(row.user_id)),
        cashierName: row.cashier_full_name || row.cashier_name || null,
        shiftId: (row.shift_id == null ? null : String(row.shift_id)),
        tableId: (row.table_id == null ? null : String(row.table_id)),
        tableNumber: this._tableNumber(datasets, row.table_id),
        orderType: row.order_type || null,
        dimTimeId: this._dayIdAt(row.created_at, timeZone),
        transactionHour: this._hourAt(row.created_at, timeZone),
      }));
      for (const r of rows) {
        if (r.customerId && r.dimCustomerId == null) {
          orphanWarnings.push({ table: 'FactSale', key: r.saleId, reason: `customer_id ${r.customerId} not found in customers dataset` });
        }
      }
      salesCount = await insert('factSale', rows);
    }

    // FactInventory: the stock on the export's day (#10).
    const snapshot = this._inventorySnapshot(metadata, timeZone);
    if (datasets.inventory) {
      debug('[DB] Inserting Inventory');
      const rows = factRows('inventory', 'FactInventory').map((row, i) => ({
        tenantId: metadata.clientId,
        exportId: uploadId,
        rowIndex: i,
        dimProductId: `prod_${metadata.clientId}_${row.product_id}`,
        productName: row.product_name || '',
        stock: row.stock ?? 0,
        price: row.price ?? null,
        timesSold: row.times_sold ?? 0,
        minStock: row.min_stock ?? null,
        costPrice: row.cost_price ?? null,
        ...snapshot,
      }));
      invCount = await insert('factInventory', rows);
    }

    // FactAppointment
    if (datasets.appointments) {
      debug('[DB] Inserting Appointments');
      const rows = factRows('appointments', 'FactAppointment').map((row, i) => ({
        tenantId: metadata.clientId,
        exportId: uploadId,
        rowIndex: i,
        dimTimeId: this._dayIdAt(row.appointment_date, timeZone, false),
        customerName: row.customer_name || '',
        customerPhone: null, // contact details stay out of the warehouse
        serviceId: row.service_id == null ? null : String(row.service_id),
        serviceName: row.service_name || null,
        servicePrice: row.service_price ?? null,
        duration: row.duration ?? null,
        status: row.status || 'scheduled',
      }));
      aptCount = await insert('factAppointment', rows);
    }

    // FactKitchenOrder
    if (datasets.kitchen_orders) {
      debug('[DB] Inserting KitchenOrders');
      const rows = factRows('kitchen_orders', 'FactKitchenOrder').map((row, i) => ({
        tenantId: metadata.clientId,
        exportId: uploadId,
        rowIndex: i,
        dimTimeId: this._dayIdAt(row.created_at, timeZone),
        orderId: row.order_id == null ? null : String(row.order_id),
        tableNumber: row.table_number ?? null,
        items: row.items,
        priority: row.priority || 'normal',
        status: row.status || 'pending',
        transactionHour: this._hourAt(row.created_at, timeZone),
        startedAt: row.started_at ? this._toDate(row.started_at) : null,
        readyAt: row.ready_at ? this._toDate(row.ready_at) : null,
        completedAt: row.completed_at ? this._toDate(row.completed_at) : null,
      }));
      kitCount = await insert('factKitchenOrder', rows);
    }

    // FactSaleItem (item grain — enables true product performance analytics)
    if (datasets.sale_items) {
      debug('[DB] Inserting SaleItems');
      const kept = [];
      const rows = factRows('sale_items', 'FactSaleItem');
      for (const row of rows) {
        if (row.sale_id != null && nonRevenueSales.has(String(row.sale_id))) { nonRevenueLines++; continue; }
        if (row.product_id != null && !productKeys.has(String(row.product_id))) {
          orphanWarnings.push({ table: 'FactSaleItem', key: row.sale_item_id, reason: `product_id ${row.product_id} not found in products dataset` });
          continue;
        }
        kept.push(row);
      }
      const factData = kept.map(row => ({
        tenantId: metadata.clientId,
        exportId: uploadId,
        dimClientId,
        dimProductId: row.product_id == null ? null : `prod_${metadata.clientId}_${row.product_id}`,
        dimTimeId: this._dayIdAt(row.sale_date, timeZone),
        saleItemId: row.sale_item_id == null ? null : String(row.sale_item_id),
        saleId: row.sale_id == null ? null : String(row.sale_id),
        productId: row.product_id == null ? null : String(row.product_id),
        quantity: row.quantity ?? 0,
        unitPrice: row.unit_price ?? null,
        lineTotal: row.line_total ?? null,
        vatRate: row.vat_rate ?? null,
        vatAmount: row.vat_amount ?? null,
        paymentMethod: row.payment_method || null,
        productName: row.product_name || null,
        category: row.category || null,
        family: row.family || null,
        itemName: row.item_name || row.product_name || null,
        size: row.size || null,
        color: row.color || null,
        transactionHour: this._hourAt(row.sale_date, timeZone),
      }));
      siCount = await insert('factSaleItem', factData);
    }

    // FactKitchenOrderItem (item grain for kitchen performance)
    if (datasets.kitchen_order_items) {
      debug('[DB] Inserting KitchenOrderItems');
      const kept = [];
      const rows = factRows('kitchen_order_items', 'FactKitchenOrderItem');
      for (const row of rows) {
        if (row.product_id != null && !productKeys.has(String(row.product_id))) {
          orphanWarnings.push({ table: 'FactKitchenOrderItem', key: row.kitchen_order_item_id, reason: `product_id ${row.product_id} not found in products dataset` });
          continue;
        }
        kept.push(row);
      }
      const factData = kept.map(row => ({
        tenantId: metadata.clientId,
        exportId: uploadId,
        dimClientId,
        dimTimeId: this._dayIdAt(row.created_at, timeZone),
        kitchenOrderItemId: row.kitchen_order_item_id == null ? null : String(row.kitchen_order_item_id),
        orderId: row.order_id == null ? null : String(row.order_id),
        saleId: row.sale_id == null ? null : String(row.sale_id),
        productId: row.product_id == null ? null : String(row.product_id),
        productName: row.product_name || null,
        quantity: row.quantity ?? 0,
        unitPrice: row.unit_price ?? null,
        lineTotal: row.line_total ?? null,
        department: row.department || null,
        preparationTime: row.preparation_time ?? null,
        transactionHour: this._hourAt(row.created_at, timeZone),
      }));
      koiCount = await insert('factKitchenOrderItem', factData);
    }

    // Cash desk and stock (#9): one builder shared with the wizard preview.
    const cashAndStock = this._cashAndStockFacts((dsKey, table) => factRows(dsKey, table), metadata, uploadId, timeZone, productKeys);
    const csCounts = {};
    for (const [table, rows] of Object.entries(cashAndStock)) {
      const model = table.charAt(0).toLowerCase() + table.slice(1);
      csCounts[table] = rows.length ? await insert(model, rows) : 0;
    }
    const csTotal = Object.values(csCounts).reduce((a, n) => a + n, 0);

    log(`  facts: sales=${salesCount} inventory=${invCount} appointments=${aptCount} kitchen=${kitCount} saleItems=${siCount} kitchenOrderItems=${koiCount} shifts=${csCounts.FactShift} zReports=${csCounts.FactZReport} stockMovements=${csCounts.FactStockMovement} cashEvents=${csCounts.FactCashEvent} purchases=${csCounts.FactPurchase} supplierPayments=${csCounts.FactSupplierPayment} promotions=${csCounts.FactSalePromotion} batches=${csCounts.FactBatch} productions=${csCounts.FactProduction}`);
    if (nonRevenueSales.size) {
      const msg = `${nonRevenueSales.size} unpaid, cancelled or refunded sale(s) and ${nonRevenueLines} of their line(s) left out of revenue`;
      log(`  ${msg}`);
      await this._log(tx, job.id, 'INFO', 'LOAD', msg);
    }
    return {
      nonRevenueSales: nonRevenueSales.size,
      nonRevenueLines,
      recordsLoaded: salesCount + invCount + aptCount + kitCount + siCount + koiCount + csTotal,
      skippedRows,
      orphanWarnings,
      duplicateRows,
    };
  }

  // ─── Helpers ──────────────────────────────────────────────────

  async _insertChunked(wtx, model, rows, chunkSize = 1000) {
    let inserted = 0;
    for (let i = 0; i < rows.length; i += chunkSize) {
      const chunk = rows.slice(i, i + chunkSize);
      const res = await wtx[model].createMany({ data: chunk, skipDuplicates: true });
      inserted += res.count;
    }
    return inserted;
  }

  async _log(tx, jobId, level, step, message) {
    try {
      await tx.biProcessingLog.create({
        data: { jobId, level, step, message },
      });
    } catch (e) {
      console.error('[ETL] Failed to write log:', e.message);
    }
  }

  // dim_time id (yyyymmdd) of a Date, or null for an invalid one: never a fake day 0.
  _dateToInt(dt) {
    if (!dt || isNaN(dt.getTime())) return null;
    const y = dt.getUTCFullYear();
    const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const d = String(dt.getUTCDate()).padStart(2, '0');
    return parseInt(`${y}${m}${d}`);
  }

  // The shop's local day (dim_time id) of a POS date value, or null when it is not a
  // real date. `utc` false for a time a person typed in local time (bi-business-time.js).
  _dayIdAt(value, timeZone, utc = true) {
    const parts = businessTime.localParts(value, { utc, timeZone });
    return parts ? businessTime.dayId(parts.day) : null;
  }

  // The shop's local hour (0-23) of a POS timestamp, or null. The warehouse stores
  // dim_time at day grain, so the business hour is an integer column.
  _hourAt(value, timeZone, utc = true) {
    const parts = businessTime.localParts(value, { utc, timeZone });
    return parts ? parts.hour : null;
  }

  /**
   * The day the stock in inventory.csv was counted: the export's local day (#10).
   * { snapshotDate, dimTimeId }, both null when the export carries no timestamp.
   */
  _inventorySnapshot(metadata, timeZone) {
    const at = businessTime.utcInstant(metadata && metadata.exportTimestamp);
    if (!at) return { snapshotDate: null, dimTimeId: null };
    const parts = businessTime.localParts(at.toISOString().slice(0, 19).replace('T', ' '), { utc: true, timeZone });
    return parts ? { snapshotDate: new Date(`${parts.day}T00:00:00Z`), dimTimeId: businessTime.dayId(parts.day) } : { snapshotDate: null, dimTimeId: null };
  }

  /**
   * The cash-desk, stock and supplier facts (#9), for the load and the wizard preview alike.
   * `rowsOf(datasetKey, factTable)` gives the rows to load (skips and overlays applied).
   * A movement of a product missing from products.csv is kept, without its product link.
   */
  _cashAndStockFacts(rowsOf, metadata, uploadId, timeZone, productKeys) {
    const tenantId = metadata.clientId;
    const id = (v) => (v == null ? null : String(v));
    const num = (v) => (v == null || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
    const int = (v) => (num(v) == null ? null : Math.round(num(v)));
    const minutesBetween = (a, b) => (a && b ? Math.round((b.getTime() - a.getTime()) / 60000) : null);
    const out = { FactShift: [], FactZReport: [], FactStockMovement: [], FactCashEvent: [], FactPurchase: [], FactPurchaseItem: [], FactSupplierPayment: [], FactSalePromotion: [], FactBatch: [], FactProduction: [] };

    for (const row of rowsOf('shifts', 'FactShift')) {
      const openedAt = this._toDate(row.opened_at);
      const closedAt = this._toDate(row.closed_at);
      out.FactShift.push({
        tenantId, exportId: uploadId, shiftId: id(row.shift_id),
        dimTimeId: this._dayIdAt(row.opened_at, timeZone),
        userId: id(row.user_id), userName: row.user_name || null, status: row.status || null,
        openedAt, closedAt, openHour: this._hourAt(row.opened_at, timeZone),
        durationMinutes: minutesBetween(openedAt, closedAt),
        openingFloat: num(row.opening_float), cashSales: num(row.cash_sales), cardSales: num(row.card_sales),
        otherSales: num(row.other_sales), closingExpected: num(row.closing_expected),
        closingActual: num(row.closing_actual), difference: num(row.difference),
      });
    }
    for (const row of rowsOf('z_reports', 'FactZReport')) {
      out.FactZReport.push({
        tenantId, exportId: uploadId, zReportId: id(row.z_report_id), shiftId: id(row.shift_id),
        dimTimeId: this._dayIdAt(row.period_end, timeZone),
        reportNumber: row.report_number || null, userId: id(row.user_id), userName: row.user_name || null,
        periodStart: this._toDate(row.period_start), periodEnd: this._toDate(row.period_end),
        salesCount: int(row.total_sales), revenue: num(row.total_revenue), tax: num(row.total_tax),
        discounts: num(row.total_discounts), cashSales: num(row.cash_sales), cardSales: num(row.card_sales),
        otherSales: num(row.other_sales), refundCount: int(row.refund_count), refundTotal: num(row.refund_total),
        openingFloat: num(row.opening_float), closingExpected: num(row.closing_expected),
        closingActual: num(row.closing_actual), difference: num(row.difference),
        transactionCount: int(row.transaction_count), itemsSold: num(row.items_sold),
      });
    }
    for (const row of rowsOf('stock_movements', 'FactStockMovement')) {
      const before = num(row.stock_before);
      const after = num(row.stock_after);
      const known = row.product_id != null && productKeys.has(String(row.product_id));
      out.FactStockMovement.push({
        tenantId, exportId: uploadId, movementId: id(row.movement_id),
        dimTimeId: this._dayIdAt(row.created_at, timeZone),
        dimProductId: known ? `prod_${tenantId}_${row.product_id}` : null,
        productId: id(row.product_id), productName: row.product_name || null,
        movementType: row.movement_type || null, quantity: num(row.quantity),
        stockBefore: before, stockAfter: after,
        stockChange: before != null && after != null ? Math.round((after - before) * 1000) / 1000 : null,
        reason: row.reason || null, userName: row.user_name || null,
        occurredAt: this._toDate(row.created_at), occurredHour: this._hourAt(row.created_at, timeZone),
      });
    }
    for (const row of rowsOf('cash_drawer_events', 'FactCashEvent')) {
      out.FactCashEvent.push({
        tenantId, exportId: uploadId, eventId: id(row.event_id),
        dimTimeId: this._dayIdAt(row.timestamp, timeZone),
        action: row.action || null, reason: row.reason || null,
        userId: id(row.user_id), userName: row.user_name || null,
        amountExpected: num(row.amount_expected), amountActual: num(row.amount_actual), difference: num(row.difference),
        occurredAt: this._toDate(row.timestamp), occurredHour: this._hourAt(row.timestamp, timeZone),
      });
    }
    // A cancelled delivery, and its lines, never happened; its payments stay (a credit).
    const deliveries = new Map();
    for (const row of rowsOf('purchases', 'FactPurchase')) {
      if (String(row.status || '').toLowerCase() === 'cancelled') continue;
      const delivery = {
        tenantId, exportId: uploadId, purchaseId: id(row.purchase_id),
        dimTimeId: this._dayIdAt(row.purchase_date, timeZone, false),
        supplierId: id(row.supplier_id), supplierName: row.supplier_name || null,
        reference: row.reference || null, total: num(row.total) ?? 0,
      };
      deliveries.set(delivery.purchaseId, delivery);
      out.FactPurchase.push(delivery);
    }
    for (const row of rowsOf('purchase_items', 'FactPurchaseItem')) {
      const delivery = deliveries.get(id(row.purchase_id));
      if (!delivery) continue;
      const known = row.product_id != null && productKeys.has(String(row.product_id));
      out.FactPurchaseItem.push({
        tenantId, exportId: uploadId, purchaseItemId: id(row.purchase_item_id), purchaseId: delivery.purchaseId,
        dimTimeId: delivery.dimTimeId, dimProductId: known ? `prod_${tenantId}_${row.product_id}` : null,
        productId: id(row.product_id), productName: row.product_name || null,
        supplierId: delivery.supplierId, supplierName: delivery.supplierName,
        quantity: num(row.quantity) ?? 0, unitCost: num(row.unit_cost), previousCost: num(row.previous_cost),
        lineTotal: num(row.line_total),
      });
    }
    for (const row of rowsOf('supplier_payments', 'FactSupplierPayment')) {
      out.FactSupplierPayment.push({
        tenantId, exportId: uploadId, paymentId: id(row.payment_id),
        dimTimeId: this._dayIdAt(row.created_at, timeZone),
        supplierId: id(row.supplier_id), supplierName: row.supplier_name || null,
        amount: num(row.amount) ?? 0, method: row.method || null,
      });
    }
    for (const row of rowsOf('sale_promotions', 'FactSalePromotion')) {
      out.FactSalePromotion.push({
        tenantId, exportId: uploadId, salePromotionId: id(row.sale_promotion_id), saleId: id(row.sale_id),
        dimTimeId: this._dayIdAt(row.sale_date, timeZone),
        promotionId: id(row.promotion_id), promotionName: row.promotion_name || null, amount: num(row.amount) ?? 0,
      });
    }
    const productKey = (row) => (row.product_id != null && productKeys.has(String(row.product_id)) ? `prod_${tenantId}_${row.product_id}` : null);
    for (const row of rowsOf('product_batches', 'FactBatch')) {
      out.FactBatch.push({
        tenantId, exportId: uploadId, batchId: id(row.batch_id), dimProductId: productKey(row),
        productId: id(row.product_id), productName: row.product_name || null, batchNumber: row.batch_number || null,
        // A calendar day of the shop, the same whatever the timezone.
        expiresOn: row.expires_on ? new Date(`${String(row.expires_on instanceof Date ? row.expires_on.toISOString() : row.expires_on).slice(0, 10)}T00:00:00.000Z`) : null,
        quantity: num(row.quantity) ?? 0, unitCost: num(row.unit_cost),
      });
    }
    for (const row of rowsOf('productions', 'FactProduction')) {
      out.FactProduction.push({
        tenantId, exportId: uploadId, productionId: id(row.production_id), dimProductId: productKey(row),
        dimTimeId: this._dayIdAt(row.created_at, timeZone),
        productId: id(row.product_id), productName: row.product_name || null,
        quantity: num(row.quantity) ?? 0, cost: num(row.cost), userName: row.user_name || null,
      });
    }
    return out;
  }

  // A POS timestamp (UTC) as an instant; never read in the server's own timezone.
  _toDate(value) {
    return businessTime.utcInstant(value);
  }

  // ─── Correction replay (wizard T10) ─────────────────────────────

  _factTableToDataset(table) {
    return {
      FactSale: 'sales',
      FactInventory: 'inventory',
      FactAppointment: 'appointments',
      FactKitchenOrder: 'kitchen_orders',
      FactSaleItem: 'sale_items',
      FactKitchenOrderItem: 'kitchen_order_items',
      FactShift: 'shifts',
      FactZReport: 'z_reports',
      FactStockMovement: 'stock_movements',
      FactCashEvent: 'cash_drawer_events',
      FactPurchase: 'purchases',
      FactPurchaseItem: 'purchase_items',
      FactSupplierPayment: 'supplier_payments',
      FactSalePromotion: 'sale_promotions',
      FactBatch: 'product_batches',
      FactProduction: 'productions',
    }[table] || null;
  }

  _dimTableToDataset(table) {
    return { DimCustomer: 'customers', DimProduct: 'products', DimSupplier: 'suppliers' }[table] || null;
  }

  _columnType(datasetKey, column) {
    const rules = DATASET_RULES[datasetKey];
    if (!rules) return null;
    if (rules.integer.includes(column)) return 'integer';
    if (rules.numeric.includes(column)) return 'numeric';
    if (rules.date.includes(column)) return 'date';
    return 'text';
  }

  // Parse a reviewer-entered correction into a typed value through the same
  // strict parsers used everywhere else in the pipeline.
  _typedCorrection(datasetKey, column, rawValue) {
    const type = this._columnType(datasetKey, column);
    if (type === 'integer') return parseInteger(rawValue);
    if (type === 'numeric') return parseNumber(rawValue);
    if (type === 'date') return parseDate(rawValue);
    return { value: rawValue, invalid: false, changed: false };
  }

  // Re-validate and re-type every persisted cleaned-cell correction before
  // load so a bad reviewer edit can never reach the warehouse. Invalid
  // corrections are reported as unresolved issues and their rows skipped.
  // Sources: the persistent overlay map (all cleaned corrections, regardless
  // of whether they fixed a pre-existing ERROR) plus legacy MANUALLY_CORRECTED
  // change records from older preview files.
  _applyCleanedCorrections(datasets, previewJson, report, skipMap) {
    const merged = {};
    const add = (dataset, rowIndex, column, value) => {
      (merged[dataset] = merged[dataset] || {});
      (merged[dataset][rowIndex] = merged[dataset][rowIndex] || {})[column] = value;
    };

    const cleanedOverlays = (previewJson && previewJson.corrections && previewJson.corrections.cleaned) || {};
    for (const [table, rowOverlays] of Object.entries(cleanedOverlays)) {
      for (const [ri, changes] of Object.entries(rowOverlays)) {
        for (const [col, v] of Object.entries(changes)) add(table, Number(ri), col, v);
      }
    }
    for (const c of (previewJson && previewJson.changes) || []) {
      if (c.action !== 'MANUALLY_CORRECTED') continue;
      if (c.rowIndex === null || c.rowIndex === undefined) continue;
      add(c.dataset, c.rowIndex, c.column, c.preparedValue);
    }

    for (const [dataset, rowMap] of Object.entries(merged)) {
      const rows = datasets[dataset] && datasets[dataset].rows;
      if (!rows) continue;
      for (const [ri, changes] of Object.entries(rowMap)) {
        const rowIndex = Number(ri);
        if (!rows[rowIndex]) continue;
        for (const [column, rawValue] of Object.entries(changes)) {
          const parsed = this._typedCorrection(dataset, column, rawValue);
          if (parsed.invalid) {
            report.unresolvedIssues.push({
              dataset, rowIndex, column, value: rawValue,
              reason: `Corrected value for "${column}" is still invalid`,
            });
            (skipMap[dataset] = skipMap[dataset] || new Set()).add(rowIndex);
          } else {
            rows[rowIndex][column] = parsed.value;
            report.appliedCorrections += 1;
          }
        }
      }
    }
  }

  // Dimension/fact-section overlays (persisted at correct-time) are replayed
  // onto the freshly rebuilt rows so re-derivation can never clobber a fix.
  _replayOverlays(previewJson, report, skipMap) {
    const corrections = (previewJson && previewJson.corrections) || {};
    const typed = { dimensions: {}, facts: {} };
    for (const section of ['dimensions', 'facts']) {
      const tables = corrections[section] || {};
      for (const [table, rowOverlays] of Object.entries(tables)) {
        typed[section][table] = {};
        const datasetKey = this._factTableToDataset(table) || this._dimTableToDataset(table);
        for (const [rowIndexStr, changes] of Object.entries(rowOverlays)) {
          const rowIndex = Number(rowIndexStr);
          const typedChanges = {};
          for (const [column, rawValue] of Object.entries(changes)) {
            if (!datasetKey) { typedChanges[column] = rawValue; continue; }
            const parsed = this._typedCorrection(datasetKey, column, rawValue);
            if (parsed.invalid) {
              report.unresolvedIssues.push({
                section, table, rowIndex, column, value: rawValue,
                reason: `Corrected value for "${column}" is still invalid`,
              });
              (skipMap[datasetKey] = skipMap[datasetKey] || new Set()).add(rowIndex);
              continue;
            }
            typedChanges[column] = parsed.value;
            report.appliedCorrections += 1;
          }
          typed[section][table][rowIndex] = typedChanges;
        }
      }
    }
    return typed;
  }

  // ═══════════════════════════════════════════════════════════════
  // PUBLIC WIZARD METHODS
  // ═══════════════════════════════════════════════════════════════

  // Build the in-memory warehouse preview from typed prepared rows. Mirrors
  // the DB loaders (same coercion, same orphan/error skipping) so what the
  // wizard previews is exactly what gets loaded.
  /**
   * The table number the staff see for a sale's table: the tables export maps the POS row id
   * (sales.table_id) to table_number. Null when the sale has no table or the export no tables.
   */
  _tableNumber(datasets, tableId) {
    if (tableId == null) return null;
    if (!this._tableNumberCache || this._tableNumberCache.datasets !== datasets) {
      const map = new Map();
      for (const t of (datasets.tables && datasets.tables.rows) || []) {
        if (t.table_id != null && t.table_number != null && t.table_number !== '') map.set(String(t.table_id), String(t.table_number));
      }
      this._tableNumberCache = { datasets, map };
    }
    return this._tableNumberCache.map.get(String(tableId)) || null;
  }

  _buildWarehouse(datasets, metadata, uploadId, changes = []) {
    const skipMap = this._errorSkipMap(changes);
    const dimensions = {};
    const facts = {};
    const skippedRows = [];
    const orphanWarnings = [];

    // DimTime — auto-seeded from every date column across all datasets.
    dimensions.DimTime = [];
    const timeZone = businessTime.businessTimezone(metadata);
    const dateKeys = this._collectDateKeys(datasets, timeZone);
    const snapshotDay = this._inventorySnapshot(metadata, timeZone).dimTimeId;
    if (snapshotDay) dateKeys.add(`${String(snapshotDay).slice(0, 4)}-${String(snapshotDay).slice(4, 6)}-${String(snapshotDay).slice(6, 8)}`);
    for (const d of dateKeys) {
      const dt = new Date(`${d}T00:00:00Z`);
      const dow = dt.getUTCDay();
      dimensions.DimTime.push({
        id: this._dateToInt(dt), date: d,
        year: dt.getUTCFullYear(),
        quarter: Math.floor(dt.getUTCMonth() / 3) + 1,
        month: dt.getUTCMonth() + 1,
        day: dt.getUTCDate(),
        dayOfWeek: dow,
        isWeekend: dow === 0 || dow === 6,
      });
    }

    dimensions.DimClient = [{
      tenantId: metadata.clientId,
      exportId: uploadId,
      name: metadata.businessName || metadata.clientId,
      businessType: metadata.businessType,
    }];

    dimensions.DimCustomer = [];
    if (datasets.customers) {
      for (let i = 0; i < datasets.customers.rows.length; i++) {
        if (skipMap.customers && skipMap.customers.has(i)) { skippedRows.push(`customers:row:${i}`); continue; }
        const row = datasets.customers.rows[i];
        dimensions.DimCustomer.push({
          id: `cust_${metadata.clientId}_${row.customer_id}`,
          tenantId: metadata.clientId,
          exportId: uploadId,
          customerId: String(row.customer_id),
          name: row.name || 'Unknown Customer',
          email: null,
          phone: null,
          address: null,
          loyaltyPoints: row.loyalty_points ?? null,
          totalSpent: row.total_spent ?? null,
          visitCount: row.visit_count ?? null,
          lastVisitDate: row.last_visit_date ? this._toDate(row.last_visit_date) : null,
          tags: row.tags || null,
          isActive: row.is_active ?? null,
        });
      }
    }

    dimensions.DimProduct = [];
    if (datasets.products) {
      for (let i = 0; i < datasets.products.rows.length; i++) {
        if (skipMap.products && skipMap.products.has(i)) { skippedRows.push(`products:row:${i}`); continue; }
        const row = datasets.products.rows[i];
        dimensions.DimProduct.push({
          id: `prod_${metadata.clientId}_${row.product_id}`,
          tenantId: metadata.clientId,
          exportId: uploadId,
          productId: String(row.product_id),
          name: row.name,
          category: row.category,
          family: row.family,
          barcode: row.barcode,
          manageStock: row.manage_stock == null ? null : Number(row.manage_stock),
          price: row.price ?? null,
          costPrice: row.cost_price ?? null,
          supplier: row.supplier || null,
        });
      }
    }

    dimensions.DimSupplier = [];
    if (datasets.suppliers) {
      for (let i = 0; i < datasets.suppliers.rows.length; i++) {
        if (skipMap.suppliers && skipMap.suppliers.has(i)) { skippedRows.push(`suppliers:row:${i}`); continue; }
        const row = datasets.suppliers.rows[i];
        dimensions.DimSupplier.push({
          id: `supp_${metadata.clientId}_${row.supplier_id}`,
          tenantId: metadata.clientId,
          exportId: uploadId,
          supplierId: String(row.supplier_id),
          name: row.name,
          contact: row.contact,
          phone: row.phone,
          email: row.email,
        });
      }
    }

    const productKeys = new Set();
    if (datasets.products) {
      for (const row of datasets.products.rows) {
        if (row.product_id != null) productKeys.add(String(row.product_id));
      }
    }

    const nonRevenueSales = businessTime.nonRevenueSaleIds(datasets.sales && datasets.sales.rows);
    const mapRows = (dsKey, tableName, mapper, skipOrphans = false, keep = null) => {
      const rows = (datasets[dsKey] && datasets[dsKey].rows) || [];
      const skip = skipMap[dsKey];
      const out = [];
      for (let i = 0; i < rows.length; i++) {
        if (skip && skip.has(i)) { skippedRows.push(`${dsKey}:row:${i}`); continue; }
        const row = rows[i];
        if (keep && !keep(row)) continue;
        if (skipOrphans && row.product_id != null && !productKeys.has(String(row.product_id))) {
          orphanWarnings.push({ table: tableName, key: row[tableName === 'FactSaleItem' ? 'sale_item_id' : 'kitchen_order_item_id'], reason: `product_id ${row.product_id} not found in products dataset` });
          continue;
        }
        out.push(mapper(row, i));
      }
      return out;
    };

    facts.FactSale = mapRows('sales', 'FactSale', (row) => ({
      tenantId: metadata.clientId,
      exportId: uploadId,
      saleId: String(row.sale_id),
      customerId: row.customer_id == null ? null : String(row.customer_id),
      dimCustomerId: row.customer_id == null ? null : `cust_${metadata.clientId}_${row.customer_id}`,
      total: row.total ?? 0,
      tax: row.tax ?? null,
      discount: row.discount ?? null,
      paymentMethod: row.payment_method,
      userId: (row.user_id == null ? null : String(row.user_id)),
      cashierName: row.cashier_full_name || row.cashier_name || null,
      shiftId: (row.shift_id == null ? null : String(row.shift_id)),
      tableId: (row.table_id == null ? null : String(row.table_id)),
      tableNumber: this._tableNumber(datasets, row.table_id),
      orderType: row.order_type || null,
      dimTimeId: this._dayIdAt(row.created_at, timeZone),
      transactionHour: this._hourAt(row.created_at, timeZone),
    }), false, (row) => businessTime.countsAsRevenue(row));

    const snapshot = this._inventorySnapshot(metadata, timeZone);
    facts.FactInventory = mapRows('inventory', 'FactInventory', (row, i) => ({
      tenantId: metadata.clientId,
      exportId: uploadId,
      rowIndex: i,
      dimProductId: `prod_${metadata.clientId}_${row.product_id}`,
      productName: row.product_name || '',
      stock: row.stock ?? 0,
      price: row.price ?? null,
      timesSold: row.times_sold ?? 0,
      minStock: row.min_stock ?? null,
      costPrice: row.cost_price ?? null,
      ...snapshot,
    }));

    facts.FactAppointment = mapRows('appointments', 'FactAppointment', (row, i) => ({
      tenantId: metadata.clientId,
      exportId: uploadId,
      rowIndex: i,
      dimTimeId: this._dayIdAt(row.appointment_date, timeZone, false),
      customerName: row.customer_name || '',
      customerPhone: null, // contact details stay out of the warehouse
      serviceId: row.service_id == null ? null : String(row.service_id),
      serviceName: row.service_name || null,
      servicePrice: row.service_price ?? null,
      duration: row.duration ?? null,
      status: row.status || 'scheduled',
    }));

    facts.FactKitchenOrder = mapRows('kitchen_orders', 'FactKitchenOrder', (row, i) => ({
      tenantId: metadata.clientId,
      exportId: uploadId,
      rowIndex: i,
      dimTimeId: this._dayIdAt(row.created_at, timeZone),
      orderId: row.order_id == null ? null : String(row.order_id),
      tableNumber: row.table_number ?? null,
      items: row.items,
      priority: row.priority || 'normal',
      status: row.status || 'pending',
      transactionHour: this._hourAt(row.created_at, timeZone),
      startedAt: row.started_at ? this._toDate(row.started_at) : null,
      readyAt: row.ready_at ? this._toDate(row.ready_at) : null,
      completedAt: row.completed_at ? this._toDate(row.completed_at) : null,
    }));

    facts.FactSaleItem = mapRows('sale_items', 'FactSaleItem', (row) => ({
      tenantId: metadata.clientId,
      exportId: uploadId,
      dimClientId: null,
      dimProductId: row.product_id == null ? null : `prod_${metadata.clientId}_${row.product_id}`,
      dimTimeId: this._dayIdAt(row.sale_date, timeZone),
      saleItemId: row.sale_item_id == null ? null : String(row.sale_item_id),
      saleId: row.sale_id == null ? null : String(row.sale_id),
      productId: row.product_id == null ? null : String(row.product_id),
      quantity: row.quantity ?? 0,
      unitPrice: row.unit_price ?? null,
      lineTotal: row.line_total ?? null,
      vatRate: row.vat_rate ?? null,
      vatAmount: row.vat_amount ?? null,
      paymentMethod: row.payment_method || null,
      productName: row.product_name || null,
      category: row.category || null,
      family: row.family || null,
      itemName: row.item_name || row.product_name || null,
      size: row.size || null,
      color: row.color || null,
      transactionHour: this._hourAt(row.sale_date, timeZone),
    }), true, (row) => row.sale_id == null || !nonRevenueSales.has(String(row.sale_id)));

    facts.FactKitchenOrderItem = mapRows('kitchen_order_items', 'FactKitchenOrderItem', (row) => ({
      tenantId: metadata.clientId,
      exportId: uploadId,
      dimClientId: null,
      dimTimeId: this._dayIdAt(row.created_at, timeZone),
      kitchenOrderItemId: row.kitchen_order_item_id == null ? null : String(row.kitchen_order_item_id),
      orderId: row.order_id == null ? null : String(row.order_id),
      saleId: row.sale_id == null ? null : String(row.sale_id),
      productId: row.product_id == null ? null : String(row.product_id),
      productName: row.product_name || null,
      quantity: row.quantity ?? 0,
      unitPrice: row.unit_price ?? null,
      lineTotal: row.line_total ?? null,
      department: row.department || null,
      preparationTime: row.preparation_time ?? null,
      transactionHour: this._hourAt(row.created_at, timeZone),
    }), true);

    const previewRows = (dsKey) => {
      const rows = (datasets[dsKey] && datasets[dsKey].rows) || [];
      const skip = skipMap[dsKey];
      return rows.filter((row, i) => {
        if (skip && skip.has(i)) { skippedRows.push(`${dsKey}:row:${i}`); return false; }
        return true;
      });
    };
    Object.assign(facts, this._cashAndStockFacts(previewRows, metadata, uploadId, timeZone, productKeys));

    return { dimensions, facts, skippedRows, orphanWarnings };
  }

  async prepareWarehouse(rawDatasets, metadata, uploadId) {
    log(`[WIZARD] prepareWarehouse uploadId=${uploadId}`);

    // ── Run data preparation engine (same pipeline as run()) ────
    const preparation = this._prepareDatasets(rawDatasets);

    const cleanedDatasets = {};
    for (const [key, rows] of Object.entries(preparation.preparedDatasets)) {
      cleanedDatasets[key] = { header: (rawDatasets[key] && rawDatasets[key].header) || [], rows };
    }

    const statistics = { ...preparation.statistics, rowsRead: preparation.statistics.totalRowsProcessed };

    // ── Build dimensions + facts preview (in memory) ────────────
    const { dimensions, facts, skippedRows, orphanWarnings } = this._buildWarehouse(cleanedDatasets, metadata, uploadId, preparation.changes);

    log(`[WIZARD] Prepared: dims=${Object.values(dimensions).reduce((a, d) => a + d.length, 0)} facts=${Object.values(facts).reduce((a, f) => a + f.length, 0)}`);

    return {
      rawDatasets,
      cleanedDatasets,
      preparedDatasets: preparation.preparedDatasets,
      changes: preparation.changes,
      statistics,
      profiles: preparation.profiles,
      status: preparation.status,
      skippedRows,
      orphanWarnings,
      warehouse: { dimensions, facts },
    };
  }

  /** The first non-empty line of a file (its CSV header), or null; reads only that far. */
  async _firstLine(file) {
    const input = fs.createReadStream(file, { encoding: 'utf8' });
    const rl = readline.createInterface({ input, crlfDelay: Infinity });
    try {
      for await (const raw of rl) {
        const line = raw.replace(/^\uFEFF/, '');
        if (line.trim()) return line;
      }
      return null;
    } finally {
      rl.close();
      await closeStream(input);
    }
  }

  async extractAndValidate(uploadId, zipPath) {
    log(`[WIZARD] extractAndValidate uploadId=${uploadId}`);
    const tempDir = await this._extractZip(zipPath);
    try {
      const metadata = this._readMetadata(tempDir);
      this._assertSchemaVersion(metadata);
      // A ZIP exported by another shop's POS is refused at upload, before anyone reviews it.
      const upload = await prisma.biUpload.findUnique({ where: { id: uploadId }, select: { clientId: true } });
      if (upload && upload.clientId) this._assertSameShop(metadata, upload.clientId);
      const { datasets, validation } = await this._validateDatasets(tempDir, metadata, true);
      return { metadata, datasets, validation };
    } finally {
      if (tempDir) safeRemove(tempDir, { retries: 3 });
    }
  }
  async loadIntoWarehouse(uploadId, previewJson) {
    log(`[WIZARD] loadIntoWarehouse uploadId=${uploadId}`);
    const report = { skippedRows: [], orphanWarnings: [], appliedCorrections: 0, unresolvedIssues: [] };

    if (!previewJson || !previewJson.cleanedDatasets) {
      throw new Error('No prepared data. Run prepare first.');
    }
    const datasets = previewJson.cleanedDatasets;

    // The tenant is the upload record's owner, from the database. The preview file (and
    // its DimClient row, which a reviewer correction could edit) is never trusted for it.
    const upload = await prisma.biUpload.findUnique({ where: { id: uploadId }, select: { clientId: true, businessType: true, businessName: true } });
    if (!upload) throw new Error(`Upload ${uploadId} not found`);
    const metadata = {
      clientId: await this._tenantOfUpload(uploadId, null),
      businessType: upload.businessType || (previewJson.metadata && previewJson.metadata.businessType) || null,
      businessName: upload.businessName || (previewJson.metadata && previewJson.metadata.businessName) || null,
      timezone: (previewJson.metadata && previewJson.metadata.timezone) || null,
      exportTimestamp: (previewJson.metadata && previewJson.metadata.exportTimestamp) || null,
    };

    // Replay persisted reviewer corrections: cleaned-cell fixes are re-typed
    // and re-validated; dimension/fact overlays are applied to the freshly
    // rebuilt rows so re-derivation can never clobber a fix. Rows carrying an
    // unresolved ERROR-severity issue are auto-skipped (same behaviour as the
    // run() path) since the correction phase has been removed.
    const skipMap = {};
    this._applyCleanedCorrections(datasets, previewJson, report, skipMap);
    const errorSkip = this._errorSkipMap(previewJson && previewJson.changes);
    for (const [dataset, indexes] of Object.entries(errorSkip)) {
      (skipMap[dataset] = skipMap[dataset] || new Set());
      for (const idx of indexes) skipMap[dataset].add(idx);
    }
    const overlays = this._replayOverlays(previewJson, report, skipMap);

    const startTime = Date.now();

    /* ── Phase 1: Main DB — mark job PROCESSING ────────────── */
    const job = await prisma.$transaction(async (tx) => {
      let job = await tx.biProcessingJob.findFirst({ where: { uploadId } });
      if (job) {
        job = await tx.biProcessingJob.update({
          where: { id: job.id },
          data: { status: 'PROCESSING', startedAt: new Date(), errorMessage: null, completedAt: null, recordsLoaded: 0 },
        });
      } else {
        job = await tx.biProcessingJob.create({
          data: { uploadId, status: 'PROCESSING', startedAt: new Date() },
        });
      }
      await this._log(tx, job.id, 'INFO', 'LOAD', 'Loading dimensions from corrected data');
      return job;
    }, { timeout: 10000 });

    /* ── Phase 2: Warehouse DB — load dimensions + facts ───── */
    const { factResult } = await this._loadWarehouse(prisma, datasets, metadata, uploadId, job, skipMap, overlays);

    const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
    const recordsLoaded = factResult.recordsLoaded;

    /* ── Phase 3: Main DB — mark COMPLETED ─────────────────── */
    await prisma.$transaction(async (tx) => {
      await tx.biProcessingJob.update({
        where: { id: job.id },
        data: { status: 'COMPLETED', completedAt: new Date(), recordsLoaded },
      });

      await tx.biUpload.update({
        where: { id: uploadId },
        data: { status: 'COMPLETED', totalRows: recordsLoaded },
      });

      await this._log(tx, job.id, 'INFO', 'LOAD', `Warehouse load completed in ${elapsed}s — ${recordsLoaded} records (${factResult.skippedRows.length} skipped, ${factResult.orphanWarnings.length} orphan)`);
      if (report.unresolvedIssues.length > 0) {
        await this._log(tx, job.id, 'WARN', 'LOAD', `${report.unresolvedIssues.length} unresolved corrected value(s) — rows skipped`);
      }
      for (const [table, n] of Object.entries(factResult.duplicateRows || {})) {
        await this._log(tx, job.id, 'WARN', 'LOAD', `${table}: ${n} duplicate row(s) not loaded (same key twice in the export)`);
      }
    }, { timeout: 10000 });

    const result = {
      success: true,
      recordsLoaded,
      elapsed,
      skippedRows: factResult.skippedRows,
      orphanWarnings: factResult.orphanWarnings,
      duplicateRows: factResult.duplicateRows,
      unresolvedIssues: report.unresolvedIssues,
      appliedCorrections: report.appliedCorrections,
    };

    log(`[WIZARD] loadIntoWarehouse COMPLETE: ${result.recordsLoaded} records, ${result.appliedCorrections} corrections applied, ${result.unresolvedIssues.length} unresolved`);
    return result;
  }
}

module.exports = new EtlPipeline();
