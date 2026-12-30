/**
 * Where a till keeps what belongs to it and not to the shop's data: its licence, its design,
 * its settings (Electron's userData). One folder per shop, so that two shops installed on
 * one PC never open with each other's licence.
 *
 * The installer writes the folder's name in `data/.profil` (nsis-installer.nsh); it stays
 * with the data when the till is updated or takes the place of another. Without it: a till
 * installed before, whose folder is « CarthaPOS ».
 */
const fs = require('fs');
const path = require('path');

const FORMER = 'CarthaPOS';

function tillProfile(installDir) {
  try {
    const name = fs.readFileSync(path.join(installDir, 'data', '.profil')).toString('utf16le').replace(/^\uFEFF/, '').trim();
    if (name && name.startsWith(FORMER) && !/[<>:"/\\|?*]|\.\.|[. ]$/.test(name)) return name;
  } catch { /* none */ }
  return FORMER;
}

module.exports = { tillProfile };
