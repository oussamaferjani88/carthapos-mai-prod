/**
 * Background ETL jobs: a PostgreSQL job table (bi_processing_jobs, through the existing
 * Prisma) and a worker loop inside the backend.
 *
 * Why this and not the generation queue: the POS generation limiter
 * (utils/generators/buildCache/limiter.js) is an in-memory FIFO; an ETL job must survive a
 * restart, show its status to the admin and the client, retry later, and never run twice for
 * the same client, so it needs persistent state. The table already existed (one row per
 * upload); it gains attempts, a next-run time, a lock and the client.
 *
 *   QUEUED ──claim──▶ RUNNING ──▶ COMPLETED (loaded)
 *                        │
 *                        └─▶ attempt failed ─▶ QUEUED again after a backoff
 *                                              (30 s, 2 min, 8 min…) while attempts remain
 *                                              and the error is not permanent
 *                                            ─▶ FAILED with the reason
 *
 *  - one RUNNING job per client: a partial unique index makes the claim fail otherwise;
 *  - each job runs in a child process (services/etlJobRunner.js) with a hard timeout
 *    (ETL_JOB_TIMEOUT_MS, 20 min): on expiry the process is killed and PostgreSQL rolls back
 *    the open warehouse transaction, so the previous snapshot stays;
 *  - a job left RUNNING by a crashed backend is reclaimed after the timeout;
 *  - on completion and on final failure the admin is notified (BiNotification through
 *    recordEvent, with the reason) and the request moves on (or back to APPROVED).
 */
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { PrismaClient, Prisma } = require('@prisma/client');

const prisma = new PrismaClient();

const cfg = () => ({
  timeoutMs: Number(process.env.ETL_JOB_TIMEOUT_MS) || 20 * 60 * 1000,
  maxAttempts: Number(process.env.ETL_JOB_MAX_ATTEMPTS) || 3,
  backoffMs: Number(process.env.ETL_JOB_BACKOFF_MS) || 30 * 1000,
  concurrency: Number(process.env.ETL_JOB_CONCURRENCY) || 2,
  pollMs: Number(process.env.ETL_JOB_POLL_MS) || 2000,
});
const WORKER_ID = `${os.hostname()}:${process.pid}:${crypto.randomBytes(3).toString('hex')}`;
const running = new Map(); // jobId → child process

class QueueError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}

/** Put an upload's load in the queue (a new job, or a failed/finished one again). */
async function enqueue(uploadId, { kind = 'RUN' } = {}) {
  const upload = await prisma.biUpload.findUnique({ where: { id: uploadId }, select: { id: true, clientId: true } });
  if (!upload) throw new QueueError(404, 'NOT_FOUND', 'Upload not found');
  const existing = await prisma.biProcessingJob.findFirst({ where: { uploadId } });
  if (existing && existing.status === 'RUNNING') throw new QueueError(409, 'ALREADY_RUNNING', 'This upload is already being loaded.');
  const data = {
    clientId: upload.clientId, kind, status: 'QUEUED', attempts: 0, maxAttempts: cfg().maxAttempts,
    nextRunAt: new Date(), lockedAt: null, lockedBy: null, errorMessage: null, result: Prisma.DbNull,
    startedAt: null, completedAt: null, recordsLoaded: 0, updatedAt: new Date(),
  };
  const job = existing
    ? await prisma.biProcessingJob.update({ where: { id: existing.id }, data })
    : await prisma.biProcessingJob.create({ data: { uploadId, ...data } });
  return job;
}

/**
 * Claim the oldest due job whose client has nothing running. Atomic (row lock + SKIP
 * LOCKED); the partial unique index refuses a second RUNNING job for the same client even
 * if two workers race.
 */
