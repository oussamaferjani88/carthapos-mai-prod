/**
 * Gives the built program CarthaPOS's icon and name instead of Electron's: what Windows shows
 * for the file, its shortcuts, the taskbar, the window and the task manager.
 *
 * electron-builder does it only together with signing (`signAndEditExecutable`), which needs
 * tools it downloads; resedit, which it depends on, is plain JavaScript. Done once per
 * template version, before the app goes into the cache: the client's name never goes in.
 */
const fs = require('fs');
const path = require('path');

const LANG = 1033;
const CODEPAGE = 1200;

function brandExe({ templateDir, appDir, name = 'CarthaPOS' }) {
  const exe = fs.readdirSync(appDir).find((file) => file.toLowerCase().endsWith('.exe'));
  if (!exe) throw new Error('build cache: no program to brand');
  const file = path.join(appDir, exe);
  const ResEdit = require(require.resolve('resedit', { paths: [path.join(templateDir, 'node_modules')] }));
  const icon = ResEdit.Data.IconFile.from(fs.readFileSync(path.join(templateDir, 'installer', 'icon.ico')));

  const program = ResEdit.NtExecutable.from(fs.readFileSync(file));
  const resources = ResEdit.NtExecutableResource.from(program);
  const groups = ResEdit.Resource.IconGroupEntry.fromEntries(resources.entries);
  for (const group of groups.length ? groups : [{ id: 1, lang: LANG }]) {
    ResEdit.Resource.IconGroupEntry.replaceIconsForResource(resources.entries, group.id, group.lang, icon.icons.map((item) => item.data));
  }
  const version = ResEdit.Resource.VersionInfo.fromEntries(resources.entries)[0] || ResEdit.Resource.VersionInfo.createEmpty();
  const languages = version.getAllLanguagesForStringValues();
  for (const language of languages.length ? languages : [{ lang: LANG, codepage: CODEPAGE }]) {
    version.setStringValues(language, {
      ProductName: name, FileDescription: name, CompanyName: name, InternalName: name, OriginalFilename: `${name}.exe`, LegalCopyright: name,
    });
  }
  version.outputToResourceEntries(resources.entries);
  resources.outputResource(program);
  fs.writeFileSync(file, Buffer.from(program.generate()));
}

module.exports = { brandExe };
