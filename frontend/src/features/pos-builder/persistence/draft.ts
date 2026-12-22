import { DOCUMENT_SCHEMA_VERSION } from '../contract/schemaVersion';
import { deserializeWithAssets, persistAssetRefs, withAssetRefs } from './assets';
import { draftStorageKey, safeRead, safeRemove, safeWrite, utf8Bytes, type StorageWriteResult } from './storage';

/**
 * The live draft: the document the operator was mid-way through editing when
 * the session ended.
 *
 * A draft is a STORE-ONLY artifact and never part of the document contract: it
 * exists so a crash does not lose work, and it is replaced on every autosave
 * and DELETED on a successful publish (the published configuration then owns
 * the document). Because publish clears the draft, any surviving draft is by
 * construction newer than the stored configuration — which is what makes the
 * mount-time "Restore draft / Discard" prompt honest without needing a
 * timestamp side-channel inside `configuration` itself.
 *
 * The stored `document` is kept raw (`unknown`) and only validated by
 * `parseLayoutDocument` at mount time, mirroring `configuration.layoutDocument`.
 */

export interface DraftRecord {
  readonly schemaVersion: number;
  readonly projectKey: string;
  /** Epoch ms of the last autosave. Used for the auto label in the UI. */
  readonly updatedAt: number;
  readonly document: unknown;
}

export const DRAFT_DEBOUNCE_MS = 800;

/**
 * Hard ceiling for a stored draft (placeholder form). The asset bucket is
 * shared, so a big logo does NOT count against a draft — see `saveDraft`.
 * Enforced by `saveDraft`: a document whose serialized draft exceeds this many
 * bytes is refused (`too-large`) and the operator keeps working from memory.
 * 4 MB leaves comfortable headroom under the ~5 MB localStorage quota.
 */
export const DRAFT_MAX_BYTES = 4 * 1024 * 1024;

/** Read + shape-check a draft. A corrupt draft reads as absent (caller falls back). */
export function loadDraft(projectKey: string): DraftRecord | null {
  const raw = safeRead(draftStorageKey(projectKey, DOCUMENT_SCHEMA_VERSION));
  if (raw === null) return null;
  // deserializeWithAssets parses AND re-expands pb:asset placeholders — the
  // stored draft keeps only the placeholder, so a restored draft hands the
  // layout engine the fully-resolved document again. Malformed JSON -> undefined.
  const expanded = deserializeWithAssets(raw);
  if (typeof expanded !== 'object' || expanded === null) return null;
  try {
    const record = expanded as Record<string, unknown>;
    if (typeof record.schemaVersion !== 'number' || typeof record.updatedAt !== 'number') {
      return null;
    }
    if (typeof record.document !== 'object' || record.document === null) return null;
    return {
      schemaVersion: record.schemaVersion,
      projectKey,
      updatedAt: record.updatedAt,
      document: record.document,
    };
  } catch {
    // A record shape that surprises the checks above (half-written write, ...
    // ): treat as no draft.
    return null;
  }
}

export type DraftSaveResult =
  | StorageWriteResult
  | { readonly status: 'error'; readonly reason: 'too-large' };

/**
 * Serialize + store a draft.
 *
 * The document is FIRST passed through the asset hoister, so a logo travels
 * into the shared bucket once and the draft itself persists only its
 * `pb:asset:<hash>` placeholder. Serialized size is then capped by
 * `DRAFT_MAX_BYTES`: a refusal returns `too-large` without touching storage —
 * the caller warns (once) and keeps working from memory.
 */
export function saveDraft(projectKey: string, document: unknown, now = Date.now()): DraftSaveResult {
  const { replaced, assets } = withAssetRefs(document);
  const json = JSON.stringify(replaced);
  if (utf8Bytes(json) > DRAFT_MAX_BYTES) {
    return { status: 'error', reason: 'too-large' };
  }
  const record: DraftRecord = {
    schemaVersion: DOCUMENT_SCHEMA_VERSION,
    projectKey,
    updatedAt: now,
    // The hoisted (placeholder) form: the URI lives once in the asset bucket,
    // and `loadDraft` re-expands the placeholder back into the full URI.
    document: replaced,
  };
  const assetWrite = persistAssetRefs(assets);
  if (assetWrite.result.status === 'error') {
    // Assets could not be stored, so the placeholder draft could not be read
    // back truthfully later — report the quota and keep working from memory.
    return { status: 'error', reason: assetWrite.result.reason };
  }
  return safeWrite(draftStorageKey(projectKey, DOCUMENT_SCHEMA_VERSION), JSON.stringify(record));
}

export function clearDraft(projectKey: string): void {
  safeRemove(draftStorageKey(projectKey, DOCUMENT_SCHEMA_VERSION));
}

/** Bytes a draft currently occupies, for the quota warning copy. */
export function draftSize(projectKey: string): number {
  const raw = safeRead(draftStorageKey(projectKey, DOCUMENT_SCHEMA_VERSION));
  return raw === null ? 0 : utf8Bytes(raw);
}