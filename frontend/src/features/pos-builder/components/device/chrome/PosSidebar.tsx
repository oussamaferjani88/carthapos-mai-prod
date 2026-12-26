import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Menu, Shield } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../../../i18n/register';
import { isModuleSetAvailable } from '../../../registry/moduleIds';
import type { SidebarSide, SidebarTone, SidebarVariant } from '../../../contract/shell';

import { INK_SURFACE } from '../../../widgets/surfaces';
import { CHROME_TOPNAV_HEIGHT, sidebarWidthFor } from '../frameSize';
import { SIDEBAR_NAV_ITEMS } from './sidebarNav';

/**
 * The POS navigation (fixed chrome), in the shell's sidebar style.
 *
 *   rail     the reference POS: a `64px` icon-only rail painted in the brand
 *            primary colour (FIDELITY_SPEC §B.1, `POSNavbar.jsx:141-194`); its menu
 *            icon opens it over the page, with the name next to every icon
 *   labeled  the same rail, wider, with the label next to every icon; its menu icon
 *            closes it down to the icons (the page takes the room) and opens it again
 *   top      a horizontal bar under the header (the frame places it there)
 *
 * It is NOT a grid widget: `BuilderDeviceFrame` paints it outside the editable
 * grid, so the operator can never drag it and the grid can never widen under it.
 * Every variant keeps the same test ids, so navigation works and is tested the
 * same way in all three.
 *
 * The destinations live in `sidebarNav.ts`; gating uses the SAME
 * `isModuleSetAvailable` the canvases use, so the navigation shows exactly the
 * items the licence enables and can never disagree with the previewed POS.
 */
export interface PosSidebarProps {
  /** Canonical module ids the licence enables; gates the module-only items. */
  readonly enabledModules: readonly string[];
  /** The nav id drawn as active. Defaults to the first item. */
  readonly activeId?: string;
  /** Brand primary colour; falls back to the `--pb-primary` token variable. */
  readonly primaryColor?: string;
  /**
   * Called with a nav id when its item is clicked. Supplying it turns the rail
   * into a live control (the preview). OMIT it in the editor, where the rail is
   * a faithful-but-inert preview of the shell.
   */
  readonly onNavigate?: (id: string) => void;
  /**
   * Nav ids that map to a page the app can actually show. Items outside it stay
   * visible but inert, with a "coming soon" tooltip, so the rail never hides a
   * destination the client's POS has. Only consulted when `onNavigate` is given.
   */
  readonly availablePageIds?: readonly string[];
  /**
   * Nav ids the signed-in user may open (Preview RBAC). Items outside it are not
   * shown at all, like the template's navbar; absent: no filtering (Edit).
   */
  readonly allowedIds?: readonly string[];
  /** The shell's sidebar style; the rail when absent. */
  readonly variant?: SidebarVariant;
  /** Brand (primary background) or light (white, like the header). */
  readonly tone?: SidebarTone;
  /** The side the sidebar sits on: the light tone's border faces the page. */
  readonly side?: SidebarSide;
  /** `labeled` only: closed down to its icons. Absent: the sidebar keeps this itself. */
  readonly closed?: boolean;
  /** `labeled` only: its menu icon was pressed. */
  readonly onClosedChange?: (closed: boolean) => void;
}

/** The light tone's chrome colours: the design's surface, border and text, like the header (dark in a dark design). */
const LIGHT = { background: 'var(--pb-surface)', border: 'var(--pb-border)', text: 'var(--pb-text)', muted: 'var(--pb-muted)' } as const;

/** The rail opened from its menu icon: wide enough for the longest section name. */
const OPEN_RAIL_WIDTH = 224;

/** Less than an item: its lower edge, or the arrow's own height, hides nothing. */
const MORE_SLACK = 12;

/** Whether items are hidden past the end of the list, and one touch to bring them up. */
function useMoreItems(horizontal: boolean, count: number, labeled: boolean) {
  const listRef = useRef<HTMLUListElement>(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    const list = listRef.current;
    if (!list) return undefined;
    const measure = () => setMore(horizontal
      ? list.scrollWidth - list.clientWidth - Math.abs(list.scrollLeft) > MORE_SLACK
      : list.scrollHeight - list.clientHeight - list.scrollTop > MORE_SLACK);
    measure();
    list.addEventListener('scroll', measure, { passive: true });
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(list);
    return () => {
      list.removeEventListener('scroll', measure);
      observer?.disconnect();
    };
  }, [horizontal, count, labeled]);
  const showMore = () => {
    const list = listRef.current;
    list?.scrollBy(horizontal ? { left: list.clientWidth * (getComputedStyle(list).direction === 'rtl' ? -0.7 : 0.7), behavior: 'smooth' } : { top: list.clientHeight * 0.7, behavior: 'smooth' });
  };
  return { listRef, more, showMore };
}

