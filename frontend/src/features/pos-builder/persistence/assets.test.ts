import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DOCUMENT_SCHEMA_VERSION } from '../contract/schemaVersion';
import {
  ASSET_PLACEHOLDER_PREFIX,
  assetBucketKey,
  contentHash,
  deserializeWithAssets,
  persistAssetRefs,
  readAssetBucket,
  withAssetRefs,
} from './assets';

const LOGO_A = 'data:image/png;base64,aaaa';
const LOGO_B = 'data:image/webp;base64,bbbb';

describe('contentHash', () => {
  it('is deterministic and 64-bit hex', () => {
    expect(contentHash(LOGO_A)).toBe(contentHash(LOGO_A));
    expect(contentHash(LOGO_A)).toMatch(/^[0-9a-f]{16}$/);
  });

  it('distinguishes different payloads', () => {
    expect(contentHash(LOGO_A)).not.toBe(contentHash(LOGO_B));
  });
});

describe('withAssetRefs', () => {
  beforeEach(() => window.localStorage.clear());

  it('hoists image data URIs to placeholders and keeps everything else', () => {
    const document = {
      tokens: { logo: LOGO_A },
      pages: [{ id: 'p', widgets: [{ title: 'RESTAURANT', img: LOGO_B }] }],
      plain: 'data:text/plain;base64,x',
      url: 'https://example.com/logo.png',
      nested: { deep: [LOGO_A, 1, null] },
    };
    const { replaced, assets } = withAssetRefs(document);
    expect((replaced as { tokens: { logo: string } }).tokens.logo).toBe(`${ASSET_PLACEHOLDER_PREFIX}${contentHash(LOGO_A)}`);
    expect((replaced as { pages: [{ widgets: [{ img: string }] }] }).pages[0].widgets[0].img).toBe(
      `${ASSET_PLACEHOLDER_PREFIX}${contentHash(LOGO_B)}`,
    );
    expect((replaced as { plain: string }).plain).toBe('data:text/plain;base64,x');
    expect((replaced as { url: string }).url).toBe('https://example.com/logo.png');
    // Dedup: LOGO_A appears twice but is collected once.
    expect(assets.map((asset) => asset.uri)).toEqual([LOGO_A, LOGO_B]);
    // The input is never mutated.
    expect((document.tokens as { logo: string }).logo).toBe(LOGO_A);
  });

  it('does not touch documents without image data URIs', () => {
    const { replaced, assets } = withAssetRefs({ a: 1, b: 'x' });
    expect(replaced).toEqual({ a: 1, b: 'x' });
    expect(assets).toEqual([]);
  });
});

describe('asset bucket', () => {
  beforeEach(() => window.localStorage.clear());

  it('persists and reads one entry per distinct URI', () => {
    const first = persistAssetRefs([{ hash: contentHash(LOGO_A), uri: LOGO_A }]);
    const second = persistAssetRefs([{ hash: contentHash(LOGO_A), uri: LOGO_A }, { hash: contentHash(LOGO_B), uri: LOGO_B }]);
    expect(first).toEqual({ written: 1, result: { status: 'ok' } });
    expect(second).toEqual({ written: 1, result: { status: 'ok' } });
    const bucket = readAssetBucket();
    expect(Object.values(bucket.assets).sort()).toEqual([LOGO_A, LOGO_B].sort());
  });

  it('restores a placeholder from the bucket through deserializeWithAssets', () => {
    persistAssetRefs([{ hash: contentHash(LOGO_A), uri: LOGO_A }]);
    const stored = withAssetRefs({ logo: LOGO_A }).replaced;
    const expanded = deserializeWithAssets(JSON.stringify(stored));
    expect((expanded as { logo: string }).logo).toBe(LOGO_A);
  });

  it('keeps an unknown placeholder as-is instead of crashing', () => {
    const expanded = deserializeWithAssets(JSON.stringify({ logo: `${ASSET_PLACEHOLDER_PREFIX}deadbeef` }));
    expect((expanded as { logo: string }).logo).toBe(`${ASSET_PLACEHOLDER_PREFIX}deadbeef`);
  });

  it('returns undefined for malformed JSON', () => {
    expect(deserializeWithAssets('{broken')).toBeUndefined();
  });

  it('reads a corrupt bucket as empty', () => {
    window.localStorage.setItem(assetBucketKey(DOCUMENT_SCHEMA_VERSION), '{broken');
    expect(readAssetBucket().assets).toEqual({});
    const healthy = persistAssetRefs([{ hash: contentHash(LOGO_A), uri: LOGO_A }]);
    expect(healthy.result.status).toBe('ok');
  });

  it('surfaces a quota failure on the bucket write without a partial write', () => {
    let writeCount = 0;
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
      if (key.startsWith('pb:assets:') && writeCount++ === 0) {
        throw new DOMException('full', 'QuotaExceededError');
      }
      return Storage.prototype.setItem.call(this, key, value);
    });
    try {
      const result = persistAssetRefs([{ hash: contentHash(LOGO_A), uri: LOGO_A }]);
      expect(result.result.status).toBe('error');
      expect(Object.keys(readAssetBucket().assets)).toHaveLength(0);
    } finally {
      spy.mockRestore();
    }
  });
});