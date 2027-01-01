/**
 * The QR code and the barcode of a ticket, as dots of the printer's head. No library: a till
 * works without Internet, and a ticket only needs short texts (up to 213 bytes, level M).
 */

/** Per version 1 to 10: error words per block, blocks, words in all, centres of the small squares. */
const VERSIONS = [
  [10, 1, 26, []], [16, 1, 44, [6, 18]], [26, 1, 70, [6, 22]], [18, 2, 100, [6, 26]], [24, 2, 134, [6, 30]],
  [16, 4, 172, [6, 34]], [18, 4, 196, [6, 22, 38]], [22, 4, 242, [6, 24, 42]], [22, 5, 292, [6, 26, 46]], [26, 5, 346, [6, 28, 50]],
];

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = x; EXP[i + 255] = x; LOG[x] = i;
  x <<= 1;
  if (x & 256) x ^= 0x11d;
}
const times = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

function errorWords(data, count) {
  let generator = [1];
  for (let i = 0; i < count; i++) {
    const next = Array(generator.length + 1).fill(0);
    generator.forEach((value, at) => { next[at] ^= value; next[at + 1] ^= times(value, EXP[i]); });
    generator = next;
  }
  const rest = [...data, ...Array(count).fill(0)];
  for (let i = 0; i < data.length; i++) {
    const lead = rest[i];
    if (lead) generator.forEach((value, at) => { rest[i + at] ^= times(value, lead); });
  }
  return rest.slice(data.length);
}

const MASKS = [
  (x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

/** What a scanner finds hard to read: long runs, blocks, false corners, too much of one colour. */
function penalty(grid) {
  const size = grid.length;
  let score = 0;
  let dark = 0;
  for (let i = 0; i < size; i++) {
    for (const line of [grid[i], grid.map((row) => row[i])]) {
      const text = line.map((on) => (on ? 1 : 0)).join('');
      for (const run of text.match(/0{5,}|1{5,}/g) || []) score += run.length - 2;
      for (const shape of ['10111010000', '00001011101']) for (let at = text.indexOf(shape); at >= 0; at = text.indexOf(shape, at + 1)) score += 40;
    }
    for (let j = 0; j < size; j++) {
      if (grid[i][j]) dark++;
      if (i + 1 < size && j + 1 < size && grid[i][j] === grid[i][j + 1] && grid[i][j] === grid[i + 1][j] && grid[i][j] === grid[i + 1][j + 1]) score += 3;
    }
  }
  return score + Math.floor(Math.abs((dark * 100) / (size * size) - 50) / 5) * 10;
}

/** The QR code of a text: rows of true (black) and false; null when the text is too long. */
export function qrGrid(text) {
  const bytes = [...new TextEncoder().encode(String(text))];
  const version = 1 + VERSIONS.findIndex(([words, blocks, all], index) => bytes.length <= all - words * blocks - (index >= 9 ? 3 : 2));
  if (version === 0 || bytes.length === 0) return null;
  const [words, blocks, all, centres] = VERSIONS[version - 1];
  const room = all - words * blocks;

  const bits = [];
  const push = (value, count) => { for (let i = count - 1; i >= 0; i--) bits.push((value >> i) & 1); };
  push(4, 4);
  push(bytes.length, version >= 10 ? 16 : 8);
  bytes.forEach((byte) => push(byte, 8));
  push(0, Math.min(4, room * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  for (let pad = 0xec; bits.length < room * 8; pad ^= 0xec ^ 0x11) push(pad, 8);
  const data = Array.from({ length: room }, (_, i) => bits.slice(i * 8, i * 8 + 8).reduce((sum, bit) => sum * 2 + bit, 0));

  const short = Math.floor(room / blocks);
  const longer = room % blocks;
  let from = 0;
  const parts = Array.from({ length: blocks }, (_, i) => {
    const part = data.slice(from, from += short + (i >= blocks - longer ? 1 : 0));
    return { part, errors: errorWords(part, words) };
  });
  const stream = [];
  for (let i = 0; i <= short; i++) for (const { part } of parts) if (i < part.length) stream.push(part[i]);
  for (let i = 0; i < words; i++) for (const { errors } of parts) stream.push(errors[i]);

  const size = version * 4 + 17;
  const grid = Array.from({ length: size }, () => Array(size).fill(false));
  const kept = Array.from({ length: size }, () => Array(size).fill(false));
  const set = (x, y, on) => { grid[y][x] = Boolean(on); kept[y][x] = true; };
  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const far = Math.max(Math.abs(dx), Math.abs(dy));
      if (cx + dx >= 0 && cx + dx < size && cy + dy >= 0 && cy + dy < size) set(cx + dx, cy + dy, far !== 2 && far !== 4);
    }
  }
  const last = centres.length - 1;
  centres.forEach((cx, i) => centres.forEach((cy, j) => {
    if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }));
  /** The mask's number, written twice around the corners (level M is 0). */
  const format = (mask) => {
    let rest = mask;
    for (let i = 0; i < 10; i++) rest = (rest << 1) ^ ((rest >> 9) * 0x537);
    const code = ((mask << 10) | rest) ^ 0x5412;
    const bit = (i) => (code >> i) & 1;
    for (let i = 0; i <= 5; i++) set(8, i, bit(i));
    set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
    set(8, size - 8, 1);
  };
  format(0);
  if (version >= 7) {
    let rest = version;
    for (let i = 0; i < 12; i++) rest = (rest << 1) ^ ((rest >> 11) * 0x1f25);
    const code = (version << 12) | rest;
    for (let i = 0; i < 18; i++) {
      const [a, b] = [size - 11 + (i % 3), Math.floor(i / 3)];
      set(a, b, (code >> i) & 1);
      set(b, a, (code >> i) & 1);
    }
  }
  let at = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < size; step++) {
      for (const x of [right, right - 1]) {
        const y = ((right + 1) & 2) === 0 ? size - 1 - step : step;
        if (!kept[y][x] && at < stream.length * 8) { grid[y][x] = ((stream[at >> 3] >> (7 - (at & 7))) & 1) === 1; at++; }
      }
    }
  }
  const flip = (mask) => { for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!kept[y][x] && MASKS[mask](x, y)) grid[y][x] = !grid[y][x]; };
  let best = 0;
  let lowest = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    flip(mask); format(mask);
    const score = penalty(grid);
    if (score < lowest) { best = mask; lowest = score; }
    flip(mask);
  }
  flip(best); format(best);
  return grid;
}

