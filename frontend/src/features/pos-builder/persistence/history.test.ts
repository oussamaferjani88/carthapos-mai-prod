import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DOCUMENT_SCHEMA_VERSION } from '../contract/schemaVersion';
import {
  deleteHistorySnapshot,
  HISTORY_MAX_BYTES,
  HISTORY_MAX_ENTRIES,
  listHistory,
  pushHistorySnapshot,
} from './history';
import { historyStorageKey } from './storage';

const docFor = (n: number): Record<string, unknown> => ({
  schemaVersion: DOCUMENT_SCHEMA_VERSION,
  marker: n,
  tokens: {},
  pages: [],
  activePageId: 'page-1',
  defaultBreakpoint: 'desktop',
});

const blobDoc = (bytes: number): unknown => ({
  schemaVersion: DOCUMENT_SCHEMA_VERSION,
  blob: 'x'.repeat(bytes),
});

function pushAt(projectKey: string, document: unknown, publishedAt: number, now: number) {
  return pushHistorySnapshot(projectKey, document, publishedAt, now);
}

describe('pushHistorySnapshot / listHistory', () => {
  beforeEach(() => window.localStorage.clear());

  it('appends newest last and reads them back in order', () => {
    const first = pushAt('proj-a', docFor(1), 1000, 1_000_000);
    const second = pushAt('proj-a', docFor(2), 2000, 2_000_000);
    expect(first.status).toBe('ok');
    expect(second.status).toBe('ok');
    const { entries, schemaVersion } = listHistory('proj-a');
    expect(schemaVersion).toBe(DOCUMENT_SCHEMA_VERSION);
    expect(entries.map((entry) => entry.publishedAt)).toEqual([1000, 2000]);
    expect(entries[0]?.id).toMatch(/^[0-9a-z]+-[0-9a-z]+$/);
    expect(entries[0]?.id).not.toBe(entries[1]?.id);
    expect(entries[0]?.document).toEqual(docFor(1));
  });

  it('keeps projects apart', () => {
    pushAt('proj-a', docFor(1), 1, 1);
    expect(listHistory('proj-b').entries).toEqual([]);
  });

  it('enforces the entry cap by evicting the oldest', () => {
    for (let i = 0; i < HISTORY_MAX_ENTRIES + 5; i += 1) {
      pushAt('proj-a', docFor(i), i, i);
    }
    const last = pushAt('proj-a', docFor(99), 99, 99);
    expect(last.status).toBe('ok');
    const { entries } = listHistory('proj-a');
    expect(entries).toHaveLength(HISTORY_MAX_ENTRIES);
    // 25 pushes leave markers 5..24; the final push evicts the oldest (marker 5).
    const markers = entries.map((entry) => (entry.document as { marker: number }).marker);
    expect(markers).toEqual([...Array.from({ length: 19 }, (_, i) => i + 6), 99]);
    expect(last.status === 'ok' && last.evictedCount).toBe(1);
  });

  it('evicts oldest snapshots until the byte cap fits', () => {
    // Roughly 1 MB each: 20 comfortably exceed the 6 MB cap, so the byte cap
    // (not the entry cap) must shed the oldest.
    for (let i = 0; i < 20; i += 1) {
      pushAt('proj-a', blobDoc(1024 * 1024), i, i);
    }
    const { entries, totalBytes } = listHistory('proj-a');
    expect(entries.length).toBeGreaterThan(1);
    expect(totalBytes).toBeLessThanOrEqual(HISTORY_MAX_BYTES);
  });

  it('refuses a document whose placeholder form exceeds the byte cap', () => {
    // Bigger than the 6 MB cap even WITHOUT any asset-hoisting benefit (a text
    // blob has no data URIs). The push is refused as too-large and nothing is
    // stored; the candidate still lets the provider restore it from memory.
    const push = pushAt('proj-a', blobDoc(HISTORY_MAX_BYTES + 64), 1, 1);
    expect(push.status).toBe('error');
    if (push.status === 'error') {
      expect(push.reason).toBe('too-large');
      expect(push.candidate.map((entry) => entry.publishedAt)).toEqual([1]);
    }
    expect(listHistory('proj-a').entries).toHaveLength(0);
  });

  it('surfaces a storage write failure as an error outcome with the in-memory candidate', () => {
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    try {
      const push = pushAt('proj-a', docFor(1), 1, 1);
      expect(push.status).toBe('error');
      if (push.status === 'error') {
        expect(push.reason).toBe('quota');
        expect(push.candidate.map((entry) => entry.publishedAt)).toEqual([1]);
      }
      expect(listHistory('proj-a').entries).toEqual([]);
    } finally {
      spy.mockRestore();
    }
  });

  it('reads corrupt or missing storage as empty', () => {
    expect(listHistory('proj-a').entries).toEqual([]);
    window.localStorage.setItem(historyStorageKey('proj-a', DOCUMENT_SCHEMA_VERSION), '{broken');
    expect(listHistory('proj-a').entries).toEqual([]);
  });

  it('filters malformed entries out of an otherwise valid list', () => {
    window.localStorage.setItem(
      historyStorageKey('proj-a', DOCUMENT_SCHEMA_VERSION),
      JSON.stringify({
        schemaVersion: DOCUMENT_SCHEMA_VERSION,
        entries: [
          { id: 'good', publishedAt: 1, label: '', bytes: 1, document: {} },
          { id: 'bad-doc', publishedAt: 2, label: '', bytes: 1, document: null },
          { id: 'bad-shape', label: '', bytes: 1, document: {} },
          'junk',
        ],
      }),
    );
    expect(listHistory('proj-a').entries.map((entry) => entry.id)).toEqual(['good']);
  });
});

