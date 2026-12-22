/**
 * One ETL job in its own process, started by services/etlQueue.js:
 *   node services/etlJobRunner.js <jobId>
 *
 * RUN loads the uploaded ZIP from start to end; PREVIEW loads the data the admin prepared
 * and reviewed. The parent reads the last line of the output:
 *   JOBRESULT { ok:true, recordsLoaded, elapsed, report } or
 *   JOBRESULT
 * { ok:false, error, step, permanent, unresolvedErrors }.
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function done(result, code) {
  await prisma.$disconnect().catch(() => null);
  process.stdout.write(`\nJOBRESULT ${JSON.stringify(result)}\n`, () => process.exit(code));
}

async function main() {
  const jobId = process.argv[2];
  const job = jobId ? await prisma.biProcessingJob.findUnique({ where: { id: jobId }, include: { upload: true } }) : null;
  if (!job || !job.upload) return done({ ok: false, error: 'Job or upload not found', permanent: true }, 1);
  const pipeline = require('./etl-pipeline');
  try {
    let result;
    if (job.kind === 'PREVIEW') {
      const preview = require('../utils/bi-preview-store').loadPreview(job.uploadId);
      if (!preview || !preview.warehouse) return done({ ok: false, error: 'No prepared data for this upload: run the preparation step first.', permanent: true }, 1);
      result = await pipeline.loadIntoWarehouse(job.uploadId, preview);
    } else {
      if (!job.upload.filePath) return done({ ok: false, error: 'The uploaded file is missing.', permanent: true }, 1);
      result = await pipeline.run(job.uploadId, job.upload.filePath, { managed: true });
    }
    return done({ ok: true, recordsLoaded: result.recordsLoaded, elapsed: result.elapsed, report: result.report || null }, 0);
  } catch (e) {
    return done({
      ok: false,
      error: String((e && e.message) || e),
      step: (e && e.etlStep) || null,
      permanent: !!(e && e.permanent),
      unresolvedErrors: (e && e.unresolvedErrors) || null,
    }, 1);
  }
}

main();
