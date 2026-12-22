/**
 * The client's BI request after approval (backend/services/biAutoLoad.js) and what the
 * client is told when a file or a load fails (backend/services/bi-client-messages.js).
 *
 *  - The load used to wait for an admin to click "start ETL" after approving; it now
 *    starts by itself once the request is approved and its newest file is valid.
 *  - The client used to see the pipeline's technical English reason (sometimes a database
 *    error), and a notification without any reason.
 */
const { describe, it, expect, beforeEach, afterEach } = require('@jest/globals');
const path = require('path');

const BACKEND = path.join(__dirname, '..', '..', 'backend');
const WORKFLOW = path.join(BACKEND, 'utils', 'bi-workflow.js');
const QUEUE = path.join(BACKEND, 'services', 'etlQueue.js');
const AUTOLOAD = path.join(BACKEND, 'services', 'biAutoLoad.js');
const { clientReason, forClient, GENERAL } = require(path.join(BACKEND, 'services', 'bi-client-messages.js'));

/** A fake workflow: one request, its uploads, the events and queued jobs it records. */
function world({ status = 'APPROVED', uploads = [] } = {}) {
  const state = { request: { id: 'r1', status }, uploads, events: [], queued: [], uploadUpdates: [] };
  const prisma = {
    biRequest: { findUnique: async () => (state.request ? { status: state.request.status } : null) },
    biUpload: {
      findFirst: async () => [...state.uploads].sort((a, b) => b.createdAt - a.createdAt)[0] || null,
      update: async ({ where, data }) => { state.uploadUpdates.push({ id: where.id, ...data }); return {}; },
    },
  };
  const guardTransition = async ({ allowedStatuses, nextStatus }) => {
    if (!allowedStatuses.includes(state.request.status)) return false;
    state.request.status = nextStatus;
    return true;
  };
  const recordEvent = async (e) => { state.events.push(e); };
  let autoload;
  jest.isolateModules(() => {
    jest.doMock(WORKFLOW, () => ({ prisma, recordEvent, guardTransition }));
    jest.doMock(QUEUE, () => ({ enqueue: async (uploadId, opts) => { state.queued.push({ uploadId, ...opts }); return { id: `job-${uploadId}` }; } }));
    autoload = require(AUTOLOAD);
  });
  return { state, autoload };
}

const upload = (id, status, createdAt) => ({ id, requestId: 'r1', status, createdAt });

describe('the load starts by itself', () => {
  beforeEach(() => { jest.resetModules(); jest.spyOn(console, 'log').mockImplementation(() => {}); });
  afterEach(() => jest.restoreAllMocks());

  it('once the request is approved and its newest file is valid', async () => {
    const { state, autoload } = world({ uploads: [upload('u1', 'VALIDATED', 1)] });
    const result = await autoload.startLoadIfReady('r1');
    expect(result).toMatchObject({ started: true, jobId: 'job-u1' });
    expect(state.request.status).toBe('PROCESSING_ETL');
    expect(state.queued).toEqual([{ uploadId: 'u1', kind: 'RUN' }]);
    expect(state.events[0]).toMatchObject({ type: 'ETL_STARTED', performedByRole: 'system', metadata: { uploadId: 'u1', automatic: true } });
  });

  it('not before the admin approves', async () => {
    for (const status of ['PENDING_REVIEW', 'REQUEST_INFO', 'REJECTED', 'PROCESSING_ETL', 'DATA_REVIEW']) {
      const { state, autoload } = world({ status, uploads: [upload('u1', 'VALIDATED', 1)] });
      expect((await autoload.startLoadIfReady('r1')).started).toBe(false);
      expect(state.queued).toEqual([]);
    }
  });

  it('only the newest file: one still being checked, or refused, waits for a valid one', async () => {
    for (const newest of ['UPLOADED', 'FAILED']) {
      const { state, autoload } = world({ uploads: [upload('old', 'VALIDATED', 1), upload('new', newest, 2)] });
      expect((await autoload.startLoadIfReady('r1')).started).toBe(false);
      expect(state.queued).toEqual([]);
      expect(state.request.status).toBe('APPROVED');
    }
  });

  it('a corrected file after a failed load is loaded (the failure put the request back to APPROVED)', async () => {
    const { state, autoload } = world({ uploads: [upload('bad', 'FAILED', 1), upload('fixed', 'VALIDATED', 2)] });
    expect((await autoload.startLoadIfReady('r1')).started).toBe(true);
    expect(state.queued.map((q) => q.uploadId)).toEqual(['fixed']);
  });

  it('starts once when two callers race', async () => {
    const { state, autoload } = world({ uploads: [upload('u1', 'VALIDATED', 1)] });
    const [a, b] = await Promise.all([autoload.startLoadIfReady('r1'), autoload.startLoadIfReady('r1')]);
    expect([a.started, b.started].filter(Boolean)).toHaveLength(1);
    expect(state.queued).toHaveLength(1);
  });

  it('never throws into the approval or the upload that called it', async () => {
    const { state, autoload } = world({ uploads: [upload('u1', 'VALIDATED', 1)] });
    state.request = null;
    await expect(autoload.startLoadIfReady('r1')).resolves.toMatchObject({ started: false });
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const broken = world({ uploads: [upload('u1', 'VALIDATED', 1)] });
    broken.state.uploads = null; // findFirst throws
    await expect(broken.autoload.startLoadIfReady('r1')).resolves.toMatchObject({ started: false });
  });
});

