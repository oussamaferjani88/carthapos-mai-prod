/**
 * backend/services/zipExtract.js: asynchronous, bounded extraction of a BI export.
 * Real ZIP files in a temp folder: declared sizes that lie, a zip bomb, too many entries,
 * path traversal, and the event loop stays free during a large extraction.
 */
const { describe, it, beforeEach, afterEach, expect } = require('@jest/globals');
const fs = require('fs');
const os = require('os');
const path = require('path');

const BACKEND = path.resolve(__dirname, '..', '..', 'backend');
const AdmZip = require(path.join(BACKEND, 'node_modules', 'adm-zip'));
const { extractZipBounded, ZipLimitError } = require('../../backend/services/zipExtract');

function lieAboutSize(buf, entryName, declared) {
  const name = Buffer.from(entryName);
  for (let i = 0; i < buf.length - 46; i += 1) {
    const sig = buf.readUInt32LE(i);
    if (sig === 0x04034b50 && buf.readUInt16LE(i + 26) === name.length && buf.slice(i + 30, i + 30 + name.length).equals(name)) buf.writeUInt32LE(declared, i + 22);
    if (sig === 0x02014b50 && buf.readUInt16LE(i + 28) === name.length && buf.slice(i + 46, i + 46 + name.length).equals(name)) buf.writeUInt32LE(declared, i + 24);
  }
  return buf;
}
const dirBytes = (d) => fs.readdirSync(d, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? dirBytes(path.join(d, e.name)) : fs.statSync(path.join(d, e.name)).size), 0);

let tmp;
let out;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cpos-zipx-'));
  out = path.join(tmp, 'out');
  fs.mkdirSync(out);
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

const writeZip = (name, files, patch) => {
  const z = new AdmZip();
  for (const [n, b] of Object.entries(files)) z.addFile(n, b);
  const p = path.join(tmp, name);
  z.writeZip(p);
  if (patch) fs.writeFileSync(p, patch(fs.readFileSync(p)));
  return p;
};

describe('extractZipBounded', () => {
  it('extracts a normal export exactly', async () => {
    const p = writeZip('ok.zip', { 'metadata.json': Buffer.from('{"a":1}'), 'sales.csv': Buffer.from('sale_id,total\n1,2\n') });
    const r = await extractZipBounded(p, out, { maxBytes: 1e6, maxEntries: 10 });
    expect(r.entries).toBe(2);
    expect(fs.readFileSync(path.join(out, 'sales.csv'), 'utf8')).toBe('sale_id,total\n1,2\n');
  });

  it('a declared size that lies: stops at the limit while inflating, nothing beyond it on disk', async () => {
    const p = writeZip('lie.zip', { 'sales.csv': Buffer.alloc(8 * 1024 * 1024, 0x31) }, (b) => lieAboutSize(b, 'sales.csv', 100));
    await expect(extractZipBounded(p, out, { maxBytes: 1024 * 1024, maxEntries: 10 })).rejects.toThrow(/expands to more than 1048576 bytes/);
    expect(dirBytes(out)).toBeLessThanOrEqual(1024 * 1024 + 65536);
  });

  it('a zip bomb (200 MB of one byte, declared 2 KB) is stopped after the limit', async () => {
    const p = writeZip('bomb.zip', { 'padding.csv': Buffer.alloc(200 * 1024 * 1024, 0x30) }, (b) => lieAboutSize(b, 'padding.csv', 2048));
    expect(fs.statSync(p).size).toBeLessThan(1024 * 1024);
    const t = Date.now();
    await expect(extractZipBounded(p, out, { maxBytes: 10 * 1024 * 1024, maxEntries: 10 })).rejects.toBeInstanceOf(ZipLimitError);
    expect(dirBytes(out)).toBeLessThanOrEqual(10 * 1024 * 1024 + 65536);
    expect(Date.now() - t).toBeLessThan(10000);
  });

  it('an honest declared size over the limit is refused before writing', async () => {
    const p = writeZip('big.zip', { 'sales.csv': Buffer.alloc(3 * 1024 * 1024, 0x31) });
    await expect(extractZipBounded(p, out, { maxBytes: 1024 * 1024, maxEntries: 10 })).rejects.toThrow(/declares more than/);
    expect(fs.readdirSync(out)).toEqual([]);
  });

  it('too many entries are refused', async () => {
    const files = {};
    for (let i = 0; i < 30; i += 1) files[`f${i}.txt`] = Buffer.from('x');
    const p = writeZip('many.zip', files);
    await expect(extractZipBounded(p, out, { maxBytes: 1e6, maxEntries: 20 })).rejects.toThrow(/30 entries \(limit 20\)/);
  });

  it('path traversal, absolute and drive paths are refused; nothing lands outside', async () => {
    for (const bad of ['../evil.txt', 'a/../../evil.txt', 'C:/evil.txt', '/evil.txt']) {
      const z = new AdmZip();
      z.addFile('placeholder.txt', Buffer.from('escaped'));
      z.getEntries()[0].entryName = bad;
      const p = path.join(tmp, 'bad.zip');
      z.writeZip(p);
      await expect(extractZipBounded(p, out, { maxBytes: 1e6, maxEntries: 10 })).rejects.toBeInstanceOf(ZipLimitError);
    }
    expect(fs.existsSync(path.join(tmp, 'evil.txt'))).toBe(false);
  });

  it('a corrupt file is refused with a clear error', async () => {
    const p = path.join(tmp, 'corrupt.zip');
    fs.writeFileSync(p, 'not a zip');
    await expect(extractZipBounded(p, out, { maxBytes: 1e6, maxEntries: 10 })).rejects.toThrow(/Cannot read ZIP/);
  });

  it('the event loop stays free while a 60 MB export is extracted', async () => {
    const p = writeZip('large.zip', { 'sales.csv': Buffer.alloc(60 * 1024 * 1024, 0x32) });
    let maxLag = 0;
    let last = Date.now();
    const timer = setInterval(() => { const now = Date.now(); maxLag = Math.max(maxLag, now - last - 10); last = now; }, 10);
    await extractZipBounded(p, out, { maxBytes: 100 * 1024 * 1024, maxEntries: 10 });
    clearInterval(timer);
    expect(fs.statSync(path.join(out, 'sales.csv')).size).toBe(60 * 1024 * 1024);
    expect(maxLag).toBeLessThan(250);
  }, 60000);
});
