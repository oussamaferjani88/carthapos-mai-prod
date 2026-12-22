/**
 * Hosts the preview demo's state. The frame mounts it ONLY in preview mode, so
 * the editor keeps using the builder document and the demo stays a runtime layer
 * that the edit canvas never sees.
 */

import { useContext, useEffect, useLayoutEffect, useMemo, useReducer, useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { POS_BUILDER_NAMESPACE } from '../i18n/register';
import { TradeContext } from '../widgets/tradeSamples';
import { DashboardDataContext, demoDashboardData } from '../widgets/dashboardData';
import { DemoDispatchContext, DemoStateContext, useDemoState } from './demoContext';
import { createInitialDemoState, demoReducer, type DemoNoticeCode } from './demoState';

/** i18n key per notice code. */
const NOTICE_KEYS: Readonly<Record<DemoNoticeCode, string>> = {
  'out-of-stock': 'demo.noticeOutOfStock',
  'stock-limit': 'demo.noticeStockLimit',
  'invalid-quantity': 'demo.noticeInvalidQuantity',
  'empty-cart': 'demo.noticeEmptyCart',
  'hold-limit': 'demo.noticeHoldLimit',
  'no-held': 'demo.noticeNoHeld',
  'sent-to-kitchen': 'demo.noticeSentToKitchen',
  'nothing-to-send': 'demo.noticeNothingToSend',
  'split-paid': 'demo.noticeSplitPaid',
  'not-authorised': 'rbac.notices.notAuthorised',
  'cannot-manage-users': 'rbac.notices.cannotManageUsers',
  'protected-user': 'rbac.notices.protectedUser',
  'cannot-change-self': 'rbac.notices.cannotChangeSelf',
  'role-not-allowed': 'rbac.notices.roleNotAllowed',
  'invalid-name': 'rbac.notices.invalidName',
  'invalid-email': 'rbac.notices.invalidEmail',
  'email-taken': 'rbac.notices.emailTaken',
  'user-inactive': 'rbac.notices.userInactive',
  'user-created': 'rbac.notices.userCreated',
  'user-updated': 'rbac.notices.userUpdated',
  'user-deleted': 'rbac.notices.userDeleted',
  'permissions-saved': 'rbac.notices.permissionsSaved',
};

export interface DemoProviderProps {
  readonly children: ReactNode;
  /** Page shown first; the frame passes the document's active page. */
  readonly initialPageId?: string;
}

export function DemoProvider({ children, initialPageId }: DemoProviderProps) {
  const [state, dispatch] = useReducer(demoReducer, initialPageId, createInitialDemoState);
  // The Dashboard widgets' data provider: the demo's figures.
  const dashboard = useMemo(() => demoDashboardData(state), [state]);

  return (
    <DemoStateContext.Provider value={state}>
      <DemoDispatchContext.Provider value={dispatch}>
        <DashboardDataContext.Provider value={dashboard}>
          <DemoToaster />
          {children}
        </DashboardDataContext.Provider>
      </DemoDispatchContext.Provider>
    </DemoStateContext.Provider>
  );
}

export interface PreviewDemoHostProps {
  /** True while the editor previews: only then is the demo visible to its children. */
  readonly active: boolean;
  /** The page a new session opens on. */
  readonly pageId: string;
  /** The licence's enabled modules, for the permission checklist. */
  readonly enabledModules?: readonly string[];
  readonly children: ReactNode;
}

/**
 * The demo for the WHOLE editor shell, so the top bar ("Voir en tant que") and the
 * POS frame share one session. Always mounted (so switching between Edit and
 * Preview never remounts the editor); it exposes the demo only while `active`,
 * and every entry into Preview starts a fresh session on `pageId`, exactly like
 * the frame's own provider did.
 */
export function PreviewDemoHost({ active, pageId, enabledModules = [], children }: PreviewDemoHostProps) {
  const trade = useContext(TradeContext);
  const [state, dispatch] = useReducer(demoReducer, pageId, (page) => createInitialDemoState(page, enabledModules, trade));
  const wasActive = useRef(active);

  // Before paint, so a new session never shows the previous one for a frame.
  useLayoutEffect(() => {
    if (active && !wasActive.current) dispatch({ type: 'demo/start', pageId, enabledModules, trade });
    wasActive.current = active;
  }, [active, pageId, enabledModules, trade]);

  const dashboard = useMemo(() => (active ? demoDashboardData(state) : null), [active, state]);

  return (
    <DemoStateContext.Provider value={active ? state : null}>
      <DemoDispatchContext.Provider value={active ? dispatch : null}>
        <DashboardDataContext.Provider value={dashboard}>
          {active ? <DemoToaster /> : null}
          {children}
        </DashboardDataContext.Provider>
      </DemoDispatchContext.Provider>
    </DemoStateContext.Provider>
  );
}

/**
 * Surfaces the demo's notices as translated toasts.
 *
 * A reducer cannot call a toast, so a notice carries a monotonic `seq`; this
 * watcher fires once per new sequence. One stable `id` means repeated refusals
 * replace the toast instead of burying the preview under duplicates.
 */
function DemoToaster() {
  const state = useDemoState();
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const lastSeq = useRef(0);
  const notice = state.notice;

  useEffect(() => {
    if (!notice || notice.seq === lastSeq.current) return;
    lastSeq.current = notice.seq;
    toast(t(NOTICE_KEYS[notice.code]), { id: 'pb-demo-notice' });
  }, [notice, t]);

  return null;
}
