import { describe, expect, it } from 'vitest';

import {
  ALLOWED_LOGO_MIME,
  brandLogoFromBytes,
  businessInitials,
  isImageDataUri,
  lighterLogo,
  logoMimeLabel,
  MAX_BRAND_LOGO_BYTES,
} from './brandUpload';

/**
 * Hostile-input coverage for the logo pipe. The guarantees being pinned:
 *
 *  - a logo gets into a document ONLY as an `data:image/*;base64,…` URI (or
 *    nothing), so `javascript:` / `url()` payloads have no vector;
 *  - the declared MIME must be in the allowlist AND backed by magic bytes, so a
 *    renamed HTML file cannot ride in as an image;
 *  - size is capped so one upload cannot bloat the serialized document.
 */

const PNG_HEADER = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00);
const JPEG_HEADER = Uint8Array.of(0xff, 0xd8, 0xff, 0xe0, 0x00);
const WEBP_HEADER = Uint8Array.of(0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50);
const SVG_SOURCE = '<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>';

const input = (bytes: Uint8Array, type: string, name = 'logo.bin') => ({
  name,
  type,
  bytes,
});

describe('brandLogoFromBytes accepts real formats', () => {
  it('png', () => {
    const result = brandLogoFromBytes(input(PNG_HEADER, 'image/png', 'a.png'));
    expect(result.status).toBe('ok');
    if (result.status === 'ok') {
      expect(result.dataUri.startsWith('data:image/png;base64,')).toBe(true);
      expect(result.bytes).toBe(PNG_HEADER.length);
      expect(result.name).toBe('a.png');
    }
  });

  it('jpeg', () => {
    const result = brandLogoFromBytes(input(JPEG_HEADER, 'image/jpeg'));
    expect(result.status === 'ok' && result.dataUri.startsWith('data:image/jpeg;base64,')).toBe(true);
  });

  it('webp (RIFF/WEBP framing)', () => {
    const result = brandLogoFromBytes(input(WEBP_HEADER, 'image/webp'));
    expect(result.status === 'ok' && result.dataUri.startsWith('data:image/webp;base64,')).toBe(true);
  });

  it('svg as declared XML + svg root', () => {
    const bytes = new TextEncoder().encode(SVG_SOURCE);
    const result = brandLogoFromBytes(input(bytes, 'image/svg+xml'));
    expect(result.status === 'ok' && result.dataUri.startsWith('data:image/svg+xml;base64,')).toBe(true);
  });

  it('svg with a bare `<svg` root and leading whitespace', () => {
    const bytes = new TextEncoder().encode('  \n<svg xmlns="http://www.w3.org/2000/svg"/>');
    expect(brandLogoFromBytes(input(bytes, 'image/svg+xml')).status).toBe('ok');
  });

  it('round-trips the embedded payload exactly', () => {
    const result = brandLogoFromBytes(input(PNG_HEADER, 'image/png'));
    if (result.status !== 'ok') throw new Error('fixture must parse');
    const payload = result.dataUri.split(',')[1]!;
    const decoded: number[] = [];
    // Node ships Buffer; the browser path is exercised column-wise by the
    // regex/URI tests above, so this decode is a faithful check of toBase64.
    for (const byte of Buffer.from(payload, 'base64')) decoded.push(byte);
    expect(Uint8Array.from(decoded)).toEqual(PNG_HEADER);
  });
});

