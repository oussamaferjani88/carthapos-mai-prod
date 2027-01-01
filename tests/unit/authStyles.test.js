/**
 * The till's looks before it opens: every model signs in its own way, and the program and
 * its installer carry CarthaPOS's own icon and pictures.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '../..');
const TILL = path.join(ROOT, 'pos-template');
const read = (...file) => fs.readFileSync(path.join(...file), 'utf8');
const styles = () => new Function(`${read(TILL, 'src/theme/authStyles.js').replace(/^export .*\{ AUTH_STYLES \};$/m, '').replace(/export /g, '')}; return { AUTH_STYLES, authStyleOf };`)();
const models = fs.readdirSync(path.join(ROOT, 'tests/walkthrough/fixtures')).map((file) => /^model-(.+)\.json$/.exec(file)?.[1]).filter(Boolean);

test('every model has its own sign-in, no two alike', () => {
  const { AUTH_STYLES } = styles();
  expect(Object.keys(AUTH_STYLES).sort()).toEqual([...models].sort());
  const all = Object.values(AUTH_STYLES);
  expect(new Set(all.map((style) => style.art)).size).toBe(all.length);
  expect(new Set(all.map(({ art, ...style }) => JSON.stringify(style))).size).toBe(all.length);
});

test('what a style names is drawn', () => {
  const art = read(TILL, 'src/components/AuthArt.jsx');
  const css = read(TILL, 'src/components/auth-scene.css');
  for (const style of Object.values(styles().AUTH_STYLES)) {
    expect(art).toMatch(new RegExp(`^  ${style.art}: `, 'm'));
    expect(css).toContain(`[data-layout='${style.layout}']`);
    expect(css).toContain(`[data-tone='${style.tone}']`);
  }
  expect(css).not.toMatch(/(margin|padding|border)-(left|right)|text-align: (left|right)/);
});

test('a design without a known model signs in like Classique', () => {
  const { AUTH_STYLES, authStyleOf } = styles();
  const of = (id) => authStyleOf({ layout: { document: { design: { id } } } });
  expect(of('bistrot')).toBe(AUTH_STYLES.bistrot);
  for (const config of [undefined, {}, { layout: null }]) expect(authStyleOf(config)).toBe(AUTH_STYLES.classique);
  for (const id of ['inconnu', 'toString', 3]) expect(of(id)).toBe(AUTH_STYLES.classique);
});

test('each model has a font of its own', () => {
  const fonts = models.map((id) => JSON.parse(read(ROOT, `tests/walkthrough/fixtures/model-${id}.json`)).layoutDocument.tokens.typography.fontFamily);
  expect(new Set(fonts).size).toBe(models.length);
});

test('the installer has its icon and pictures, in the generic build too', () => {
  const { genericPackageJson, installerResources } = require('../../backend/utils/generators/buildCache/genericInstaller');
  const pkg = genericPackageJson(TILL);
  expect(installerResources(pkg).sort()).toEqual(['installer', 'nsis-installer.nsh']);
  const { nsis } = pkg.build;
  for (const key of ['installerIcon', 'uninstallerIcon', 'installerHeader', 'installerSidebar', 'uninstallerSidebar']) expect(fs.existsSync(path.join(TILL, nsis[key]))).toBe(true);
  for (const name of ['welcome', 'slide1', 'slide2', 'slide3', 'slide4', 'finish']) for (const lang of ['fr', 'en']) expect(fs.existsSync(path.join(TILL, 'installer', `${name}-${lang}.jpg`))).toBe(true);
  const ico = fs.readFileSync(path.join(TILL, nsis.installerIcon));
  const sizes = Array.from({ length: ico.readUInt16LE(4) }, (_, i) => ico[6 + 16 * i] || 256);
  expect(sizes).toEqual(expect.arrayContaining([16, 32, 48, 256]));
});

test('the built app is moved once Windows lets go of it', async () => {
  const { moveFolder } = require('../../backend/utils/generators/buildCache');
  const real = fs.renameSync;
  const busy = (times, code) => { let left = times; fs.renameSync = () => { if (left > 0) { left -= 1; throw Object.assign(new Error(code), { code }); } }; };
  try {
    busy(2, 'EPERM');
    expect(await moveFolder('a', 'b', { waitMs: 1 })).toBe(3);
    busy(9, 'EPERM');
    await expect(moveFolder('a', 'b', { tries: 3, waitMs: 1 })).rejects.toThrow('EPERM');
    busy(1, 'ENOENT');
    await expect(moveFolder('a', 'b', { waitMs: 1 })).rejects.toThrow('ENOENT');
  } finally {
    fs.renameSync = real;
  }
});
