/**
 * Brand logo ingest for the Brand panel and the LogoImage widget.
 *
 * The builder NEVER fetches a client's assets and NEVER inlines SVG markup: a
 * logo travels as an IMAGE DATA URI produced here, validated twice (declared
 * MIME inside the allowlist AND magic bytes), and rendered by `LogoImage` as
 * `<img>`, which cannot execute markup the way an HTML-embedded SVG could.
 * `url(javascript:…)` and friends can never reach a stylesheet because the
 * value is a `data:image/…` URI or nothing at all.
 *
 * The panel reports errors by CODE (an i18n string, see `panels.brand.errors`),
 * so a hostile upload becomes a readable message instead of an exception.
 *
 * DISCRIMINANT (contract/parse.ts, phase 1): `status: 'ok' | 'error'` string
 * literal, never a boolean — the app-wide `tsconfig.app.json` runs with
 * `strictNullChecks: false`, where `true | false` does not discriminate and
 * `if (result.ok)` leaves the union un-narrowed. A string discriminant narrows
 * correctly under both configs.
 */

/** The four raster/vector formats clients can legitimately hand over. */
export const ALLOWED_LOGO_MIME = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/svg+xml',
] as const;

export type AllowedLogoMime = (typeof ALLOWED_LOGO_MIME)[number];

/** 600 KB keeps one data-URI token from bloating a serialized document. */
export const MAX_BRAND_LOGO_BYTES = 600_000;

/** 600 KB keeps one data-URI token from bloating a serialized document. */
export type BrandLogoErrorCode = 'empty' | 'type' | 'size' | 'header';

export type BrandLogoResult =
  | {
      readonly status: 'ok';
      readonly mime: AllowedLogoMime;
      readonly dataUri: string;
      readonly bytes: number;
      readonly name: string;
    }
  | { readonly status: 'error'; readonly error: BrandLogoErrorCode };

const LOOKS_LIKE_SVG = /^\s*(?:<\?xml[\s\S]*?<svg|<svg|<!DOCTYPE\s+svg)/i;

function sniff(bytes: Uint8Array, declared: string): boolean {
  const has = (bytesStart: readonly number[]): boolean =>
    bytesStart.every((byte, index) => bytes[index] === byte);

  if (declared === 'image/png') return has([0x89, 0x50, 0x4e, 0x47]);
  if (declared === 'image/jpeg') return has([0xff, 0xd8, 0xff]);
  if (declared === 'image/webp') {
    // "RIFF" .... "WEBP"
    const ascii = (offset: number, expected: readonly number[]): boolean =>
      expected.every((char, index) => bytes[offset + index] === char);
    return ascii(0, [0x52, 0x49, 0x46, 0x46]) && ascii(8, [0x57, 0x45, 0x42, 0x50]);
  }
  // SVG is text; a 4 KB header window is plenty — whitespace/doctype/schema
  // declarations still show, while a body-dominated payload cannot fake a pass
  // by burying `<svg` deep in the file.
  if (declared === 'image/svg+xml') {
    const head = new TextDecoder('utf-8', { fatal: false }).decode(bytes.subarray(0, 4096));
    return LOOKS_LIKE_SVG.test(head);
  }
  return false;
}

const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function toBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i]!;
    const b = bytes[i + 1];
    const c = bytes[i + 2];
    out += BASE64[a >> 2];
    out += BASE64[((a & 3) << 4) | (b === undefined ? 0 : b >> 4)];
    out += b === undefined ? '=' : BASE64[((b & 15) << 2) | (c === undefined ? 0 : c >> 6)];
    out += c === undefined ? '=' : BASE64[c & 63];
  }
  return out;
}

/**
 * Validates a logo upload and, when acceptable, turns it into an image data
 * URI. Errors are ordered so the most actionable message wins: nothing → size →
 * not-an-image. A mislabeled file (e.g. `text/html` renamed to `.png`) is
 * caught by the magic-byte step.
 */
export function brandLogoFromBytes(input: {
  readonly name: string;
  readonly type: string;
  readonly bytes: Uint8Array;
}): BrandLogoResult {
  if (input.bytes.length === 0) return { status: 'error', error: 'empty' };
  if (input.bytes.length > MAX_BRAND_LOGO_BYTES) return { status: 'error', error: 'size' };

  const mime = (ALLOWED_LOGO_MIME as readonly string[]).includes(input.type)
    ? (input.type as AllowedLogoMime)
    : null;
  if (!mime) return { status: 'error', error: 'type' };
  if (!sniff(input.bytes, mime)) return { status: 'error', error: 'header' };

  return {
    status: 'ok',
    mime,
    dataUri: `data:${mime};base64,${toBase64(input.bytes)}`,
    bytes: input.bytes.length,
    name: input.name,
  };
}

/**
 * Reads a dropped/picked file into a `Uint8Array`. Browser FileReader, so it
 * works in Electron, jsdom tests and every evergreen browser without relying on
 * `Blob.arrayBuffer` support.
 */
export function readFileBytes(file: Blob): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onabort = () => reject(new Error('read aborted'));
    reader.onerror = () => reject(reader.error ?? new Error('read failed'));
    reader.onload = () => {
      const result = reader.result;
      resolve(result instanceof ArrayBuffer ? new Uint8Array(result) : new Uint8Array());
    };
    reader.readAsArrayBuffer(file);
  });
}

/** A logo is shown at 200 px at most, and printed at 384: twice that is plenty. */
export const LOGO_MAX_SIDE = 512;
/** A picture lighter than this is kept as it is. */
const LOGO_LIGHT_BYTES = 120_000;

/**
 * A photo straight from a phone is made smaller instead of being refused or travelling whole
 * with every copy of the design. Drawings (SVG), light files and anything the browser cannot
 * draw come back untouched: `brandLogoFromBytes` stays the judge.
 */
export async function lighterLogo(file: File): Promise<Blob> {
  if (file.type === 'image/svg+xml' || !(ALLOWED_LOGO_MIME as readonly string[]).includes(file.type)) return file;
  if (file.size <= LOGO_LIGHT_BYTES || typeof createImageBitmap !== 'function') return file;
  try {
    const picture = await createImageBitmap(file);
    const scale = Math.min(1, LOGO_MAX_SIDE / Math.max(picture.width, picture.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(picture.width * scale));
    canvas.height = Math.max(1, Math.round(picture.height * scale));
    const pen = canvas.getContext('2d');
    if (!pen) return file;
    pen.imageSmoothingQuality = 'high';
    pen.drawImage(picture, 0, 0, canvas.width, canvas.height);
    picture.close();
    const smaller = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.92));
    return smaller && smaller.size < file.size ? smaller : file;
  } catch {
    return file;
  }
}

/** True only for a well-formed IMAGE data URI. Anything else renders as a chip. */
export function isImageDataUri(value: string): boolean {
  return /^data:image\/(?:png|jpeg|jpg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(value);
}

/** `image/png` -> `png`, for the panel's "accepted: png, jpg, webp, svg". */
export function logoMimeLabel(mime: string): string {
  return mime.replace('image/', '').replace('svg+xml', 'svg');
}

/**
 * The LogoImage initials chip: up to two initials from the first two words of
 * the business name ("Chez Amine" -> "CA", "Monoprix" -> "M"), uppercased.
 * Falls back for a blank or whitespace-only name.
 */
export function businessInitials(name: string, fallback = 'CP'): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.slice(0, 1))
    .join('')
    .slice(0, 2)
    .toUpperCase();
  return words || fallback;
}