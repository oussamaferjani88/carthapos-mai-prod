/**
 * The main process owns the session (SHIP_PLAN.md §7, M7).
 *
 * On login the main process loads { userId, role, permissions } from the DATABASE and
 * stores it under the caller's webContents id (handlers/ipc-session-store.cjs). Every
 * guard reads the caller's identity from there; nothing the renderer sends (a role, a
 * user object) is ever trusted.
 *
 * Restoring a session after an app restart needs the opaque token handed out at login
 * (the renderer keeps it with its user in localStorage): only its SHA-256 is stored, in
 * `session_tokens`, with an expiry. A forged user id or role without that token is
 * refused.
 *
 * `db` is the template's ElectronDatabaseManager (getRow / getData / runQuery).
 */

const { tr } = require('../i18n/index.cjs');
const crypto = require('crypto');

const { activeSessions } = require('../handlers/ipc-session-store.cjs');
const { can, isAdminRole, permissionMap } = require('./permissions.cjs');

/** How long a resume token stays valid after login (an app restart within a day). */
const RESUME_TTL_MS = 24 * 60 * 60 * 1000;

const NOT_SIGNED_IN = 'Non authentifié: session absente ou expirée, reconnectez-vous';
const ACTION_LABELS = { read: 'Lecture', create: 'Écriture', update: 'Écriture', delete: 'Suppression' };

const hash = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');

const tableReady = new WeakMap();
function ensureTokenTable(db) {
  if (!tableReady.has(db)) {
    tableReady.set(db, db.runQuery(
      `CREATE TABLE IF NOT EXISTS session_tokens (
         token_hash TEXT PRIMARY KEY,
         user_id INTEGER NOT NULL,
         created_at INTEGER NOT NULL,
         expires_at INTEGER NOT NULL
       )`
    ).catch((error) => { tableReady.delete(db); throw error; }));
  }
  return tableReady.get(db);
}

/** The identity of a user, from the database. Null when the user is missing or inactive. */
async function loadIdentity(db, userId) {
  const user = await db.getRow('SELECT id, username, full_name, role, is_active FROM users WHERE id = ?', [userId]);
  if (!user || Number(user.is_active) === 0) return null;
  const rows = isAdminRole(user.role) ? [] : await db.getData('SELECT * FROM user_modules WHERE user_id = ?', [user.id]);
  return {
    userId: user.id,
    role: user.role,
    permissions: permissionMap(rows),
    hasRows: (rows || []).length > 0,
    userData: { id: user.id, username: user.username, full_name: user.full_name, fullName: user.full_name, role: user.role },
  };
}

function store(event, identity, token) {
  const now = activeSessions.now();
  activeSessions.set(event.sender.id, { ...identity, token, loginAt: now, lastActivity: now });
}

/**
 * Opens the caller's session for `userId` (after the main process verified the
 * credentials). Returns the resume token for the renderer.
 */
async function startSession(db, event, userId) {
  const identity = await loadIdentity(db, userId);
  if (!identity) throw new Error(tr('Utilisateur introuvable ou désactivé'));
  await ensureTokenTable(db);
  const token = crypto.randomBytes(32).toString('hex');
  const now = Date.now();
  await db.runQuery('INSERT INTO session_tokens (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)', [hash(token), identity.userId, now, now + RESUME_TTL_MS]);
  store(event, identity, token);
  return token;
}

/**
 * Restores a session after a restart from the token issued at login. The user id must
 * match the token's; the role and permissions come from the database, never from the
 * renderer. Throws when the token is missing, unknown, expired or for another user.
 */
async function resumeSession(db, event, userId, token) {
  if (!token || typeof token !== 'string') throw new Error(tr('Session invalide: reconnectez-vous'));
  await ensureTokenTable(db);
  const row = await db.getRow('SELECT user_id, expires_at FROM session_tokens WHERE token_hash = ?', [hash(token)]);
  if (!row || Number(row.user_id) !== Number(userId) || Number(row.expires_at) <= Date.now()) {
    throw new Error(tr('Session invalide ou expirée: reconnectez-vous'));
  }
  const identity = await loadIdentity(db, row.user_id);
  if (!identity) throw new Error(tr('Utilisateur introuvable ou désactivé'));
  store(event, identity, token);
  return identity;
}

/** Ends the caller's session and revokes its resume token. */
async function endSession(db, event) {
  const session = activeSessions.get(event.sender.id);
  activeSessions.delete(event.sender.id);
  if (session?.token && db) {
    await ensureTokenTable(db);
    await db.runQuery('DELETE FROM session_tokens WHERE token_hash = ?', [hash(session.token)]);
  }
}

/** Reloads role and permissions of a user's open sessions; ends them if the user is gone or inactive. */
async function refreshUserSessions(db, userId) {
  const ids = activeSessions.idsForUser(userId);
  if (ids.length === 0) return;
  const identity = await loadIdentity(db, userId);
  for (const id of ids) {
    const session = activeSessions.get(id);
    if (!session) continue;
    if (!identity) activeSessions.delete(id);
    else activeSessions.set(id, { ...session, ...identity });
  }
  if (!identity) {
    await ensureTokenTable(db);
    await db.runQuery('DELETE FROM session_tokens WHERE user_id = ?', [userId]);
  }
}

function getSession(event) {
  return activeSessions.get(event?.sender?.id) || null;
}

function requireSession(event) {
  const session = getSession(event);
  if (!session) throw new Error(tr(NOT_SIGNED_IN));
  return session;
}

/** The caller's session if it may do `action` on `moduleKey`; throws a clear error otherwise. */
function requirePermission(event, moduleKey, action) {
  const session = requireSession(event);
  if (!can(session, moduleKey, action)) {
    throw new Error(tr('Accès refusé: permission « {moduleKey} » ({v}) requise', { moduleKey, v: tr(ACTION_LABELS[action] || action) }));
  }
  return session;
}

/**
 * The author of a record a handler writes: always the caller's session user. An id
 * the renderer sent (`sentId`, e.g. sale.user_id) that is someone else's is ignored and
 * logged, so a screen cannot record a sale, a shift or a stock move under another name.
 * Returns { id, name } (name: full name, else username).
 */
function sessionAuthor(event, channel, sentId) {
  const session = requireSession(event);
  if (sentId !== undefined && sentId !== null && sentId !== '' && Number(sentId) !== Number(session.userId)) {
    console.warn(`[SECURITY] ${channel}: user_id ${sentId} sent by the renderer ignored; recorded as session user ${session.userId}`);
  }
  const user = session.userData || {};
  return { id: session.userId, name: user.full_name || user.username || '' };
}

/** Wraps a handler so it runs only for a session allowed `action` on `moduleKey`. */
function guarded(moduleKey, action, handler) {
  return async (event, ...args) => {
    requirePermission(event, moduleKey, action);
    return handler(event, ...args);
  };
}

module.exports = {
  RESUME_TTL_MS,
  NOT_SIGNED_IN,
  loadIdentity,
  startSession,
  resumeSession,
  endSession,
  refreshUserSessions,
  getSession,
  requireSession,
  requirePermission,
  sessionAuthor,
  guarded,
  hash,
};