/** Dots (`black(x, y)`) packed eight per byte, as a ticket's line carries them. */
export function packDots(width, height, black) {
  const perRow = Math.ceil(width / 8);
  const bytes = new Uint8Array(perRow * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (black(x, y)) bytes[y * perRow + (x >> 3)] |= 0x80 >> (x & 7);
  let text = '';
  for (let at = 0; at < bytes.length; at += 8192) text += String.fromCharCode(...bytes.subarray(at, at + 8192));
  return { width, height, bits: btoa(text) };
}

/** A QR code about `wanted` dots wide, with its white edge; null when the text is too long. */
export function qrPicture(text, wanted = 200) {
  const grid = qrGrid(text);
  if (!grid) return null;
  const quiet = 2; // the paper around it is white too
  const dot = Math.max(3, Math.floor(wanted / (grid.length + quiet * 2)));
  const size = (grid.length + quiet * 2) * dot;
  return size > 384 ? null : packDots(size, size, (x, y) => grid[Math.floor(y / dot) - quiet]?.[Math.floor(x / dot) - quiet] === true);
}

/** Code 39, which every scanner reads: nine bars and gaps per sign, 1 = wide. */
const CODE39 = { 0: '000110100', 1: '100100001', 2: '001100001', 3: '101100000', 4: '000110001', 5: '100110000', 6: '001110000', 7: '000100101', 8: '100100100', 9: '001100100', A: '100001001', R: '100000110', '*': '010010100' };

/** The barcode of a ticket number (R000123); null when it has other signs or does not fit. */
export function barcodePicture(number, height = 64) {
  const text = String(number ?? '').toUpperCase();
  if (!/^[RA]?\d+$/.test(text)) return null;
  const bars = [];
  for (const sign of `*${text}*`) {
    [...CODE39[sign]].forEach((wide, index) => { for (let i = 0; i < (wide === '1' ? 5 : 2); i++) bars.push(index % 2 === 0); });
    bars.push(false, false);
  }
  return bars.length > 384 ? null : packDots(bars.length, height, (x) => bars[x]);
}
