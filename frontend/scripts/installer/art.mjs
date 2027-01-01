// The logo of the till's program and the pictures of its installer, written in
// pos-template/installer. From frontend/, with Google Chrome installed:
//   node scripts/installer/art.mjs
// The photos are those of the home page (scripts/home/README.md). Pictures are twice the size
// they are shown at: the installer scales them to the screen (installer/pictures.nsh).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SITE = path.resolve(HERE, '../../src/assets/site/home');
const OUT = path.resolve(HERE, '../../../pos-template/installer');
const picture = (name) => `data:image/webp;base64,${fs.readFileSync(path.join(SITE, `${name}.webp`)).toString('base64')}`;
const font = `data:font/woff2;base64,${fs.readFileSync(path.resolve(HERE, '../../src/features/pos-builder/fonts/manrope.woff2')).toString('base64')}`;
const mark = (size, ink = '#fff', hole = '#0b0c0e') => `<svg width="${size}" height="${size}" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="${ink}"/><path d="M21.6 11.2a7.2 7.2 0 1 0 0 9.6" fill="none" stroke="${hole}" stroke-width="3.4" stroke-linecap="round"/><circle cx="22.4" cy="16" r="1.9" fill="${hole}"/></svg>`;
const name = (size) => `<div style="display:flex;align-items:center;gap:${size * 0.32}px;font-weight:700;font-size:${size * 0.62}px;letter-spacing:-.02em">${mark(size)}CarthaPOS</div>`;
const rings = '<svg style="position:absolute;inset:0" width="100%" height="100%" viewBox="0 0 500 628" preserveAspectRatio="xMidYMid slice"><g fill="none" stroke="#fff">' + [210, 280, 350, 420].map((r, i) => `<circle cx="470" cy="90" r="${r}" opacity="${0.2 - i * 0.04}" stroke-width="1.5"/>`).join('') + '</g></svg>';

/** Words on black, a photo beside them. */
const split = ({ photo, at = 'center', title, text, part = 54 }) => `
  <div style="position:absolute;inset:0;background:#0b0c0e;color:#fff">
    <div style="position:absolute;inset:0 0 0 ${part - 6}%;background:url(${picture(photo)}) ${at}/cover"></div>
    <div style="position:absolute;inset:0 ${100 - part}% 0 0;background:#0b0c0e;overflow:hidden">${rings}</div>
    <div style="position:absolute;top:0;bottom:0;left:0;width:${part}%;box-sizing:border-box;padding:48px;display:flex;flex-direction:column;justify-content:space-between">
      ${name(52)}
      <div><h1>${title}</h1><p>${text}</p></div>
    </div>
  </div>`;
/** A photo or a screen, wide and low, for the page with the progress bar. */
const slide = ({ photo, screen, at = 'center', title, text }) => `
  <div style="position:absolute;inset:0;background:#0b0c0e;color:#fff;overflow:hidden">
    ${photo ? `<div style="position:absolute;inset:0 0 0 40%;background:url(${picture(photo)}) ${at}/cover"></div><div style="position:absolute;inset:0 0 0 40%;background:linear-gradient(90deg,#0b0c0e,transparent 45%)"></div>`
    : `<img src="${picture(screen)}" style="position:absolute;left:50%;top:44px;width:560px;border-radius:14px;box-shadow:0 0 0 1px #ffffff30">`}
    <div style="position:absolute;inset:0 54% 0 0;padding:0 0 0 44px;display:flex;flex-direction:column;justify-content:center"><h2>${title}</h2><p style="font-size:21px;margin-top:14px">${text}</p></div>
  </div>`;

const W = [1000, 628], S = [960, 376];
const pages = {
  welcome: [W, (l) => split({ photo: 'photo-boutique', at: '35% center', ...{ fr: { title: 'Votre aventure commence ici.', text: 'Votre caisse, à votre image, prête en quelques minutes.' }, en: { title: 'Your journey starts here.', text: 'Your own POS, with your design, ready in a few minutes.' } }[l] })],
  slide1: [S, (l) => slide({ photo: 'photo-counter', ...{ fr: { title: 'Touchez. Encaissez. Souriez.', text: 'Une vente se fait en quelques touches.' }, en: { title: 'Tap. Get paid. Smile.', text: 'A sale takes a few taps.' } }[l] })],
  slide2: [S, (l) => slide({ screen: `screen-editeur-${l}`, ...{ fr: { title: 'Votre commerce, votre style.', text: 'La caisse porte vos couleurs et votre logo.' }, en: { title: 'Your shop, your style.', text: 'The POS wears your colours and your logo.' } }[l] })],
  slide3: [S, (l) => slide({ photo: 'photo-shop', ...{ fr: { title: 'Votre stock suit chaque vente.', text: 'Vous savez toujours ce qu’il reste.' }, en: { title: 'Your stock follows every sale.', text: 'You always know what is left.' } }[l] })],
  slide4: [S, (l) => slide({ photo: 'photo-rest', at: 'center 30%', ...{ fr: { title: 'Même sans Internet.', text: 'Vous vendez, et vos données restent sur votre PC.' }, en: { title: 'Even without Internet.', text: 'You keep selling, and your data stays on your PC.' } }[l] })],
  finish: [[1000, 548], (l) => split({ photo: 'photo-market', at: '45% center', ...{ fr: { title: 'Tout est prêt.', text: 'Ouvrez votre caisse, collez votre clé et vendez.' }, en: { title: 'All set.', text: 'Open your POS, paste your key and start selling.' } }[l] })],
};

fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage();
const draw = async ([width, height], html, file, options = {}) => {
  await page.setViewportSize({ width, height });
  await page.setContent(`<style>@font-face{font-family:M;src:url(${font});font-weight:200 800}body{margin:0;font-family:M;background:transparent}h1{font-size:58px;line-height:1.08;letter-spacing:-.035em;margin:0;font-weight:800}h2{font-size:42px;line-height:1.1;letter-spacing:-.03em;margin:0;font-weight:800}p{font-size:24px;line-height:1.4;margin:20px 0 0;color:#d6d8dc;font-weight:500}</style>${html}`);
  await page.evaluate(() => document.fonts.ready);
  return page.screenshot({ ...(file ? { path: path.join(OUT, file) } : {}), ...options });
};
for (const [id, [size, html]] of Object.entries(pages)) for (const l of ['fr', 'en']) await draw(size, html(l), `${id}-${l}.jpg`, { type: 'jpeg', quality: 88 });
await draw([300, 114], `<div style="width:300px;height:114px;background:#fff;color:#0b0c0e;display:flex;align-items:center;justify-content:flex-end;padding-right:28px;box-sizing:border-box">${mark(64, '#0b0c0e', '#fff')}</div>`, 'header.png');

/** A 24-bit .bmp: the format of the installer's own controls. */
async function bmp(width, height, html, file) {
  const png = (await draw([width, height], html, null)).toString('base64');
  const rgba = Buffer.from(await page.evaluate(async ([data, w, h]) => {
    const image = new Image(); image.src = `data:image/png;base64,${data}`; await image.decode();
    const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h }); const c = canvas.getContext('2d'); c.drawImage(image, 0, 0);
    return [...c.getImageData(0, 0, w, h).data];
  }, [png, width, height]));
  const row = Math.ceil((width * 3) / 4) * 4, out = Buffer.alloc(54 + row * height);
  out.write('BM'); out.writeUInt32LE(out.length, 2); out.writeUInt32LE(54, 10); out.writeUInt32LE(40, 14); out.writeInt32LE(width, 18); out.writeInt32LE(height, 22); out.writeUInt16LE(1, 26); out.writeUInt16LE(24, 28);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) { const from = (y * width + x) * 4, to = 54 + (height - 1 - y) * row + x * 3; out[to] = rgba[from + 2]; out[to + 1] = rgba[from + 1]; out[to + 2] = rgba[from]; }
  fs.writeFileSync(path.join(OUT, file), out);
}
await bmp(164, 314, `<div style="position:relative;width:164px;height:314px;background:#0b0c0e;color:#fff;overflow:hidden">${rings}<div style="position:absolute;left:20px;bottom:24px">${mark(44)}<div style="font-weight:700;font-size:19px;margin-top:12px">CarthaPOS</div></div></div>`, 'sidebar.bmp');
await bmp(150, 57, '<div style="width:150px;height:57px;background:#fff"></div>', 'header.bmp');

// The icon: every size Windows asks for, each drawn at its own size.
const sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256];
const images = [];
for (const size of sizes) images.push(await draw([size, size], `<div style="line-height:0">${mark(size, '#0b0c0e', '#fff')}</div>`, null, { omitBackground: true }));
const head = Buffer.alloc(6 + 16 * sizes.length); head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4);
let offset = head.length;
sizes.forEach((size, i) => { const at = 6 + 16 * i; head[at] = size % 256; head[at + 1] = size % 256; head.writeUInt16LE(1, at + 4); head.writeUInt16LE(32, at + 6); head.writeUInt32LE(images[i].length, at + 8); head.writeUInt32LE(offset, at + 12); offset += images[i].length; });
fs.writeFileSync(path.join(OUT, 'icon.ico'), Buffer.concat([head, ...images]));
await browser.close();
