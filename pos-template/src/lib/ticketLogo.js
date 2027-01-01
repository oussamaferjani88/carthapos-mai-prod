/** The shop's logo as black dots, the only colour a ticket printer has. */
import { packDots } from './ticketCodes';

const WIDTHS = { small: 150, medium: 230, large: 340 };
const MAX_HEIGHT = 300;
const done = new Map();

const load = (src) => new Promise((resolve) => {
  const image = new Image();
  const timer = setTimeout(() => resolve(null), 3000);
  const end = (value) => { clearTimeout(timer); resolve(value); };
  image.onload = () => end(image);
  image.onerror = () => end(null);
  image.crossOrigin = 'anonymous';
  image.src = src;
});

/** Where the drawing is, without the white or empty paper around it. */
function boxOf(grey, width, height) {
  let [left, top, right, bottom] = [width, height, -1, -1];
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (grey[y * width + x] < 235) { left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y); }
  }
  return right < 0 ? null : { left, top, width: right - left + 1, height: bottom - top + 1 };
}

function greyOf(image, from, width, height) {
  const canvas = document.createElement('canvas');
  Object.assign(canvas, { width, height });
  const pen = canvas.getContext('2d', { willReadFrequently: true });
  if (!pen) return null;
  pen.fillStyle = '#fff';
  pen.fillRect(0, 0, width, height);
  pen.imageSmoothingQuality = 'high';
  pen.drawImage(image, from.left, from.top, from.width, from.height, 0, 0, width, height);
  const { data } = pen.getImageData(0, 0, width, height);
  return Float32Array.from({ length: width * height }, (_, i) => data[i * 4] * 0.3 + data[i * 4 + 1] * 0.59 + data[i * 4 + 2] * 0.11);
}

/**
 * `drawing`: 'photo' keeps the shades as a fine pattern of dots, 'sharp' makes plain black shapes,
 * 'inverted' too, for a logo that is white on a dark background.
 * null when there is no picture or it cannot be read: the ticket goes out without it.
 */
export async function logoPicture(src, { size = 'medium', drawing = 'photo' } = {}) {
  if (!src) return null;
  const key = `${size}/${drawing}/${src}`;
  if (done.has(key)) return done.get(key);
  let picture = null;
  try {
    const image = await load(src);
    if (image) {
      const scale = Math.min(1, 800 / Math.max(image.naturalWidth || 300, image.naturalHeight || 300));
      const [width, height] = [image.naturalWidth || 300, image.naturalHeight || 300].map((side) => Math.max(1, Math.round(side * scale)));
      const whole = { left: 0, top: 0, width: image.naturalWidth || 300, height: image.naturalHeight || 300 };
      const first = greyOf(image, whole, width, height);
      const box = first && boxOf(first, width, height);
      if (box) {
        const from = Object.fromEntries(Object.entries(box).map(([side, value]) => [side, value / scale]));
        const ratio = Math.min((WIDTHS[size] || WIDTHS.medium) / box.width, MAX_HEIGHT / box.height);
        const [w, h] = [Math.max(8, Math.round(box.width * ratio)), Math.max(1, Math.round(box.height * ratio))];
        const grey = greyOf(image, from, w, h);
        if (drawing === 'photo') {
          // Floyd-Steinberg: each dot hands on to its neighbours what it could not show.
          for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
            const at = y * w + x;
            const now = grey[at] < 128 ? 0 : 255;
            const left = grey[at] - now;
            grey[at] = now;
            if (x + 1 < w) grey[at + 1] += (left * 7) / 16;
            if (y + 1 < h) { if (x > 0) grey[at + w - 1] += (left * 3) / 16; grey[at + w] += (left * 5) / 16; if (x + 1 < w) grey[at + w + 1] += left / 16; }
          }
        }
        const black = drawing === 'inverted' ? (value) => value >= 150 : (value) => value < (drawing === 'photo' ? 128 : 170);
        picture = packDots(w, h, (x, y) => black(grey[y * w + x]));
      }
    }
  } catch (error) {
    console.warn('[ticket] logo:', error.message);
  }
  if (done.size > 12) done.clear();
  if (picture) done.set(key, picture);
  return picture;
}

/** A file chosen by the owner, small enough to be kept in the settings; throws when it is no picture. */
export async function logoFromFile(file) {
  const url = URL.createObjectURL(file);
  try {
    const image = await load(url);
    if (!image) throw new Error('unreadable');
    const [width, height] = [image.naturalWidth || 600, image.naturalHeight || 600];
    const scale = Math.min(1, 800 / Math.max(width, height));
    const canvas = document.createElement('canvas');
    Object.assign(canvas, { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) });
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(url);
  }
}