describe('deleteHistorySnapshot', () => {
  beforeEach(() => window.localStorage.clear());

  it('removes the named snapshot and reports how many were dropped', () => {
    pushAt('proj-a', docFor(1), 1, 1);
    pushAt('proj-a', docFor(2), 2, 2);
    const { entries, evictedCount } = deleteHistorySnapshot('proj-a', `${(1).toString(36)}-${(1).toString(36)}`);
    expect(evictedCount).toBe(1);
    expect(entries.map((entry) => entry.publishedAt)).toEqual([2]);
    expect(listHistory('proj-a').entries.map((entry) => entry.publishedAt)).toEqual([2]);
  });
});

const LOGO_URI = 'data:image/png;base64,aaaa';

function allStored(): string {
  return Object.keys(window.localStorage)
    .map((key) => window.localStorage.getItem(key) ?? '')
    .join('\n');
}

describe('asset-once history hoisting', () => {
  beforeEach(() => window.localStorage.clear());

  it('stores one logical snapshot, re-expands its logo on read, and keeps the URI out of snapshots', () => {
    const logoDoc = { ...docFor(1), logo: LOGO_URI };
    const push = pushAt('proj-a', logoDoc, 1, 1);
    expect(push.status).toBe('ok');

    // Snapshots persist a placeholder, so the raw URI exists at most ONCE in
    // an origin other than the asset bucket placeholder text.
    const stored = allStored();
    expect(stored.split(LOGO_URI)).toHaveLength(2); // once in the asset bucket

    const restored = listHistory('proj-a').entries[0]?.document as { logo: string };
    expect(restored.logo).toBe(LOGO_URI);
    // The snapshot record itself carries a placeholder, not the URI.
    const storedList = window.localStorage.getItem(historyStorageKey('proj-a', DOCUMENT_SCHEMA_VERSION)) ?? '';
    expect(storedList).not.toContain(LOGO_URI);
  });

  it('keeps two snapshots sharing one logo at ONE bucket entry', () => {
    const shared = { ...docFor(1), logo: LOGO_URI };
    pushAt('proj-a', shared, 1, 1);
    pushAt('proj-a', { ...shared, marker: 2 }, 2, 2);

    const stored = allStored();
    expect(stored.split(LOGO_URI)).toHaveLength(2); // exactly once, shared

    const entries = listHistory('proj-a').entries;
    expect(entries).toHaveLength(2);
    for (const entry of entries) {
      expect((entry.document as { logo: string }).logo).toBe(LOGO_URI);
    }
  });

  it('distinguishes two distinct logos as two bucket entries', () => {
    const other = 'data:image/webp;base64,bbbb';
    pushAt('proj-a', { ...docFor(1), logo: LOGO_URI }, 1, 1);
    pushAt('proj-a', { ...docFor(2), logo: other }, 2, 2);
    const stored = allStored();
    expect(stored.split(LOGO_URI)).toHaveLength(2);
    expect(stored.split(other)).toHaveLength(2);
  });

  it('keeps a placeholder that survived bucket loss instead of crashing', () => {
    pushAt('proj-a', { ...docFor(1), logo: LOGO_URI }, 1, 1);
    // Simulate an evicted/pruned asset bucket.
    for (const key of Object.keys(window.localStorage)) {
      if (key.startsWith('pb:assets:')) window.localStorage.removeItem(key);
    }
    const restoredDoc = listHistory('proj-a').entries[0]?.document as { logo: string };
    expect(restoredDoc.logo).toMatch(/^pb:asset:/);
  });

  it('evicts the OLDEST snapshot on a quota write and retries to a success', () => {
    // Two pre-existing snapshots, then a quota-limited setItem which fails the
    // FIRST history write but succeeds once the oldest is evicted.
    pushAt('proj-a', docFor(1), 1, 1);
    pushAt('proj-a', docFor(2), 2, 2);

    const originalSetItem = Storage.prototype.setItem;
    let calls = 0;
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
      if (key.startsWith('pb:history:') && calls++ === 0) {
        throw new DOMException('full', 'QuotaExceededError');
      }
      return originalSetItem.call(this, key, value);
    });
    try {
      const push = pushAt('proj-a', docFor(3), 3, 3);
      expect(push.status).toBe('ok');
      if (push.status === 'ok') {
        expect(push.evictedCount).toBeGreaterThanOrEqual(1);
        expect(push.entries.map((entry) => entry.publishedAt)).toEqual([2, 3]);
      }
      expect(listHistory('proj-a').entries.map((entry) => entry.publishedAt)).toEqual([2, 3]);
    } finally {
      spy.mockRestore();
    }
  });
});