describe('brandLogoFromBytes refuses hostile input', () => {
  it('empty', () => {
    const result = brandLogoFromBytes(input(new Uint8Array(0), 'image/png'));
    expect(result.status).toBe('error');
    if (result.status === 'error') expect(result.error).toBe('empty');
  });

  it('oversized (drops the file, not the session)', () => {
    const big = new Uint8Array(MAX_BRAND_LOGO_BYTES + 1).fill(0x89);
    big[1] = 0x50; big[2] = 0x4e; big[3] = 0x47;
    const result = brandLogoFromBytes(input(big, 'image/png'));
    expect(result.status).toBe('error');
    if (result.status === 'error') expect(result.error).toBe('size');
  });

  it.each([
    ['gif', 'image/gif'],
    ['html', 'text/html'],
    ['javascript intent', 'text/javascript'],
    ['octet stream rename', 'application/octet-stream'],
    ['empty declared type', ''],
  ] as const)('disallowed type: %s', (_label, type) => {
    const result = brandLogoFromBytes(input(PNG_HEADER, type));
    expect(result.status).toBe('error');
    if (result.status === 'error') expect(result.error).toBe('type');
  });

  it('mislabeled: HTML file renamed to .png (magic bytes lie)', () => {
    const html = new TextEncoder().encode('<!DOCTYPE html><html><script>alert(1)</script></html>');
    const result = brandLogoFromBytes(input(html, 'image/png'));
    expect(result.status).toBe('error');
    if (result.status === 'error') expect(result.error).toBe('header');
  });

  it('mislabeled: png bytes declared as jpeg', () => {
    const result = brandLogoFromBytes(input(PNG_HEADER, 'image/jpeg'));
    expect(result.status).toBe('error');
    if (result.status === 'error') expect(result.error).toBe('header');
  });

  it('svg that is really an HTML document cannot ride the svg type', () => {
    const doctypeHtml = new TextEncoder().encode(
      '<!DOCTYPE html><html><body><svg onload="alert(1)"/></body></html>',
    );
    const result = brandLogoFromBytes(input(doctypeHtml, 'image/svg+xml'));
    expect(result.status).toBe('error');
    if (result.status === 'error') expect(result.error).toBe('header');
  });

  it('svg with leading whitespace inside the sniff window still passes', () => {
    const padded = new TextEncoder().encode(
      `${' '.repeat(2048)}<svg xmlns="http://www.w3.org/2000/svg"/>`,
    );
    expect(brandLogoFromBytes(input(padded, 'image/svg+xml')).status).toBe('ok');
  });

  it('svg that buries `<svg` past the sniff window is rejected', () => {
    // Content-dominated file: the header check must not be tricked by a
    // deeply-indented HTML body that later contains an inline <svg>.
    const buried = new TextEncoder().encode(
      `${' '.repeat(8192)}<svg xmlns="http://www.w3.org/2000/svg"/>`,
    );
    const result = brandLogoFromBytes(input(buried, 'image/svg+xml'));
    expect(result.status).toBe('error');
    if (result.status === 'error') expect(result.error).toBe('header');
  });
});

describe('isImageDataUri', () => {
  const png = brandLogoFromBytes(input(PNG_HEADER, 'image/png'));
  it('accepts a data URI produced by this module', () => {
    if (png.status !== 'ok') throw new Error('fixture must parse');
    expect(isImageDataUri(png.dataUri)).toBe(true);
  });

  it.each([
    'javascript:alert(1)',
    'data:text/html;base64,PHNjcmlwdD4=',
    'data:text/plain;base64,abc',
    'data:image/png;base64,<not-base64>',
    'data:image/png,%%%',
    'http://evil.example.com/logo.png',
    'data:image/svg+xml;utf8,<svg/>',
    '   data:image/png;base64,AAAA',
  ] as const)('rejects %s', (value) => {
    expect(isImageDataUri(value)).toBe(false);
  });
});

describe('logoMimeLabel', () => {
  it.each([
    ['image/png', 'png'],
    ['image/jpeg', 'jpeg'],
    ['image/webp', 'webp'],
    ['image/svg+xml', 'svg'],
  ] as const)('%s -> %s', (mime, label) => {
    expect(logoMimeLabel(mime)).toBe(label);
  });
});

describe('businessInitials', () => {
  it.each([
    ['Chez Amine', 'CA'],
    ['monoprix', 'M'],
    ['Le Grand Café du Lac', 'LG'],
    ['éclair Café', 'ÉC'],
    ['  Café  du   Port ', 'CD'],
    ['', 'CP'],
    ['   ', 'CP'],
  ] as const)('%j -> %j', (name, expected) => {
    expect(businessInitials(name)).toBe(expected);
  });

  it('honours a custom fallback', () => {
    expect(businessInitials('   ', 'CT')).toBe('CT');
  });
});

describe('ALLOWED_LOGO_MIME / max size pins', () => {
  it('allowlist is the documented four', () => {
    expect(ALLOWED_LOGO_MIME).toEqual([
      'image/png',
      'image/jpeg',
      'image/webp',
      'image/svg+xml',
    ]);
  });

  it('cap is 600 KB', () => {
    expect(MAX_BRAND_LOGO_BYTES).toBe(600_000);
  });
});
describe('lighterLogo', () => {
  it('leaves drawings, light files and what the browser cannot draw as they are', async () => {
    const file = (type: string, size: number) => new File([new Uint8Array(size)], 'logo', { type });
    for (const logo of [file('image/svg+xml', 300_000), file('image/png', 1000), file('text/html', 300_000), file('image/png', 300_000)]) {
      expect(await lighterLogo(logo)).toBe(logo);
    }
  });
});
