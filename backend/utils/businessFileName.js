/**
 * The business name as Windows can write it: the installer (`carthapos-<name>.exe`), the
 * folder it installs in and the till's database (`<name>.db`) all carry it, with dashes for
 * spaces: « Café de la Gare » → `Café-de-la-Gare`. Accents and Arabic are kept; only what
 * Windows refuses in a file name goes.
 *
 * The installer reads the name back from its own file name (pos-template/nsis-installer.nsh)
 * and takes off the « (1) » a browser adds to a second download, so a name never ends
 * with a number in brackets.
 */

const DEFAULT_NAME = 'CarthaPOS';
const MAX_LENGTH = 60;

function businessFileName(name) {
  const cleaned = String(name ?? '')
    .normalize('NFC')
    .replace(/[\p{Cc}\p{Cf}<>:"/\\|?*]+/gu, ' ')
    .replace(/\$\{/g, '{') // electron-builder and NSIS read ${…} as a variable
    .replace(/\((\d+)\)\s*$/, '$1')
    .replace(/[\s-]+/g, '-');
  const short = [...cleaned.replace(/^[-.]+/, '')].slice(0, MAX_LENGTH).join('').replace(/[-.]+$/, '');
  if (!short) return DEFAULT_NAME;
  return /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(short.split('.')[0]) ? `${short.split('.')[0]}_` : short;
}

/** The name a licence's files carry. */
function licenceFileName(licence) {
  const configuration = licence?.configuration;
  return businessFileName(configuration?.businessName || configuration?.rawConfig?.businessName || licence?.client?.name);
}

const installerFileName = (name) => `carthapos-${businessFileName(name)}.exe`;
const databaseFileName = (name) => `${businessFileName(name)}.db`;

module.exports = { businessFileName, licenceFileName, installerFileName, databaseFileName, DEFAULT_NAME };
