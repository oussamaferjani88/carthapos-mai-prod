/**
 * Backups (electron/backup/): admins only, because a file holds the whole shop and a
 * restore replaces it, accounts included. Choosing and restoring a file also works before
 * the first account exists: that is how a shop comes back on a new PC.
 *
 * The renderer never sends a path: folders and files are chosen in Windows' own dialogs.
 */
const { tr } = require('../i18n/index.cjs');
const { activeSessions } = require('./ipc-session-store.cjs');
const { isAdminRole } = require('../security/permissions.cjs');

const RELAUNCH_DELAY_MS = 1200;
const filters = () => [{ name: tr('Sauvegarde de la caisse'), extensions: ['carthapos', 'db'] }];

function registerBackupHandlers(ipcMain, databaseManager, { app, authManager, getMainWindow }) {
  const { backups } = databaseManager;
  const userOf = (event) => activeSessions.get(event?.sender?.id)?.userData ?? null;

  /** `{ ok: true, … }`, or why not in the owner's words. */
  const answer = async (job) => {
    try {
      return { ok: true, ...(await job()) };
    } catch (error) {
      console.error('Backup:', error.code ?? '', error.message);
      return { ok: false, code: error.code ?? 'failed', message: error.message };
    }
  };
  const ask = (kind, options) => {
    const { dialog } = require('electron');
    const window = getMainWindow?.();
    return window ? dialog[kind](window, options) : dialog[kind](options);
  };
  async function requireRestorer(event) {
    if (isAdminRole(userOf(event)?.role)) return;
    if (!await authManager.needsFirstTimeSetup()) throw new Error(tr('Accès refusé: réservé aux administrateurs'));
  }
  const log = (event, notes) => databaseManager.runQuery(
    "INSERT INTO audit_logs (user_id, user_name, action_type, entity_type, notes) VALUES (?, ?, 'backup_create', 'backup', ?)",
    [userOf(event)?.id ?? 0, userOf(event)?.full_name || userOf(event)?.username || '', notes],
  ).catch((error) => console.error('Backup log:', error.message));

  ipcMain.handle('backup:status', () => answer(() => backups.status()));

  // In the owner's folder when it is there, else where they say. `elsewhere` always asks.
  ipcMain.handle('backup:save', (event, { elsewhere = false } = {}) => answer(async () => {
    const fs = require('fs');
    const path = require('path');
    const folder = backups.folder();
    let target = !elsewhere && folder && fs.existsSync(folder) ? path.join(folder, backups.suggestedName()) : null;
    if (!target) {
      const choice = await ask('showSaveDialog', { title: tr('Sauvegarder la caisse'), buttonLabel: 'Sauvegarder', defaultPath: backups.suggestedName(), filters: filters().map((filter) => ({ ...filter, extensions: ['carthapos'] })) });
      if (choice.canceled || !choice.filePath) return { canceled: true };
      target = choice.filePath;
    }
    const saved = await backups.saveTo(target);
    await log(event, path.basename(target));
    return saved;
  }));

  ipcMain.handle('backup:choose-folder', () => answer(async () => {
    const choice = await ask('showOpenDialog', { title: tr('Où garder les sauvegardes ?'), buttonLabel: tr('Choisir ce dossier'), properties: ['openDirectory', 'createDirectory'] });
    if (choice.canceled || !choice.filePaths?.[0]) return { canceled: true };
    backups.setFolder(choice.filePaths[0]);
    await backups.automatic(); // proves at once that the till can write there
    return {};
  }));
  ipcMain.handle('backup:forget-folder', () => answer(async () => { backups.setFolder(null); return {}; }));
  ipcMain.handle('backup:clear-notice', () => answer(async () => { backups.clearNotice(); return {}; }));

  // `copyId`: one of the copies kept on this PC; without it, a file the owner picks.
  ipcMain.handle('backup:look-at', (event, { copyId } = {}) => answer(async () => {
    await requireRestorer(event);
    if (copyId) return backups.prepareCopy(String(copyId));
    const choice = await ask('showOpenDialog', { title: tr('Choisir la sauvegarde'), buttonLabel: tr('Ouvrir'), filters: filters(), properties: ['openFile'] });
    if (choice.canceled || !choice.filePaths?.[0]) return { canceled: true };
    return backups.prepare(choice.filePaths[0]);
  }));

  ipcMain.handle('backup:restore', (event, { ticket } = {}) => answer(async () => {
    await requireRestorer(event);
    const user = userOf(event);
    await backups.restore(String(ticket), user && { id: user.id, name: user.full_name || user.username });
    setTimeout(() => { app.relaunch(); app.exit(0); }, RELAUNCH_DELAY_MS);
    return {};
  }));
}

module.exports = { registerBackupHandlers };
