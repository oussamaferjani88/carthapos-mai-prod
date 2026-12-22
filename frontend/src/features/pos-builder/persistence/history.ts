import { DOCUMENT_SCHEMA_VERSION } from '../contract/schemaVersion';
import { deserializeWithAssets, persistAssetRefs, withAssetRefs } from './assets';
import { historyStorageKey, safeRead, safeWrite, utf8Bytes } from './storage';

/**
 * Published-version history for one project.
 *
 * Every successful publish appends a snapshot so the operator can restore an
 * earlier layout. Snapshots are capped two ways, both configurable constants:
 *
 *  - `HISTORY_MAX_ENTRIES` — the newest N snapshots are kept.
 *  - `HISTORY_MAX_BYTES`  — if the stored list exceeds this many bytes, the
 *    OLDEST snapshots are evicted until it fits again.
 *
 * A single snapshot that is itself larger than the byte cap is refused
 * (`too-large`, nothing stored) so the operator cannot restore a version whose
 * placeholder form alone outgrows the budget.
 *
 * ASSET-ONCE (Phase 7.1D). Before a snapshot is serialized, every image data
 * URI in the document is hoisted into the shared asset bucket and replaced by a
 * `pb:asset:<hash>` placeholder. Snapshots therefore share one bucket entry
 * per distinct logo, and snapshot `bytes` measure the placeholder form. On read
 * (`listHistory`) placeholders are re-expanded from the bucket so a restore
 * hands the layout engine a fully-resolved document; a hash missing from the
 * bucket stays as a placeholder and the widget renders its initials chip.
 *
 * The stored `document` is raw (`unknown`) so a corrupted history entry can be
 * surfaced and restored-or-discarded by the same parse path as other sources;
 * it is never trusted until it survives `parseLayoutDocument`.
 */

export interface HistorySnapshot {
  readonly id: string;
  readonly publishedAt: number;
  /** Short auto label, e.g. "12:04" — localised by the dialog at render time. */
  readonly label: string;
  /** UTF-8 bytes of this snapshot's serialized document. */
  readonly bytes: number;
  readonly document: unknown;
}

export const HISTORY_MAX_ENTRIES = 20;
export const HISTORY_MAX_BYTES = 6 * 1024 * 1024;

export interface HistoryStorage {
  readonly schemaVersion: number;
  readonly entries: readonly HistorySnapshot[];
  /** Running total, kept so the byte cap check does not reserialize everything. */
  readonly totalBytes: number;
}

function emptyHistory(): HistoryStorage {
  return { schemaVersion: DOCUMENT_SCHEMA_VERSION, entries: [], totalBytes: 0 };
}

/** Expand placeholders in freshly-persisted entries before handing them to the UI. */
function expandDocuments(list: readonly HistorySnapshot[]): readonly HistorySnapshot[] {
  return list.map((entry) => {
    const parsed = deserializeWithAssets(JSON.stringify(entry.document));
    return { ...entry, document: parsed === undefined ? entry.document : parsed };
  });
}

/**
 * Read stored history WITH placeholders intact (asset URIs live only in the
 * bucket). Used by push/delete so a re-serialized list never re-embeds a logo:
 * asset-once would be defeated otherwise. Corrupt/missing storage reads empty.
 */
function readRawHistory(projectKey: string): HistoryStorage {
  const raw = safeRead(historyStorageKey(projectKey, DOCUMENT_SCHEMA_VERSION));
  if (raw === null) return emptyHistory();
  try {
    const parsed = JSON.parse(raw) as Partial<HistoryStorage>;
    if (!Array.isArray(parsed.entries)) return emptyHistory();
    const entries = (parsed.entries as HistorySnapshot[]).filter(
      (entry) =>
        typeof entry?.id === 'string' &&
        typeof entry?.publishedAt === 'number' &&
        typeof entry?.document === 'object' &&
        entry?.document !== null,
    );
    return {
      schemaVersion: parsed.schemaVersion ?? DOCUMENT_SCHEMA_VERSION,
      entries,
      totalBytes: utf8Bytes(raw),
    };
  } catch {
    return emptyHistory();
  }
}

/** Read stored history with placeholders re-expanded for restore. Corrupt reads empty. */
export function listHistory(projectKey: string): HistoryStorage {
  const storage = readRawHistory(projectKey);
  return { ...storage, entries: expandDocuments(storage.entries) };
}

export interface PushHistoryResult {
  readonly status: 'ok';
  readonly entries: readonly HistorySnapshot[];
  /** Count of oldest snapshots evicted by the two caps. 0 when nothing dropped. */
  readonly evictedCount: number;
}

export interface PushHistoryFailure {
  readonly status: 'error';
  readonly reason: 'quota' | 'private-mode' | 'too-large';
  /**
   * The batch that WOULD have been stored (post caps, including the new
   * snapshot). PersistenceProvider keeps this in memory so the operator can
   * restore the just-published version until a later write succeeds.
   */
  readonly candidate: readonly HistorySnapshot[];
}

export type PushHistoryOutcome = PushHistoryResult | PushHistoryFailure;

