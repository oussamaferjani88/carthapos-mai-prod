/**
 * The design's chrome in a generated POS (SHIP_PLAN.md §10, M6): the vendored
 * `PosChromeShell` (the editor's own header, sidebar / top bar and footer) in place of
 * the template's Layout when app-config.json carries a valid layout document.
 *
 * Its `ChromeData` is the POS's, never the demo's:
 *   - the signed-in user (AuthContext) with the template's role labels;
 *   - the business name and logo of app-config.json, as merged with the settings by
 *     `get-app-config` (`config.theme`), else the design's tokens;
 *   - the app version (`config.appVersion`, Electron `app.getVersion()`), the browser's
 *     online state, a live clock;
 *   - the user menu = a customer's return (sales Écriture), then the template's session actions: lock (the same lock screen as the
 *     inactivity timer), switch user and sign out (`logout`).
 * The navigation is designNavigation.js over the main process's `session:access` and
 * the signed licence's modules. The template's theme is still applied
 * (useThemeApplier), so its own pages look right inside the design's chrome.
 */
import { widgetVars } from '../theme/posTheme';
import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { POS_BUILDER_NAMESPACE, PosChromeShell, SIDEBAR_NAV_ITEMS, i18n, pageStyleOf, registerBuilderI18n, tokenVariables } from '../vendor/pos-ui';
import { useAuth } from '../contexts/AuthContext';
import { usePermissions } from '../contexts/PermissionsContext';
import { openRefund } from '../lib/refund';
import { useThemeApplier } from '../hooks/useThemeApplier';
import { mapThemeForApplier } from '../lib/mapThemeForApplier';
import { activeIdFor, navigationFor, DESTINATIONS } from './designNavigation';
import { registerTillLanguages } from './tillLanguages';
import './pos-ui.css';
import { tr } from '@/lib/i18n';

registerBuilderI18n();
registerTillLanguages();

/** The menu folded to its icons, remembered on this till (a locked screen or a restart keeps it). */
const MENU_CLOSED_KEY = 'pos_menu_closed';
function useMenuClosed() {
  const [closed, setClosed] = useState(() => localStorage.getItem(MENU_CLOSED_KEY) === 'true');
  return [closed, (value) => { localStorage.setItem(MENU_CLOSED_KEY, String(value)); setClosed(value); }];
}

/** The template's own role labels (components/POSHeader.jsx). */
export const ROLE_LABEL = { superadmin: tr('Super admin'), admin: tr('Administrateur'), manager: tr('Manager'), cashier: tr('Caissier') };

/** The footer written by the generator (« Powered by … ») in the till's language; the owner's own text as it is. */
const poweredBy = (text) => {
  const name = /^Powered by (.+)$/.exec(text ?? '')?.[1];
  return name ? tr('Powered by {v}', { v: name }) : text || undefined;
};

const t = (key) => i18n.t(key, { ns: POS_BUILDER_NAMESPACE });

/** A nav id's target page id in the sidebar ('products' -> 'stock'), and back. */
export const targetOf = (id) => (id ? SIDEBAR_NAV_ITEMS.find((item) => item.id === id)?.pageId ?? id : undefined);
export const navIdOf = (target) => SIDEBAR_NAV_ITEMS.find((item) => (item.pageId ?? item.id) === target)?.id ?? null;

/** The session's per-module access from the main process; null while loading or refused. */
export function useSessionAccess(api, user) {
  const [access, setAccess] = useState(null);
  useEffect(() => {
    let cancelled = false;
    setAccess(null);
    if (!user || !api?.sessionAccess) return undefined;
    api.sessionAccess().then((value) => { if (!cancelled) setAccess(value); }, () => { if (!cancelled) setAccess(null); });
    return () => { cancelled = true; };
  }, [api, user?.id, user?.role]);
  return access;
}

function useOnline() {
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine !== false);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine !== false);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  return online;
}

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/**
 * @param {{ config: object, document: object, routeEnabled: (route: string) => boolean,
 *   access: object|null, enabledModules: string[], children: import('react').ReactNode }} props
 */
