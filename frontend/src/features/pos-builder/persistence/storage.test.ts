import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  draftStorageKey,
  historyStorageKey,
  safeRead,
  safeRemove,
  safeWrite,
  utf8Bytes,
} from './storage';

describe('storage keys', () => {
  it('namespaces draft and history by schema version then project', () => {
    expect(draftStorageKey('proj-a', 1)).toBe('pb:draft:1:proj-a');
    expect(draftStorageKey('proj-b', 2)).toBe('pb:draft:2:proj-b');
    expect(historyStorageKey('proj-a', 1)).toBe('pb:history:1:proj-a');
  });

  it('never collides across projects, schema versions, or draft vs history', () => {
    const keys = [
      draftStorageKey('proj-a', 1),
      draftStorageKey('proj-b', 1),
      draftStorageKey('proj-a', 2),
      historyStorageKey('proj-a', 1),
    ];
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe('utf8Bytes', () => {
  it('counts UTF-8 bytes, not UTF-16 code units', () => {
    expect(utf8Bytes('abc')).toBe(3);
    expect(utf8Bytes('é')).toBe(2);
    expect(utf8Bytes('😀')).toBe(4);
  });
});

describe('safeWrite / safeRead / safeRemove', () => {
  beforeEach(() => window.localStorage.clear());

  it('round-trips a value', () => {
    expect(safeWrite('k', 'v')).toEqual({ status: 'ok' });
    expect(safeRead('k')).toBe('v');
  });

  it('maps a quota error to the quota reason', () => {
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    try {
      expect(safeWrite('k', 'v')).toEqual({ status: 'error', reason: 'quota' });
    } finally {
      spy.mockRestore();
    }
  });

  it('maps any other write failure to private-mode', () => {
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    try {
      expect(safeWrite('k', 'v')).toEqual({ status: 'error', reason: 'private-mode' });
    } finally {
      spy.mockRestore();
    }
  });

  it('turns a read failure into null instead of throwing', () => {
    const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });
    try {
      expect(safeRead('k')).toBeNull();
    } finally {
      spy.mockRestore();
    }
  });

  it('swallows a failed removal', () => {
    window.localStorage.setItem('k', 'v');
    const spy = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('denied');
    });
    try {
      expect(() => safeRemove('k')).not.toThrow();
    } finally {
      spy.mockRestore();
    }
  });

  it('removes a key', () => {
    window.localStorage.setItem('k', 'v');
    safeRemove('k');
    expect(window.localStorage.getItem('k')).toBeNull();
  });
});