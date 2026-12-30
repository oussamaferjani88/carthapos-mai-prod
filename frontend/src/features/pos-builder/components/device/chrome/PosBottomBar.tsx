import { useEffect, useRef, useState } from 'react';
import { Menu } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { SidebarTone } from '../../../contract/shell';
import { POS_BUILDER_NAMESPACE } from '../../../i18n/register';
import { isModuleSetAvailable } from '../../../registry/moduleIds';
import { useMeasuredBox } from '../../../widgets/useMeasuredBox';
import { BRAND_SURFACE, INK_SURFACE } from '../../../widgets/surfaces';
import { CHROME_BOTTOMNAV_HEIGHT } from '../frameSize';
import type { ChromeNavigation } from './PosChromeShell';
import { SIDEBAR_NAV_ITEMS, type SidebarNavItem } from './sidebarNav';

export interface PosBottomBarProps extends ChromeNavigation {
  readonly tone?: SidebarTone;
  readonly footerText?: string;
  readonly version?: string;
}

/** The narrowest key a section's name and icon can be read on. */
const KEY_WIDTH = 124;
/** Room for the till's on-screen keyboard button. */
const KEYBOARD_WIDTH = 66;
/** Room kept at the end for the shop's own footer line. */
const NOTE_WIDTH = 190;

/**
 * The menu along the bottom (the `bottom` shell): large keys, icon and name side by side,
 * under the thumbs of somebody standing at the till. What does not fit is behind « Plus »,
 * never cut off. It takes the footer's place, whose line and version it keeps.
 *
 * Same destinations, gating, rights and test ids as `PosSidebar`; inert without `onNavigate`.
 */
export function PosBottomBar({ enabledModules, activeId, onNavigate, availablePageIds, allowedIds, tone = 'light', footerText, version }: PosBottomBarProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const { ref, width, measured } = useMeasuredBox<HTMLElement>();
  const moreRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return undefined;
    const onPress = (event: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPress);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPress);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const items = SIDEBAR_NAV_ITEMS.filter((item) => isModuleSetAvailable(item.modules, enabledModules) && (!allowedIds || allowedIds.includes(item.id)));
  const targetOf = (item: SidebarNavItem) => item.pageId ?? item.id;
  const current = activeId ?? items[0]?.id ?? 'dashboard';
  const roomy = !measured || width === 0 || width > 1100;
  const room = measured && width > 0 ? Math.max(2, Math.floor((width - KEYBOARD_WIDTH - 16 - (roomy ? NOTE_WIDTH : 0)) / KEY_WIDTH)) : items.length;
  const fits = items.length <= room;
  const shown = fits ? items : items.slice(0, room - 1);
  const rest = fits ? [] : items.slice(room - 1);
  const restActive = rest.some((item) => targetOf(item) === current);

  const color = (active: boolean) => (active ? (tone === 'brand' ? 'var(--pb-text)' : 'var(--pb-primary-text, var(--pb-primary))') : 'var(--pb-muted)');
  const keyClass = 'inline-flex h-full w-full min-w-0 items-center justify-center gap-2 px-2';
  const keyStyle = (active: boolean) => ({
    color: color(active),
    fontFamily: 'inherit',
    fontSize: 14,
    fontWeight: active ? 700 : 600,
    // A mark as well as a colour: the open section is not told by its colour alone.
    boxShadow: active ? 'inset 0 3px 0 currentColor' : undefined,
  });

  const entry = (item: SidebarNavItem, inPanel: boolean) => {
    const Icon = item.icon;
    const active = targetOf(item) === current;
    const label = t(item.labelKey);
    const navigable = onNavigate !== undefined && (availablePageIds?.includes(targetOf(item)) ?? false);
    const className = inPanel ? 'flex h-12 w-full min-w-0 items-center gap-3 rounded-lg px-3 text-start' : keyClass;
    const style = inPanel ? { ...keyStyle(active), boxShadow: undefined, color: active ? color(true) : 'var(--pb-text)' } : keyStyle(active);
    const inside = (
      <>
        <Icon aria-hidden className="h-5 w-5 shrink-0" />
        <span className="truncate">{label}</span>
      </>
    );
    return (
      <li
        key={item.id}
        data-testid={`pos-sidebar-item-${item.id}`}
        data-pb-active={active ? 'true' : undefined}
        title={navigable || !onNavigate ? label : t('chrome.comingSoon')}
        className={inPanel ? 'min-w-0' : 'h-full min-w-0 flex-auto'}
      >
        {navigable ? (
          <button
            type="button"
            data-testid={`pos-sidebar-nav-${item.id}`}
            aria-label={label}
            aria-current={active ? 'page' : undefined}
            className={className}
            style={style}
            onClick={() => {
              setOpen(false);
              onNavigate?.(targetOf(item));
            }}
          >
            {inside}
          </button>
        ) : (
          <span className={className} style={style}>{inside}</span>
        )}
      </li>
    );
  };

  return (
    <nav
      ref={ref}
      data-testid="pos-sidebar"
      data-pb-sidebar="bottom"
      data-pb-tone={tone}
      aria-label={t('chrome.navLabel')}
      className="relative flex shrink-0 items-stretch"
      style={{
        paddingInlineStart: 8,
        // The till's keyboard button sits at the end (the till says how wide it is).
        paddingInlineEnd: 'calc(8px + var(--vk-fab-room, 0px))',
        ...(tone === 'ink' ? INK_SURFACE : tone === 'brand' ? BRAND_SURFACE : null),
        height: CHROME_BOTTOMNAV_HEIGHT,
        minHeight: CHROME_BOTTOMNAV_HEIGHT,
        background: 'var(--pb-surface)',
        color: 'var(--pb-text)',
        borderTop: '1px solid var(--pb-border)',
      }}
    >
      <ul className="m-0 flex min-w-0 flex-1 list-none items-stretch p-0">{shown.map((item) => entry(item, false))}</ul>
      {rest.length > 0 ? (
        <div ref={moreRef} className="relative shrink-0" style={{ width: KEY_WIDTH }}>
          <button
            type="button"
            data-testid="pos-bottom-more"
            aria-haspopup="true"
            aria-expanded={open}
            title={t('chrome.moreItems')}
            onClick={onNavigate ? () => setOpen((value) => !value) : undefined}
            className={keyClass}
            style={keyStyle(restActive)}
          >
            <Menu aria-hidden className="h-5 w-5 shrink-0" />
            <span className="truncate">{t('chrome.more')}</span>
          </button>
          {open ? (
            <ul
              data-testid="pos-bottom-panel"
              className="absolute bottom-full end-0 z-50 m-0 mb-2 grid list-none gap-1 rounded-xl p-2"
              style={{ width: 240, maxHeight: '70vh', overflowY: 'auto', background: 'var(--pb-surface)', border: '1px solid var(--pb-border)', boxShadow: '0 12px 40px rgba(0, 0, 0, 0.28)' }}
            >
              {rest.map((item) => entry(item, true))}
            </ul>
          ) : null}
        </div>
      ) : null}
      {(footerText || version) && roomy ? (
        <span
          data-testid="pos-bottom-note"
          className="flex shrink-0 flex-col items-end justify-center text-end"
          style={{ maxWidth: NOTE_WIDTH, paddingInline: 8, color: 'var(--pb-muted)', fontSize: 11, lineHeight: 1.3 }}
        >
          {footerText ? <span className="w-full truncate">{footerText}</span> : null}
          {version ? <span>{t('chrome.versionLabel', { version })}</span> : null}
        </span>
      ) : null}
    </nav>
  );
}