async function claimNext() {
  try {
    const rows = await prisma.$queryRawUnsafe(`
      UPDATE "bi_processing_jobs" SET "status" = 'RUNNING', "lockedat" = NOW(), "lockedby" = $1,
             "attempts" = "attempts" + 1, "startedat" = NOW(), "updatedat" = NOW()
      WHERE "id" = (
        SELECT j."id" FROM "bi_processing_jobs" j
        WHERE j."status" = 'QUEUED' AND (j."nextrunat" IS NULL OR j."nextrunat" <= NOW())
          AND NOT EXISTS (SELECT 1 FROM "bi_processing_jobs" r WHERE r."status" = 'RUNNING' AND r."clientid" = j."clientid")
        ORDER BY j."nextrunat" NULLS FIRST, j."createdat"
        FOR UPDATE SKIP LOCKED
        LIMIT 1
      )
      RETURNING "id"`, WORKER_ID);
    return rows.length ? rows[0].id : null;
  } catch (e) {
    // Another worker claimed a job of the same client first (partial unique index).
    if (/unique|23505|P2002/i.test(e.message)) return null;
    throw e;
  }
}

/** Run one job in a child process (services/etlJobRunner.js) and read its result line. */
function runChild(jobId) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(__dirname, 'etlJobRunner.js'), jobId], {
      cwd: path.join(__dirname, '..'), env: process.env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
    });
    running.set(jobId, child);
    let out = '';
    let timedOut = false;
    child.stdout.on('data', (d) => { out += d; if (out.length > 2e6) out = out.slice(-1e6); });
    child.stderr.on('data', (d) => { out += d; if (out.length > 2e6) out = out.slice(-1e6); });
    const timer = setTimeout(() => { timedOut = true; child.kill(); }, cfg().timeoutMs);
    child.on('exit', (code) => {
      clearTimeout(timer);
      running.delete(jobId);
      if (timedOut) return resolve({ ok: false, error: `Timed out after ${Math.round(cfg().timeoutMs / 1000)} s: the load was stopped and rolled back.`, timeout: true });
      const m = /JOBRESULT (\{.*\})\s*$/m.exec(out);
      if (m) return resolve(JSON.parse(m[1]));
      return resolve({ ok: false, error: `The ETL process ended unexpectedly (exit ${code}).` });
    });
  });
}

async function onLoaded(job, result) {
  const { recordEvent, guardTransition } = require('../utils/bi-workflow');
  const { REQUEST_STATUS, EVENT_TYPES } = require('../utils/bi-status');
  const upload = await prisma.biUpload.findUnique({ where: { id: job.uploadId }, select: { id: true, requestId: true } });
  if (!upload || !upload.requestId) return;
  await guardTransition({ model: 'biRequest', id: upload.requestId, allowedStatuses: [REQUEST_STATUS.PROCESSING_ETL, REQUEST_STATUS.APPROVED], nextStatus: REQUEST_STATUS.DATA_REVIEW });
  await recordEvent({ requestId: upload.requestId, type: EVENT_TYPES.ETL_COMPLETED, metadata: { uploadId: upload.id, jobId: job.id, recordsLoaded: result.recordsLoaded, elapsed: result.elapsed, attempts: job.attempts }, performedByRole: 'system' });
}
async function onFailed(job, reason) {
  const { recordEvent, guardTransition } = require('../utils/bi-workflow');
  const { REQUEST_STATUS, EVENT_TYPES } = require('../utils/bi-status');
  const upload = await prisma.biUpload.findUnique({ where: { id: job.uploadId }, select: { id: true, requestId: true } });
  await prisma.biUpload.update({ where: { id: job.uploadId }, data: { status: 'FAILED', errorMessage: reason.slice(0, 1000) } }).catch(() => null);
  if (!upload || !upload.requestId) return;
  // The admin can fix the data and retry: the request goes back to APPROVED.
  await guardTransition({ model: 'biRequest', id: upload.requestId, allowedStatuses: [REQUEST_STATUS.PROCESSING_ETL], nextStatus: REQUEST_STATUS.APPROVED });
  await recordEvent({ requestId: upload.requestId, type: EVENT_TYPES.ETL_FAILED, message: reason.slice(0, 500), metadata: { uploadId: upload.id, jobId: job.id, attempts: job.attempts, reason: reason.slice(0, 500) }, performedByRole: 'system' });
}

