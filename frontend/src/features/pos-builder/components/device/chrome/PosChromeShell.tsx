import type { ReactNode } from 'react';

import { isAcross, type HeaderTone, type SidebarSide, type SidebarTone, type SidebarVariant } from '../../../contract/shell';
import { PosBottomBar } from './PosBottomBar';
import { PosFooter } from './PosFooter';
import { PosHeader, type PosHeaderMenuItem } from './PosHeader';
import { PosSidebar } from './PosSidebar';

/**
 * What the POS chrome shows: the data-provider interface of the shell (same pattern
 * as the widgets' `dashboardData.ts` / `salesData.ts`).
 *
 *  - the editor fills it from the document tokens and the preview demo (the
 *    reference user, the demo's navigation) — `BuilderDeviceFrame`;
 *  - the generated POS fills it from the real session (signed-in user and role,
 *    the main process's permissions), the business name and logo of its settings /
 *    app-config.json, the app version, the browser's online state, and the
 *    template's own session actions (lock, switch user, sign out) —
 *    pos-template/src/layout-renderer/DesignShell.jsx.
 */
export interface ChromeData {
  readonly businessName: string;
  readonly logo?: string;
  readonly primaryColor?: string;
  readonly footerText?: string;
  /** The signed-in user (display name, translated role label). */
  readonly user?: { readonly name: string; readonly role: string };
  /** The live clock; absent = a still picture (the editor's edit mode). */
  readonly now?: Date;
  readonly version?: string;
  readonly online?: boolean;
  /** The user menu (POS only). */
  readonly menu?: readonly PosHeaderMenuItem[];
}

/** The navigation the sidebar draws (see `PosSidebar`). */
export interface ChromeNavigation {
  readonly enabledModules: readonly string[];
  readonly activeId?: string;
  readonly onNavigate?: (id: string) => void;
  readonly availablePageIds?: readonly string[];
  readonly allowedIds?: readonly string[];
}

export interface PosChromeShellProps {
  readonly data: ChromeData;
  readonly navigation: ChromeNavigation;
  /** The shell's sidebar style (`document.shell.sidebar`); the rail when absent. */
  readonly sidebar?: SidebarVariant;
  readonly tone?: SidebarTone;
  /** Which side the rail / labeled sidebar sits on (`document.shell.side`); left when absent. */
  readonly side?: SidebarSide;
  /** The header's colour (`document.shell.header`); the card colour when absent. */
  readonly header?: HeaderTone;
  /** The labeled sidebar folded to its icons, and its menu icon pressed (see `PosSidebar`). */
  readonly menuClosed?: boolean;
  readonly onMenuClosedChange?: (closed: boolean) => void;
  /** The page area (scrolls; the layout renderer measures it). */
  readonly children?: ReactNode;
}

/**
 * The POS chrome around a page: the sidebar (`rail` / `labeled`) beside a column of
 * header, the `top` style's navigation bar, the scrolling page area and the footer
 * (or the `bottom` style's menu, in the footer's place).
 * Store-free: everything comes from `data` and `navigation`. Renders a fragment
 * whose two children (sidebar, column) sit in the caller's flex row.
 */
export function PosChromeShell({
  data,
  navigation,
  sidebar = 'rail',
  tone = 'brand',
  side = 'left',
  header = 'light',
  menuClosed,
  onMenuClosedChange,
  children,
}: PosChromeShellProps) {
  const besidePage = !isAcross(sidebar);
  const onRight = besidePage && side === 'right';
  const nav = (
    <PosSidebar
      enabledModules={navigation.enabledModules}
      activeId={navigation.activeId}
      primaryColor={data.primaryColor}
      onNavigate={navigation.onNavigate}
      availablePageIds={navigation.availablePageIds}
      allowedIds={navigation.allowedIds}
      variant={sidebar}
      tone={tone}
      side={onRight ? 'right' : 'left'}
      closed={menuClosed}
      onClosedChange={onMenuClosedChange}
    />
  );
  return (
    <>
      {besidePage && !onRight ? nav : null}
      <div className="flex min-w-0 flex-1 flex-col">
        <PosHeader
          businessName={data.businessName}
          logo={data.logo || undefined}
          primaryColor={data.primaryColor}
          now={data.now}
          userName={data.user?.name}
          userRole={data.user?.role}
          online={data.online}
          menu={data.menu}
          tone={header}
        />
        {sidebar === 'top' ? nav : null}
        <div data-testid="device-frame-canvas-area" className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
          {children}
        </div>
        {sidebar === 'bottom' ? (
          <PosBottomBar {...navigation} tone={tone} footerText={data.footerText} version={data.version} />
        ) : (
          <PosFooter footerText={data.footerText} now={data.now} version={data.version} online={data.online} />
        )}
      </div>
      {onRight ? nav : null}
    </>
  );
}
