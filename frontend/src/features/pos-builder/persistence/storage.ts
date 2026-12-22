/**
 * localStorage plumbing for the builder's persistence layer.
 *
 * All keys are namespaced by SCHEMA VERSION then PROJECT, so a v2 draft can
 * never be read as a v1 draft and two clients' data can never collide. The
 * portal already owns the project key (license/client id); the builder never
 * invents one, so "projectKey -> configuration" stays owned by the legacy layer
 * and this module only ever mirrors a config the page already has.
 *
 * Byte accounting uses `new Blob([...]).size` instead of `string.length`
 * because a stored logo is a base64 data URI: `string.length` counts UTF-16
 * code units, which overestimates the filesystem bytes a draft really takes.
 *
 * Every write is defensive. A browser in private mode, or an origin at its
 * quota, must not crash the builder session — the caller can only tell the
 * user and keep working from memory.
 */

const DRAFT_PREFIX = 'pb:draft';
const HISTORY_PREFIX = 'pb:history';

/** Storage key for the live draft of one project at one schema version. */
export function draftStorageKey(projectKey: string, schemaVersion: number): string {
  return `${DRAFT_PREFIX}:${schemaVersion}:${projectKey}`;
}

/** Storage key for the published-history list of one project. */
export function historyStorageKey(projectKey: string, schemaVersion: number): string {
  return `${HISTORY_PREFIX}:${schemaVersion}:${projectKey}`;
}

/** UTF-8 byte size of a string. Falls back to code-unit length without Blob. */
export function utf8Bytes(value: string): number {
  if (typeof Blob === 'undefined') return value.length;
  try {
    return new Blob([value]).size;
  } catch {
    return value.length;
  }
}

export type StorageWriteResult =
  | { readonly status: 'ok' }
  | { readonly status: 'error'; readonly reason: 'quota' | 'private-mode' };

export function safeWrite(key: string, value: string): StorageWriteResult {
  try {
    window.localStorage.setItem(key, value);
    return { status: 'ok' };
  } catch (err) {
    const reason =
      err instanceof DOMException && err.name === 'QuotaExceededError' ? 'quota' : 'private-mode';
    return { status: 'error', reason };
  }
}

export function safeRemove(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // A failed removal is a failed cleanup, not a crash. The data just stays.
  }
}

export function safeRead(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}