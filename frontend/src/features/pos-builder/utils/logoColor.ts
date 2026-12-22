/**
 * "Use my logo's colour": the dominant colour of a logo, ignoring white, greys
 * (black included) and transparent pixels.
 *
 * `dominantColor` is PURE: it takes RGBA bytes (what `getImageData` returns) and
 * gives back a `#RRGGBB` or `null`. The canvas sampling lives in
 * `sampleLogoPixels`, so the decision is unit-tested on hand-built fixtures and
 * jsdom never needs a canvas.
 *
 * How: every opaque, saturated pixel is dropped into a coarse colour bucket
 * (4 bits per channel); the fullest bucket wins and its members are averaged so
 * the result is a real colour of the logo rather than a bucket corner. "No clear
 * colour" means too few saturated pixels, or a winning bucket that is too small a
 * share of them (a rainbow logo has no single brand colour).
 */

/** Below this alpha a pixel is background, not logo. */
const MIN_ALPHA = 128;
/** Chroma (max - min channel) below this is a grey, white or black. */
const MIN_CHROMA = 40;
/** At least this share of opaque pixels must be colourful at all. */
const MIN_COLOURFUL_SHARE = 0.02;
/** The winning bucket must hold at least this share of the colourful pixels. */
const MIN_WINNER_SHARE = 0.2;
/** And never fewer than this many pixels, so a few stray anti-aliased edges cannot win. */
const MIN_WINNER_PIXELS = 4;

export function dominantColor(rgba: ArrayLike<number>): string | null {
  const buckets = new Map<number, { count: number; r: number; g: number; b: number }>();
  let opaque = 0;
  let colourful = 0;

  for (let index = 0; index + 3 < rgba.length; index += 4) {
    const r = rgba[index]!;
    const g = rgba[index + 1]!;
    const b = rgba[index + 2]!;
    const a = rgba[index + 3]!;
    if (a < MIN_ALPHA) continue;
    opaque += 1;
    const chroma = Math.max(r, g, b) - Math.min(r, g, b);
    if (chroma < MIN_CHROMA) continue;
    colourful += 1;
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const bucket = buckets.get(key);
    if (bucket) {
      bucket.count += 1;
      bucket.r += r;
      bucket.g += g;
      bucket.b += b;
    } else {
      buckets.set(key, { count: 1, r, g, b });
    }
  }

  if (opaque === 0 || colourful / opaque < MIN_COLOURFUL_SHARE) return null;

  let winner: { count: number; r: number; g: number; b: number } | null = null;
  for (const bucket of buckets.values()) {
    if (winner === null || bucket.count > winner.count) winner = bucket;
  }
  if (winner === null || winner.count < MIN_WINNER_PIXELS || winner.count / colourful < MIN_WINNER_SHARE) {
    return null;
  }

  const hex = (sum: number) =>
    Math.round(sum / winner!.count)
      .toString(16)
      .padStart(2, '0')
      .toUpperCase();
  return `#${hex(winner.r)}${hex(winner.g)}${hex(winner.b)}`;
}

/** Longest side the logo is scaled to before sampling: plenty for a dominant colour. */
const SAMPLE_SIZE = 64;

/**
 * Draws an image data URI onto a small canvas and returns its RGBA bytes, or
 * `null` when the browser cannot (no 2D context, a decode failure). Browser only.
 */
export function sampleLogoPixels(dataUri: string): Promise<Uint8ClampedArray | null> {
  return new Promise((resolve) => {
    if (typeof document === 'undefined' || typeof Image === 'undefined') {
      resolve(null);
      return;
    }
    const image = new Image();
    image.onload = () => {
      try {
        const scale = Math.min(1, SAMPLE_SIZE / Math.max(image.naturalWidth || 1, image.naturalHeight || 1));
        const width = Math.max(1, Math.round((image.naturalWidth || SAMPLE_SIZE) * scale));
        const height = Math.max(1, Math.round((image.naturalHeight || SAMPLE_SIZE) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext('2d');
        if (!context) {
          resolve(null);
          return;
        }
        context.drawImage(image, 0, 0, width, height);
        resolve(context.getImageData(0, 0, width, height).data);
      } catch {
        resolve(null);
      }
    };
    image.onerror = () => resolve(null);
    image.src = dataUri;
  });
}