/** Run one claimed job to its next state. */
async function processJob(jobId) {
  const result = await runChild(jobId);
  const job = await prisma.biProcessingJob.findUnique({ where: { id: jobId } });
  if (!job) return;
  if (result.ok) {
    await prisma.biProcessingJob.update({ where: { id: jobId }, data: { status: 'COMPLETED', completedAt: new Date(), recordsLoaded: result.recordsLoaded || 0, errorMessage: null, lockedAt: null, lockedBy: null, result: { recordsLoaded: result.recordsLoaded, elapsed: result.elapsed, report: result.report || null }, updatedAt: new Date() } });
    await prisma.biUpload.update({ where: { id: job.uploadId }, data: { status: 'COMPLETED', errorMessage: null } }).catch(() => null);
    await onLoaded(job, result).catch((e) => console.error(`[ETL-QUEUE] after-load hooks failed: ${e.message}`));
    console.log(`[ETL-QUEUE] job ${jobId} loaded ${result.recordsLoaded} rows (attempt ${job.attempts})`);
    return;
  }
  const reason = `${result.step ? `[${result.step}] ` : ''}${result.error}`;
  const retry = !result.permanent && job.attempts < job.maxAttempts;
  if (retry) {
    const delay = cfg().backoffMs * 4 ** (job.attempts - 1);
    await prisma.biProcessingJob.update({ where: { id: jobId }, data: { status: 'QUEUED', nextRunAt: new Date(Date.now() + delay), errorMessage: `Attempt ${job.attempts} failed, retry in ${Math.round(delay / 1000)} s: ${reason}`.slice(0, 2000), lockedAt: null, lockedBy: null, updatedAt: new Date() } });
    console.log(`[ETL-QUEUE] job ${jobId} attempt ${job.attempts} failed, retry in ${delay} ms: ${reason}`);
    return;
  }
  await prisma.biProcessingJob.update({ where: { id: jobId }, data: { status: 'FAILED', completedAt: new Date(), errorMessage: reason.slice(0, 2000), lockedAt: null, lockedBy: null, result: { error: result.error, step: result.step || null, permanent: !!result.permanent, timeout: !!result.timeout, unresolvedErrors: result.unresolvedErrors || null }, updatedAt: new Date() } });
  await onFailed(job, reason).catch((e) => console.error(`[ETL-QUEUE] after-failure hooks failed: ${e.message}`));
  console.log(`[ETL-QUEUE] job ${jobId} FAILED after ${job.attempts} attempt(s): ${reason}`);
}

/** Jobs left RUNNING by a backend that stopped: back in the queue (or failed) after the timeout. */
async function recoverStale() {
  const cutoff = new Date(Date.now() - cfg().timeoutMs - 60 * 1000);
  const stale = await prisma.biProcessingJob.findMany({ where: { status: 'RUNNING', lockedAt: { lt: cutoff } } });
  for (const job of stale) {
    if (running.has(job.id)) continue;
    const reason = 'The backend stopped while this load was running.';
    if (job.attempts < job.maxAttempts) {
      await prisma.biProcessingJob.update({ where: { id: job.id }, data: { status: 'QUEUED', nextRunAt: new Date(), lockedAt: null, lockedBy: null, errorMessage: reason } });
    } else {
      await prisma.biProcessingJob.update({ where: { id: job.id }, data: { status: 'FAILED', completedAt: new Date(), lockedAt: null, lockedBy: null, errorMessage: reason } });
      await onFailed(job, reason).catch(() => null);
    }
  }
  return stale.length;
}

let timer = null;
async function tick() {
  try {
    while (running.size < cfg().concurrency) {
      const id = await claimNext();
      if (!id) break;
      processJob(id).catch((e) => console.error(`[ETL-QUEUE] job ${id} crashed: ${e.message}`));
    }
  } catch (e) {
    console.error(`[ETL-QUEUE] tick failed: ${e.message}`);
  }
}

function startWorker() {
  if (timer) return;
  recoverStale().catch((e) => console.error(`[ETL-QUEUE] recovery failed: ${e.message}`));
  timer = setInterval(tick, cfg().pollMs);
  timer.unref();
  setTimeout(tick, 200).unref();
  console.log(`[ETL-QUEUE] worker ${WORKER_ID} started (concurrency ${cfg().concurrency}, timeout ${cfg().timeoutMs} ms)`);
}

function stopWorker() {
  if (timer) clearInterval(timer);
  timer = null;
  for (const child of running.values()) child.kill();
  running.clear();
}

module.exports = { enqueue, startWorker, stopWorker, claimNext, processJob, recoverStale, QueueError };
