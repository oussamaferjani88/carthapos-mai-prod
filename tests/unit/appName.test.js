/** The program is always « CarthaPOS-<business> », and CarthaPOS is above the shop's name. */
const fs = require('fs');
const path = require('path');

const TILL = path.join(__dirname, '../../pos-template');
const read = (file) => fs.readFileSync(path.join(TILL, file), 'utf8');
const appName = new Function(`${read('src/lib/appName.js').replace('export function', 'function')}; return appName;`)();

test('the window is called CarthaPOS-<business>', () => {
  expect(appName('hanouta')).toBe('CarthaPOS-hanouta');
  expect(appName('Café de la Gare')).toBe('CarthaPOS-Café-de-la-Gare');
  for (const none of [undefined, null, '', '  ', 'CarthaPOS']) expect(appName(none)).toBe('CarthaPOS');
  expect(read('src/hooks/useThemeApplier.js')).toContain('document.title = appName(theme.businessName)');
});

test('so are the shortcuts and the line in the list of programs', () => {
  const nsh = read('nsis-installer.nsh');
  expect(nsh).toContain('StrCpy $appLabel "CarthaPOS-$shopName"');
  expect(nsh).toContain('!define SHORTCUT_NAME "$appLabel"');
  expect(nsh).toContain('!define UNINSTALL_DISPLAY_NAME "$appLabel"');
  // Worked out by the installer and by the uninstaller.
  expect(nsh.match(/!insertmacro setAppLabel/g)).toHaveLength(2);
});

test('every sign-in page has CarthaPOS above the shop, on small windows too', () => {
  const scene = read('src/components/AuthScene.jsx');
  expect(scene.match(/<Brand \/>/g)).toHaveLength(2);
  expect(scene.indexOf('<Brand />')).toBeLessThan(scene.indexOf('className="auth-name"'));
});