/**
 * Append one snapshot and enforce both caps.
 *
 * Asset-once completes here: the document is hoisted so the whole history list
 * shares one asset-bucket entry per distinct URI (placeholders in snapshots).
 * Snapshot `bytes` and the 6 MB cap therefore describe the placeholder form.
 *
 * A document whose PLACEHOLDER serialization still exceeds `HISTORY_MAX_BYTES`
 * is refused (`too-large`) — nothing is stored, matching the draft behavior.
 *
 * If the origin is at quota, it evicts the OLDEST snapshots one at a time and
 * retries the write, but never evicts the snapshot just published; when the
 * memory-plus-newest batch still cannot be written it returns `quota` and the
 * caller (PersistenceProvider) keeps the batch in memory and warns once.
 * Never throws.
 */
export function pushHistorySnapshot(
  projectKey: string,
  document: unknown,
  publishedAt: number,
  now = Date.now(),
): PushHistoryOutcome {
  const id = `${now.toString(36)}-${publishedAt.toString(36)}`;
  const { replaced, assets } = withAssetRefs(document);
  const json = JSON.stringify(replaced);
  const bytes = utf8Bytes(json);
  if (bytes > HISTORY_MAX_BYTES) {
    // Oversized even in placeholder form: nothing is stored. The candidate is
    // the ORIGINAL document (URIs inline) so an in-memory restore still works.
    const candidate = [{ id, publishedAt, label: '', bytes, document }];
    return { status: 'error', reason: 'too-large', candidate };
  }
  // Snapshots persist the hoisted (placeholder) form so the logo lives ONCE in
  // the asset bucket. Everything handed back to the Provider is RE-EXPANDED so
  // its restore path (which parses document directly) sees real URIs.
  const snapshot: HistorySnapshot = { id, publishedAt, label: '', bytes, document: replaced };

  const assetWrite = persistAssetRefs(assets);
  if (assetWrite.result.status === 'error') {
    // The placeholder snapshots could not be re-expanded later, so persisting
    // history without its assets would hand the operator a corrupt-looking
    // restore. Report the real reason; the provider keeps the batch in memory.
    const stored = readRawHistory(projectKey);
    return {
      status: 'error',
      reason: assetWrite.result.reason,
      candidate: expandDocuments([...stored.entries, snapshot]),
    };
  }

  const stored = readRawHistory(projectKey);
  const entries = [...stored.entries, snapshot];
  let evictedCount = 0;

  const serializeList = (list: readonly HistorySnapshot[]): string =>
    JSON.stringify({
      schemaVersion: DOCUMENT_SCHEMA_VERSION,
      entries: list,
      totalBytes: list.reduce((sum, entry) => sum + entry.bytes, 0),
    } satisfies HistoryStorage);

  // Cap 1: keep only the newest HISTORY_MAX_ENTRIES.
  while (entries.length > HISTORY_MAX_ENTRIES) {
    entries.shift();
    evictedCount += 1;
  }

  // Cap 2: drop the oldest until the total fits again, but never drop the entry
  // just written (eviction only ever walks the OLDEST, so the new snapshot is
  // the last thing sacrificed — the oversized case is refused above, so this
  // loop only sheds OLD snapshots).
  let total = entries.reduce((sum, entry) => sum + entry.bytes, 0);
  while (entries.length > 1 && total > HISTORY_MAX_BYTES) {
    const oldest = entries.shift();
    if (oldest) total -= oldest.bytes;
    evictedCount += 1;
  }

  // If the origin is at quota, evict the OLDEST snapshots one at a time and
  // retry; never drop below the snapshot just published. When even that batch
  // cannot be written, give up and let the provider keep the batch in memory.
  const evictOnQuotaAndRetry = (reason: 'quota' | 'private-mode'): PushHistoryOutcome => {
    for (let attempt = 0; attempt + 1 < entries.length; attempt += 1) {
      const trial = entries.slice(attempt + 1);
      const write = safeWrite(historyStorageKey(projectKey, DOCUMENT_SCHEMA_VERSION), serializeList(trial));
      if (write.status === 'ok') {
        return { status: 'ok', entries: expandDocuments(trial), evictedCount: evictedCount + attempt + 1 };
      }
    }
    return { status: 'error', reason, candidate: expandDocuments(entries) };
  };

  const write = safeWrite(historyStorageKey(projectKey, DOCUMENT_SCHEMA_VERSION), serializeList(entries));
  if (write.status === 'ok') return { status: 'ok', entries: expandDocuments(entries), evictedCount };
  return evictOnQuotaAndRetry(write.reason);
}

export interface DeleteHistoryResult {
  readonly entries: readonly HistorySnapshot[];
  readonly evictedCount: number;
}

/** Remove one snapshot by id. Returns the surviving entries (re-expanded). */
export function deleteHistorySnapshot(projectKey: string, id: string): DeleteHistoryResult {
  const stored = readRawHistory(projectKey);
  const entries = stored.entries.filter((entry) => entry.id !== id);
  safeWrite(
    historyStorageKey(projectKey, DOCUMENT_SCHEMA_VERSION),
    JSON.stringify({
      schemaVersion: DOCUMENT_SCHEMA_VERSION,
      entries,
      totalBytes: entries.reduce((sum, entry) => sum + entry.bytes, 0),
    } satisfies HistoryStorage),
  );
  return { entries: expandDocuments(entries), evictedCount: stored.entries.length - entries.length };
}