export default function DesignShell({ config, document: layoutDocument, routeEnabled, access, enabledModules, children }) {
  const { user, logout, lock } = useAuth();
  const { canUpdate: canRefund } = usePermissions('sales');
  const navigate = useNavigate();
  const location = useLocation();
  const online = useOnline();
  const now = useClock();
  const [menuClosed, setMenuClosed] = useMenuClosed();
  const theme = config?.theme || {};
  // With a known model the corners and the letters come from the design, like its colours
  // (theme/pageStyle.js): the flat theme would give every model the same ones.
  const applied = mapThemeForApplier(theme);
  if (pageStyleOf(layoutDocument)) {
    delete applied.effects.borderRadius;
    applied.typography.fontFamily = layoutDocument.tokens.typography?.fontFamily ?? applied.typography.fontFamily;
  }
  useThemeApplier(applied);

  const navigation = useMemo(() => navigationFor({ items: SIDEBAR_NAV_ITEMS, access, routeEnabled }), [access, routeEnabled]);
  const tokens = layoutDocument.tokens;
  const variables = useMemo(() => widgetVars(config, tokens, tokenVariables), [config, tokens]);
  const shell = layoutDocument.shell ?? {};

  const data = {
    businessName: theme.businessName || tokens.business?.name || 'POS',
    logo: theme.logo || tokens.business?.logo || undefined,
    primaryColor: tokens.color?.primary,
    footerText: poweredBy(tokens.business?.footerText || theme.footerText),
    user: user ? { name: user.fullName || user.full_name || user.username, role: ROLE_LABEL[user.role] || user.role } : undefined,
    now,
    version: config?.appVersion || undefined,
    online,
    menu: [
      ...(canRefund && navigation.allowed.includes('sales') ? [{ id: 'refund', label: tr('Retour client'), onSelect: () => openRefund() }] : []),
      { id: 'lock', label: t('chrome.userMenu.lock'), onSelect: () => lock?.() },
      { id: 'switch-user', label: t('chrome.userMenu.switchUser'), onSelect: () => logout() },
      { id: 'logout', label: t('chrome.userMenu.logout'), onSelect: () => logout(), danger: true },
    ],
  };

  // The keyboard's button floats over the page: at the end of a menu along the bottom,
  // which leaves it that room, instead of over one of its keys.
  const bottomMenu = shell.sidebar === 'bottom';
  useEffect(() => {
    if (!bottomMenu) return undefined;
    const root = document.documentElement.style;
    const place = { '--vk-fab-end': '12px', '--vk-fab-bottom': '13px', '--vk-fab-room': '66px' };
    Object.entries(place).forEach(([name, value]) => root.setProperty(name, value));
    return () => Object.keys(place).forEach((name) => root.removeProperty(name));
  }, [bottomMenu]);

  return (
    <div
      data-pos-ui=""
      data-testid="design-shell"
      data-pb-sidebar={shell.sidebar || 'rail'}
      data-pb-side={!['top', 'bottom'].includes(shell.sidebar) && shell.side === 'right' ? 'right' : 'left'}
      className="flex h-screen w-full overflow-hidden"
      style={{ ...variables, background: variables['--pb-bg'] }}
    >
      <PosChromeShell
        data={data}
        navigation={{
          // The sidebar speaks target page ids ('products' opens 'stock'); the gate speaks nav ids.
          enabledModules,
          activeId: targetOf(activeIdFor(location.pathname, navigation.landing)),
          onNavigate: (target) => {
            const id = navIdOf(target);
            if (id) navigate(DESTINATIONS[id].route);
          },
          availablePageIds: navigation.available.map(targetOf),
          allowedIds: navigation.allowed,
        }}
        sidebar={shell.sidebar}
        tone={shell.tone}
        side={shell.side}
        header={shell.header}
        menuClosed={menuClosed}
        onMenuClosedChange={setMenuClosed}
      >
        {children}
      </PosChromeShell>
    </div>
  );
}
