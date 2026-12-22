import { useCallback } from 'react';

import type { Page } from '../../contract/layoutDocument';
import { useDemo } from '../../demo/demoContext';
import { selectCurrentUser } from '../../demo/demoState';
import { canAccessPage, canWritePage, landingPageFor, type DemoUser } from '../../demo/rbac';
import { useBuilderDispatch, useBuilderState } from '../../store/builderContext';
import { currentDocument } from '../../store/reducer';
import { SIDEBAR_NAV_ITEMS } from '../device/chrome/sidebarNav';

/**
 * Preview access control: which pages the demo user may open, where they land,
 * and navigation that keeps the demo and the editor's current page together.
 * Kept in a `.ts` module so the components stay component-only.
 */

/** The destination a page is gated by: its nav target, else its own id. */
export function destinationOf(page: Pick<Page, 'pageId' | 'requiresModule'>): string {
  return page.requiresModule ?? page.pageId;
}

/** The document's page ids in sidebar order (sidebar destinations first, then the rest). */
export function previewPageOrder(pages: readonly Pick<Page, 'pageId'>[]): readonly string[] {
  const ids = pages.map((page) => page.pageId);
  const navOrder = SIDEBAR_NAV_ITEMS.map((item) => item.pageId ?? item.id).filter((id) => ids.includes(id));
  return [...navOrder, ...ids.filter((id) => !navOrder.includes(id))];
}

export interface PreviewAccess {
  /** The demo user, or undefined outside Preview (no RBAC in Edit). */
  readonly user: DemoUser | undefined;
  /** True only inside Preview, where RBAC applies. */
  readonly active: boolean;
  /** Page ids in sidebar order. */
  readonly pageIds: readonly string[];
  readonly canOpen: (page: Pick<Page, 'pageId' | 'requiresModule'>) => boolean;
  readonly canWrite: (page: Pick<Page, 'pageId' | 'requiresModule'>) => boolean;
  /** Where `user` (default: the current one) starts; null when nothing is allowed. */
  readonly landingFor: (user?: DemoUser) => string | null;
  /** Opens a page in the demo and on the editor's canvas, together (UI-only). */
  readonly navigate: (pageId: string) => void;
}

export function usePreviewAccess(): PreviewAccess {
  const demo = useDemo();
  const dispatch = useBuilderDispatch();
  const pages = currentDocument(useBuilderState()).pages;
  const user = demo ? selectCurrentUser(demo.state) : undefined;
  const pageIds = previewPageOrder(pages);
  const byId = (id: string) => pages.find((page) => page.pageId === id);
  const demoDispatch = demo?.dispatch;

  const navigate = useCallback(
    (pageId: string) => {
      demoDispatch?.({ type: 'nav/goto', pageId });
      // UI-only: selects the page the preview shows without touching the document.
      dispatch({ type: 'ui/setCurrentPage', pageId });
    },
    [demoDispatch, dispatch],
  );

  return {
    user,
    active: demo !== null,
    pageIds,
    canOpen: (page) => !demo || canAccessPage(user, destinationOf(page)),
    canWrite: (page) => !demo || canWritePage(user, destinationOf(page)),
    landingFor: (target = user) => {
      const gated = pageIds.map((id) => destinationOf(byId(id) ?? { pageId: id }));
      const landing = landingPageFor(target, gated);
      return landing === null ? null : pageIds[gated.indexOf(landing)] ?? null;
    },
    navigate,
  };
}