export function PosSidebar({
  enabledModules,
  activeId,
  primaryColor,
  onNavigate,
  availablePageIds,
  variant = 'rail',
  tone = 'brand',
  side = 'left',
  allowedIds,
  closed: closedProp,
  onClosedChange,
}: PosSidebarProps) {
  // Ink is the light menu on a dark panel: same drawing, other surface.
  const ink = tone === 'ink';
  const light = tone === 'light' || ink;
  const primary = primaryColor ?? 'var(--pb-primary)';
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const items = SIDEBAR_NAV_ITEMS.filter(
    (item) => isModuleSetAvailable(item.modules, enabledModules) && (!allowedIds || allowedIds.includes(item.id)),
  );
  const current = activeId ?? items[0]?.id ?? 'dashboard';
  const horizontal = variant === 'top';
  // The rail's menu icon shows the names over the page, which keeps its place and size.
  const canOpen = variant === 'rail' && onNavigate !== undefined;
  // The labeled menu's icon folds it to the icons, beside the page, until pressed again.
  const canClose = variant === 'labeled' && onNavigate !== undefined;
  const [ownClosed, setOwnClosed] = useState(false);
  const closed = canClose && (closedProp ?? ownClosed);
  const [opened, setOpened] = useState(false);
  const open = canOpen && opened;
  const navRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!open) return undefined;
    const onPress = (event: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(event.target as Node)) setOpened(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpened(false);
    };
    document.addEventListener('mousedown', onPress);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPress);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  const labeled = (variant !== 'rail' && !closed) || open;
  const railWidth = sidebarWidthFor(closed ? 'rail' : variant);
  const toggle = () => {
    if (canOpen) setOpened((value) => !value);
    else {
      setOwnClosed(!closed);
      onClosedChange?.(!closed);
    }
  };
  const width = open ? OPEN_RAIL_WIDTH : railWidth;
  // Opened, icons keep the rail's size and place: nothing moves under the finger.
  const iconClass = labeled && !open ? 'h-4 w-4 shrink-0' : 'h-5 w-5 shrink-0';

  const { listRef, more, showMore } = useMoreItems(horizontal, items.length, labeled);
  const MoreIcon = horizontal ? ChevronRight : ChevronDown;

  const list = (
    <ul
      ref={listRef}
      style={{ scrollbarWidth: 'none' }}
      className={
        // A licence with many sector screens can list more items than fit: the list
        // first closes up (`shrink`), then scrolls (scrollbar hidden, an arrow says there is
        // more) rather than cutting the last ones off (`relative`: the hidden labels scroll with it, not the window).
        horizontal
          ? 'relative flex min-w-0 flex-1 items-center gap-1 overflow-x-auto overflow-y-hidden px-2'
          : labeled
            ? 'relative flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto overflow-x-hidden px-2 py-2'
            : 'relative flex min-h-0 flex-1 flex-col items-center gap-0.5 overflow-y-auto overflow-x-hidden py-2'
      }
    >
      {items.map((item) => {
        const Icon = item.icon;
        // An item may target a page whose id differs from its own (`products`
        // shows the `stock` page); active/navigable follow the target page.
        const targetId = item.pageId ?? item.id;
        const active = targetId === current;
        const label = t(item.labelKey);
        const navigable =
          onNavigate !== undefined && (availablePageIds?.includes(targetId) ?? false);
        const boxStyle = light
          ? active
            ? ink
              ? { background: primary, color: 'var(--pb-on-primary, #FFFFFF)', boxShadow: 'inset 0 0 0 1px rgba(255, 255, 255, 0.16)' }
              : { background: `color-mix(in srgb, ${primary} 14%, var(--pb-surface))`, color: 'var(--pb-primary-text)' }
            : { color: LIGHT.muted }
          : active
            // 14% white: at 20% the active item measured 2.78:1 (icon) and 4.47:1 (label)
            // against white on the brand colours of Classique and Epure.
            ? { background: 'rgba(255, 255, 255, 0.14)', color: '#ffffff' }
            // 92% white: at 80% the rail icons (the only identifier in rail mode) measured
            // 2.92:1 on the Classique blue, under the 3:1 for graphics.
            : { color: 'rgba(255, 255, 255, 0.92)' };
        const itemClass = labeled
          ? `flex ${open ? 'h-10' : 'h-9'} min-w-0 items-center rounded-lg ${horizontal ? 'shrink-0' : 'min-h-8 shrink'}`
          : 'flex h-10 min-h-8 w-10 shrink items-center justify-center rounded-lg';
        const content = labeled ? (
          <>
            <Icon className={iconClass} aria-hidden />
            <span className="truncate text-[13px] font-medium">{label}</span>
          </>
        ) : (
          <>
            <Icon className="h-5 w-5" aria-hidden />
            <span className="sr-only">{label}</span>
          </>
        );
        const innerClass = labeled
          ? `flex h-full w-full min-w-0 items-center rounded-lg text-start ${open ? 'gap-3 px-3.5' : 'gap-2 px-3'}`
          : 'flex h-full w-full items-center justify-center rounded-lg';
        return (
          <li
            key={item.id}
            data-testid={`pos-sidebar-item-${item.id}`}
            data-pb-active={active ? 'true' : undefined}
            title={navigable || !onNavigate ? label : t('chrome.comingSoon')}
            className={itemClass}
            style={boxStyle}
          >
            {navigable ? (
              <button
                type="button"
                data-testid={`pos-sidebar-nav-${item.id}`}
                aria-label={label}
                aria-current={active ? 'page' : undefined}
                onClick={() => {
                  setOpened(false);
                  onNavigate?.(targetId);
                }}
                className={innerClass}
              >
                {content}
              </button>
            ) : (
              <span className={innerClass}>
                {labeled ? (
                  <>
                    <Icon className={iconClass} aria-hidden />
                    <span className="truncate text-[13px] font-medium" aria-hidden>
                      {label}
                    </span>
                    <span className="sr-only">
                      {onNavigate ? `${label} — ${t('chrome.comingSoon')}` : label}
                    </span>
                  </>
                ) : (
                  <>
                    <Icon className="h-5 w-5" aria-hidden />
                    <span className="sr-only">
                      {onNavigate ? `${label} — ${t('chrome.comingSoon')}` : label}
                    </span>
                  </>
                )}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
  const moreButton = more ? (
    <button
      type="button"
      data-testid="pos-sidebar-more"
      aria-label={t('chrome.moreItems')}
      title={t('chrome.moreItems')}
      onClick={showMore}
      className={`flex shrink-0 items-center justify-center ${horizontal ? 'h-full w-9 border-s' : 'h-8 w-full border-t'} ${light ? '' : 'border-white/20'}`}
      style={light ? { borderColor: LIGHT.border } : undefined}
    >
      <MoreIcon className="h-5 w-5" aria-hidden />
    </button>
  ) : null;

  if (horizontal) {
    return (
      <nav
        data-testid="pos-sidebar"
        data-pb-sidebar="top"
        data-pb-tone={tone}
        aria-label={t('chrome.navLabel')}
        className={`flex shrink-0 items-center ${light ? '' : 'text-white'}`}
        style={{
          ...(ink ? INK_SURFACE : null),
          height: CHROME_TOPNAV_HEIGHT,
          minHeight: CHROME_TOPNAV_HEIGHT,
          ...(light
            ? { background: LIGHT.background, color: LIGHT.text, borderBottom: `1px solid ${LIGHT.border}` }
            : { background: primary }),
        }}
      >
        {list}
        {moreButton}
      </nav>
    );
  }

  return (
    <nav
      ref={navRef}
      data-testid="pos-sidebar"
      data-pb-sidebar={variant}
      data-pb-open={open ? 'true' : undefined}
      data-pb-closed={closed ? 'true' : undefined}
      data-pb-tone={tone}
      data-pb-side={side}
      aria-label={t('chrome.navLabel')}
      className={`flex shrink-0 flex-col ${light ? '' : 'text-white'}`}
      style={{
        ...(ink ? INK_SURFACE : null),
        width,
        minWidth: width,
        ...(open
          ? {
              position: 'relative',
              zIndex: 40,
              [side === 'right' ? 'marginInlineStart' : 'marginInlineEnd']: railWidth - width,
              boxShadow: '0 0 32px rgba(0, 0, 0, 0.35)',
            }
          : null),
        ...(light
          ? {
              background: LIGHT.background,
              color: LIGHT.text,
              [side === 'right' ? 'borderInlineStart' : 'borderInlineEnd']: `1px solid ${LIGHT.border}`,
            }
          : { background: primary }),
      }}
    >
      {canOpen || canClose ? (
        <button
          type="button"
          data-testid="pos-sidebar-toggle"
          aria-label={t('chrome.menu')}
          aria-expanded={labeled}
          title={t('chrome.menu')}
          onClick={toggle}
          className={`flex h-12 w-full shrink-0 items-center border-b ${light ? '' : 'border-white/20'} ${open ? 'gap-3 px-[22px]' : labeled ? 'gap-2 px-4' : 'justify-center'}`}
          style={light ? { borderColor: LIGHT.border } : undefined}
        >
          <Menu className={`h-5 w-5 shrink-0 ${light ? '' : 'text-white'}`} aria-hidden />
          {labeled ? <span className="truncate text-[13px] font-semibold">{t('chrome.menu')}</span> : null}
        </button>
      ) : (
        <div
          className={`flex h-12 shrink-0 items-center border-b ${light ? '' : 'border-white/20'} ${labeled ? 'gap-2 px-4' : 'justify-center'}`}
          style={light ? { borderColor: LIGHT.border } : undefined}
          aria-hidden
        >
          <Menu className={`h-5 w-5 ${light ? '' : 'text-white'}`} />
          {labeled ? <span className="truncate text-[13px] font-semibold">{t('chrome.menu')}</span> : null}
        </div>
      )}

      {list}
      {moreButton}

      <div
        className={`flex h-10 shrink-0 items-center justify-center border-t ${light ? '' : 'border-white/20'}`}
        style={light ? { borderColor: LIGHT.border } : undefined}
      >
        <Shield
          className={`h-4 w-4 ${light ? '' : 'text-white/90'}`}
          style={light ? { color: LIGHT.muted } : undefined}
          role="img"
          aria-label={t('chrome.shield')}
        />
      </div>
    </nav>
  );
}
