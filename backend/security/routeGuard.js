/**
 * The route guard: one declared rule per route (security/routeRules.js), enforced before
 * any router runs. Deny by default:
 *   - a route registered without a rule → installRouteGuard throws (the server won't start);
 *   - a rule without a route → throws too (the table stays exact);
 *   - every route that could handle a request must allow it (a handler that calls next()
 *     cannot hand the request to a route with a weaker rule);
 *   - identity comes only from the verified token, re-read from the database (session.js).
 */
const { resolveSession, STAFF_ROLES } = require('../middleware/session');
const { hasPermission } = require('../utils/access');
const { RULES, MOUNT_RULES, describeRule } = require('./routeRules');

let TABLE = [];

/** Express 4 path syntax → RegExp (":p", ":p?", ":p(*)", ":p(regex)", "*"). */
function toRegex(p) {
  let out = '';
  const keys = [];
  for (let i = 0; i < p.length;) {
    if (p[i] === '/' && p[i + 1] === ':') {
      const m = /^\/:(\w+)(\(([^)]*)\))?(\?)?/.exec(p.slice(i));
      const inner = m[3] === '*' ? '.*' : (m[3] || '[^/]+?');
      keys.push(m[1]); // parameters are captured, in order (for the audit log)
      out += m[4] ? `(?:/(${inner}))?` : `/(${inner})`;
      i += m[0].length;
      continue;
    }
    if (p[i] === '*') { out += '.*'; i += 1; continue; }
    out += p[i].replace(/[.+?^${}()|[\]\\]/, '\\$&');
    i += 1;
  }
  const re = new RegExp(`^${out}/?$`, 'i');
  re.keys = keys;
  return re;
}

const joinPath = (prefix, p) => {
  const full = (prefix.replace(/\/+$/, '') + (p === '/' ? '' : p)) || '/';
  return full;
};

/**
 * Every route Express will dispatch to, in dispatch order, with its rule.
 * @returns {{ method: string, path: string, rule: object, regex: RegExp }[]}
 */
function collectRoutes(app, mounts) {
  const routes = [];
  const missing = [];
  let routerIndex = 0;
  for (const layer of app._router.stack) {
    if (layer.route) {
      for (const m of Object.keys(layer.route.methods)) routes.push({ method: m.toUpperCase(), path: layer.route.path, mount: null });
      continue;
    }
    if (layer.name !== 'router') continue;
    const mnt = mounts[routerIndex];
    routerIndex += 1;
    if (!mnt || mnt.router !== layer.handle) throw new Error('route guard: a router was mounted without mount() (app.js)');
    for (const inner of layer.handle.stack) {
      if (!inner.route) {
        if (inner.name === 'router') throw new Error(`route guard: nested router under ${mnt.prefix} is not supported`);
        continue;
      }
      for (const m of Object.keys(inner.route.methods)) routes.push({ method: m.toUpperCase(), path: joinPath(mnt.prefix, inner.route.path), mount: mnt.prefix });
    }
  }
  if (routerIndex !== mounts.length) throw new Error('route guard: mounts and routers disagree');
  const used = new Set();
  for (const r of routes) {
    const key = `${r.method} ${r.path}`;
    let rule;
    if (r.mount && MOUNT_RULES[r.mount]) {
      rule = MOUNT_RULES[r.mount]; // a BI mount: its routes follow the mount's rule
    } else {
      rule = RULES[key];
      if (rule) used.add(key);
    }
    if (!rule) missing.push(key);
    r.rule = rule;
    r.regex = toRegex(r.path);
  }
  const stale = Object.keys(RULES).filter((k) => !used.has(k));
  return { routes, missing, stale };
}

function installRouteGuard(app, mounts, { allowUnusedRules = false } = {}) {
  const { routes, missing, stale } = collectRoutes(app, mounts);
  if (missing.length) {
    throw new Error(`route registered without an access rule (security/routeRules.js):\n  ${missing.join('\n  ')}`);
  }
  if (stale.length && !allowUnusedRules) {
    throw new Error(`access rule for a route that does not exist (security/routeRules.js):\n  ${stale.join('\n  ')}`);
  }
  TABLE = routes;
  return routes.map((r) => ({ method: r.method, path: r.path, rule: describeRule(r.rule) }));
}

function deny(res, status, code, extra = {}) {
  const error = status === 401 ? 'Authentication required.' : 'Access denied. Insufficient permissions.';
  return res.status(status).json({ error, code, ...extra });
}

/** Apply one rule. Returns null when allowed, or a function that sends the refusal. */
async function decide(rule, req) {
  if (rule.kind === 'public' || rule.kind === 'bi') return null;
  const s = await resolveSession(req);
  if (!s.user) return (res) => deny(res, 401, s.error || 'NOT_AUTHENTICATED');
  req.user = s.user;
  const { role } = s.user;
  switch (rule.kind) {
    case 'signedIn':
      return null;
    case 'superAdmin':
      return role === 'SUPER_ADMIN' ? null : (res) => deny(res, 403, 'SUPER_ADMIN_REQUIRED');
    case 'userAdmin':
      return role === 'SUPER_ADMIN' || role === 'ADMIN' ? null : (res) => deny(res, 403, 'USER_ADMIN_REQUIRED');
    case 'staff':
      if (STAFF_ROLES.includes(role) && await hasPermission(s.user, rule.permission)) return null;
      return (res) => deny(res, 403, 'INSUFFICIENT_PERMISSIONS', { requiredPermission: rule.permission });
    case 'staffOrOwner':
      if (STAFF_ROLES.includes(role)) {
        if (await hasPermission(s.user, rule.permission)) { req.accessScope = 'all'; return null; }
        return (res) => deny(res, 403, 'INSUFFICIENT_PERMISSIONS', { requiredPermission: rule.permission });
      }
      if (role === 'CLIENT' && s.user.clientId) { req.accessScope = 'own'; return null; }
      return (res) => deny(res, 403, 'NO_CLIENT');
    default:
      return (res) => deny(res, 403, 'NO_RULE');
  }
}

async function routeGuardMiddleware(req, res, next) {
  try {
    if (req.method === 'OPTIONS') return next(); // CORS preflight: answered by cors()
    const url = String(req.originalUrl || req.url || '').split('?')[0];
    const method = req.method === 'HEAD' ? 'GET' : req.method;
    const matches = TABLE.filter((e) => e.method === method && e.regex.test(url));
    if (!matches.length) return next(); // no route: the 404 handler answers
    // The route Express dispatches to, and its URL parameters (services/auditLog.js).
    req.routeEntry = { method: matches[0].method, path: matches[0].path };
    req.routeParams = {};
    const pm = matches[0].regex.exec(url);
    (matches[0].regex.keys || []).forEach((k, i) => {
      if (pm && pm[i + 1] !== undefined) {
        try { req.routeParams[k] = decodeURIComponent(pm[i + 1]); } catch { req.routeParams[k] = pm[i + 1]; }
      }
    });
    for (const e of matches) {
      const refuse = await decide(e.rule, req);
      if (refuse) return refuse(res);
    }
    return next();
  } catch (err) {
    return next(err);
  }
}

module.exports = { routeGuardMiddleware, installRouteGuard, collectRoutes, toRegex };
