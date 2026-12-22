/**
 * Asset once-only storage (Phase 7.1D).
 *
 * A logo travels through the builder as a `data:image/…` URI. Before a draft or
 * a history snapshot is serialized to localStorage, every such URI is HOISTED:
 *
 *   - the URI is stored AT MOST ONCE per origin in a shared asset bucket
 *     (`pb:assets:<schemaVersion>`) under a content hash of the URI itself;
 *   - the stored draft / snapshot keeps a tiny placeholder
 *     (`pb:asset:<hash>`), so 20 snapshots of a layout that embeds the same
 *     600 KB logo cost one 600 KB entry, not twenty.
 *
 * CONTENT ADDRESSING. The hash is FNV-1a 64-bit (via BigInt) over the URI text:
 * deterministic, synchronous, dependency-free. It is NOT cryptographic — its job
 * is stable dedup and collision resistance for data URIs, not security; the
 * actual bytes never travel anywhere a `hashAssetUri` output could authenticate.
 *
 * WHICH STRINGS ARE HOISTED. Only well-formed image data URIs:
 * `data:image/(png|jpeg|jpg|webp|svg+xml);…`. A legacy file path or any other
 * string is left untouched. A placeholder whose hash is missing from the bucket
 * (bucket evicted/corrupt, or the hash was never stored) deserializes as itself
 * — the widget renders its initials chip, exactly as it does for an empty logo,
 * rather than crashing.
 *
 * The bucket never garbage-collects in this phase: a hash present in the bucket
 * but no longer referenced harmless occupies at most its own bytes, and eviction
 * of a still-referenced asset would silently damage older snapshots. Documented
 * in RUNNING.md and BUILDER_HANDOFF.md.
 */

import { DOCUMENT_SCHEMA_VERSION } from '../contract/schemaVersion';
import { safeRead, safeWrite, type StorageWriteResult } from './storage';

const ASSETS_PREFIX = 'pb:assets';
/** marker prefix in stored documents; `pb:asset:<64-bit-hex>`. */
export const ASSET_PLACEHOLDER_PREFIX = 'pb:asset:';

/** Image data URIs this module hoists. Looser than `isImageDataUri` on purpose: it
 *  also covers non-base64 svg payloads; anything else stays inline. */
const IMAGE_DATA_URI_RE = /^data:image\/(?:png|jpeg|jpg|webp|svg\+xml);/;

export function assetBucketKey(schemaVersion: number): string {
  return `${ASSETS_PREFIX}:${schemaVersion}`;
}

/** FNV-1a 64-bit over the UTF-16 code units, hex-encoded. Deterministic + sync. */
export function contentHash(value: string): string {
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= BigInt(value.charCodeAt(i));
    hash = (hash * prime) & mask;
  }
  return hash.toString(16).padStart(16, '0');
}

export interface AssetRef {
  readonly hash: string;
  readonly uri: string;
}

export interface AssetsBucket {
  readonly schemaVersion: number;
  /** hash -> image data URI */
  readonly assets: Readonly<Record<string, string>>;
}

function emptyAssets(): AssetsBucket {
  return { schemaVersion: DOCUMENT_SCHEMA_VERSION, assets: {} };
}

/** Read the shared asset bucket. Corrupt/missing reads as empty. */
export function readAssetBucket(): AssetsBucket {
  const raw = safeRead(assetBucketKey(DOCUMENT_SCHEMA_VERSION));
  if (raw === null) return emptyAssets();
  try {
    const parsed = JSON.parse(raw) as Partial<AssetsBucket>;
    if (typeof parsed?.assets !== 'object' || parsed.assets === null) return emptyAssets();
    const entries = Object.entries(parsed.assets).filter(
      ([hash, uri]) => typeof hash === 'string' && typeof uri === 'string' && uri.length > 0,
    );
    return { schemaVersion: parsed.schemaVersion ?? DOCUMENT_SCHEMA_VERSION, assets: Object.fromEntries(entries) };
  } catch {
    return emptyAssets();
  }
}

export function readAsset(hash: string): string | undefined {
  return readAssetBucket().assets[hash];
}

/**
 * Append the URIs that are not already in the bucket. Returns the count of NEW
 * entries and the write outcome (ok/error) — a quota failure leaves the bucket
 * untouched, so the caller can evict and retry.
 */
export function persistAssetRefs(refs: ReadonlyArray<AssetRef>): { written: number; result: StorageWriteResult } {
  const bucket = readAssetBucket();
  const next = { ...bucket.assets };
  let written = 0;
  for (const ref of refs) {
    if (!(ref.hash in next)) {
      next[ref.hash] = ref.uri;
      written += 1;
    }
  }
  if (written === 0) return { written: 0, result: { status: 'ok' } };
  const write = safeWrite(
    assetBucketKey(DOCUMENT_SCHEMA_VERSION),
    JSON.stringify({ schemaVersion: DOCUMENT_SCHEMA_VERSION, assets: next }),
  );
  if (write.status === 'error') return { written: 0, result: write };
  return { written, result: { status: 'ok' } };
}

/**
 * Deep-walk a document and rewrite every image data URI to `pb:asset:<hash>`.
 * The walker never mutates the input (a fresh clone is returned).
 */
export function withAssetRefs(document: unknown): { replaced: unknown; assets: readonly AssetRef[] } {
  const assets: AssetRef[] = [];
  const seen = new Map<string, string>();
  const rewrite = (node: unknown): unknown => {
    if (typeof node === 'string') {
      if (!IMAGE_DATA_URI_RE.test(node)) return node;
      let hash = seen.get(node);
      if (hash === undefined) {
        hash = contentHash(node);
        seen.set(node, hash);
        assets.push({ hash, uri: node });
      }
      return `${ASSET_PLACEHOLDER_PREFIX}${hash}`;
    }
    if (Array.isArray(node)) return node.map(rewrite);
    if (typeof node === 'object' && node !== null) {
      const out: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
        out[key] = rewrite(value);
      }
      return out;
    }
    return node;
  };
  return { replaced: rewrite(document), assets };
}

/**
 * Parse stored JSON and re-expand `pb:asset:<hash>` placeholders back into the
 * URIs from the bucket. Unknown hashes stay as placeholders (renders as chip).
 * Never throws: malformed JSON returns `undefined`, which callers treat as
 * "absent/corrupt" exactly like today.
 */
export function deserializeWithAssets(json: string): unknown | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return undefined;
  }
  const expand = (node: unknown): unknown => {
    if (typeof node === 'string') {
      if (!node.startsWith(ASSET_PLACEHOLDER_PREFIX)) return node;
      const hash = node.slice(ASSET_PLACEHOLDER_PREFIX.length);
      return readAsset(hash) ?? node;
    }
    if (Array.isArray(node)) return node.map(expand);
    if (typeof node === 'object' && node !== null) {
      const out: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
        out[key] = expand(value);
      }
      return out;
    }
    return node;
  };
  return expand(parsed);
}