describe('what the client is told', () => {
  it('a refusal already written for the client passes through', () => {
    const shop = "Ce fichier a été exporté par le POS d'un autre établissement. Exportez les données depuis votre propre POS puis renvoyez le fichier.";
    expect(clientReason(`[metadata] ${shop}`)).toBe(shop);
    expect(clientReason("Cet export vient d'une version trop ancienne du POS (format 1.0.0, le serveur attend 2.x).")).toMatch(/trop ancienne/);
  });

  it('technical reasons become plain French with what to do', () => {
    expect(clientReason('[extract] Cannot read ZIP: invalid signature')).toMatch(/archive d'export lisible.*Refaites l'export/);
    expect(clientReason('[metadata] metadata.json not found in ZIP archive')).toMatch(/ne vient pas de l'export BI/);
    expect(clientReason('[validate] Required dataset "products.csv" not found in ZIP')).toBe(
      "Le fichier « products.csv » manque dans l'export. Refaites l'export depuis le bouton « Export BI » de votre POS, puis renvoyez le fichier sans le modifier.",
    );
    expect(clientReason('Validation failed for required dataset sales.csv: Missing required column "total" in sales.csv')).toMatch(/« sales.csv ».*« total »/);
    expect(clientReason('Type validation failed for sales.csv with 3 error(s):\n  row 2: total')).toMatch(/« sales.csv » contiennent des valeurs illisibles/);
    expect(clientReason('Timed out after 1200 s: the load was stopped and rolled back.')).toMatch(/interrompu/);
  });

  it('anything else, a database error included, is never shown as is', () => {
    for (const raw of ['[transaction] Invalid `prisma.factSale.createMany()` invocation: connection refused', 'boom', '', null]) {
      expect(clientReason(raw)).toBe(GENERAL);
    }
  });

  it('a request as the client sees it: reasons translated, logs and job details left out', () => {
    const raw = '[transaction] Invalid `prisma.factSale.createMany()` invocation';
    const seen = forClient({
      id: 'r1',
      uploads: [{
        id: 'u1', errorMessage: raw,
        files: [{ id: 'f1', errorMessage: '[validate] Required dataset "sales.csv" not found in ZIP' }],
        processingJob: { status: 'FAILED', errorMessage: raw, lockedBy: 'host:1', result: { error: raw }, logs: [{ message: raw }] },
      }],
      events: [
        { type: 'ETL_FAILED', message: raw, metadata: { uploadId: 'u1', reason: raw, attempts: 3 } },
        { type: 'REQUEST_APPROVED', message: 'Merci', metadata: {} },
      ],
    });
    expect(JSON.stringify(seen)).not.toContain('prisma');
    expect(seen.uploads[0].errorMessage).toBe(GENERAL);
    expect(seen.uploads[0].files[0].errorMessage).toMatch(/« sales.csv » manque/);
    expect(seen.uploads[0].processingJob).toEqual({ status: 'FAILED', errorMessage: GENERAL });
    expect(seen.events[0]).toEqual({ type: 'ETL_FAILED', message: GENERAL, metadata: { uploadId: 'u1', attempts: 3 } });
    expect(seen.events[1].message).toBe('Merci');
  });
});
