/**
 * Shared session store for IPC handlers, keyed by the renderer's webContents id.
 *
 * Entries are written ONLY by src/electron/security/session.cjs, from the database
 * (never from values the renderer sends). Reading an entry expires it after
 * `idleTimeoutMs` without activity and otherwise counts as activity, so every guard
 * that reads `activeSessions.get(event.sender.id)` refuses an idle session.
 */

const DEFAULT_IDLE_MINUTES = 480;

class SessionStore extends Map {
  constructor() {
    super();
    this.idleTimeoutMs = DEFAULT_IDLE_MINUTES * 60 * 1000;
    this.now = () => Date.now();
  }

  setIdleTimeoutMinutes(minutes) {
    const value = Number(minutes);
    this.idleTimeoutMs = (Number.isFinite(value) && value > 0 ? value : DEFAULT_IDLE_MINUTES) * 60 * 1000;
  }

  get(id) {
    const session = super.get(id);
    if (!session) return undefined;
    if (this.now() - (session.lastActivity || 0) > this.idleTimeoutMs) {
      super.delete(id);
      return undefined;
    }
    session.lastActivity = this.now();
    return session;
  }

  /** Is this session still open? Asking does not count as activity, unlike `get`. */
  isOpen(id) {
    const session = super.get(id);
    return Boolean(session) && this.now() - (session.lastActivity || 0) <= this.idleTimeoutMs;
  }

  /** The entries of one user (to refresh or end them after a change to that user). */
  idsForUser(userId) {
    return [...super.entries()].filter(([, session]) => Number(session.userId) === Number(userId)).map(([id]) => id);
  }
}

const activeSessions = new SessionStore();

module.exports = { activeSessions, SessionStore, DEFAULT_IDLE_MINUTES };
