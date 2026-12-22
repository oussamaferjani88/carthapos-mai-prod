/**
 * Starting a client's warehouse load.
 *
 * The admin's decision is the approval (payment and content are checked there). Once a
 * request is APPROVED and its newest file has passed validation, the load starts by
 * itself, whichever comes last:
 *   - the admin approves a request whose newest file is already valid;
 *   - a valid file arrives for a request already approved (also a corrected file after a
 *     failed load: a failure puts the request back to APPROVED).
 * The admin's "start ETL" button (POST /api/bi-uploads/:id/start-etl) stays, for a retry.
 *
 * Only the newest upload is loaded: an older valid file never replaces data the client
 * has already corrected, and a newest file still being validated (or refused) waits.
 */
const { prisma, recordEvent, guardTransition } = require('../utils/bi-workflow');
const { REQUEST_STATUS, EVENT_TYPES } = require('../utils/bi-status');

/**
 * Moves the request APPROVED → PROCESSING_ETL (atomic: a concurrent start loses) and
 * queues the upload's load. Returns the job, or null when the request was not APPROVED.
 */
async function beginLoad(upload, { performedByRole = 'system', performedBy } = {}) {
  const won = await guardTransition({
    model: 'biRequest',
    id: upload.requestId,
    allowedStatuses: [REQUEST_STATUS.APPROVED],
    nextStatus: REQUEST_STATUS.PROCESSING_ETL,
  });
  if (!won) return null;
  await recordEvent({
    requestId: upload.requestId,
    type: EVENT_TYPES.ETL_STARTED,
    metadata: { uploadId: upload.id, automatic: performedByRole === 'system' },
    performedBy,
    performedByRole,
  });
  // Background job (services/etlQueue.js): persistent status, retries with backoff, a
  // timeout, one load per client at a time, the admin notified at the end.
  await prisma.biUpload.update({ where: { id: upload.id }, data: { status: 'PROCESSING', errorMessage: null } });
  return require('./etlQueue').enqueue(upload.id, { kind: 'RUN' });
}

/**
 * Starts the request's load when it is ready (see the header); otherwise does nothing.
 * Never throws: a failure here must not fail the approval or the upload that called it.
 * @returns {Promise<{ started: boolean, reason?: string, jobId?: string }>}
 */
async function startLoadIfReady(requestId) {
  try {
    if (!requestId) return { started: false, reason: 'no request' };
    const request = await prisma.biRequest.findUnique({ where: { id: requestId }, select: { status: true } });
    if (!request) return { started: false, reason: 'request not found' };
    if (request.status !== REQUEST_STATUS.APPROVED) return { started: false, reason: `request is ${request.status}` };
    const newest = await prisma.biUpload.findFirst({
      where: { requestId },
      orderBy: { createdAt: 'desc' },
      select: { id: true, requestId: true, status: true },
    });
    if (!newest) return { started: false, reason: 'no file' };
    if (newest.status !== 'VALIDATED') return { started: false, reason: `newest file is ${newest.status}` };
    const job = await beginLoad(newest);
    if (!job) return { started: false, reason: 'request changed meanwhile' };
    console.log(`[BI-AUTOLOAD] request ${requestId}: load of upload ${newest.id} queued (job ${job.id})`);
    return { started: true, jobId: job.id };
  } catch (error) {
    console.error(`[BI-AUTOLOAD] request ${requestId}: could not start the load: ${error.message}`);
    return { started: false, reason: error.message };
  }
}

module.exports = { beginLoad, startLoadIfReady };
