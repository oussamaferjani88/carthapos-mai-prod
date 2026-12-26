import { Calendar, ChevronDown } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../../../i18n/register';

import type { HeaderTone } from '../../../contract/shell';
import { BRAND_SURFACE, INK_SURFACE, PAPER_SURFACE } from '../../../widgets/surfaces';
import { dateLocale } from '../../../widgets/dates';
import { CHROME_HEADER_HEIGHT } from '../frameSize';

/**
 * The POS header bar (fixed chrome).
 *
 * `48px` tall, `backgroundColor` with a bottom border (FIDELITY_SPEC §B.2,
 * `POSHeader.jsx:78-196`): the business identity on the left, a date pill and the
 * "system online" pill in the centre, and the signed-in user on the right.
 *
 * TWO THINGS FROM THE OLD PREVIEW ARE DELIBERATELY ABSENT: the "🎭 Mode
 * Prévisualisation" pill and the "• DÉMO" marker. They existed only because the
 * portal preview ran with `isPreviewMode: true`; they are not part of the
 * installed POS (FIDELITY_SPEC §B.2).
 *
 * Fully presentational: every value is a prop, so the frame (which owns the store
 * reads) decides what the shell shows.
 */
export interface PosHeaderProps {
  readonly businessName: string;
  /** Brand logo data URI. When absent the initial of the business name is drawn. */
  readonly logo?: string;
  /** Brand primary colour; falls back to the `--pb-primary` token variable. */
  readonly primaryColor?: string;
  /** Signed-in user's display name; defaults to the `chrome.userName` string. */
  readonly userName?: string;
  /** Signed-in user's role; defaults to the `chrome.roleAdmin` string. */
  readonly userRole?: string;
  /**
   * The instant to render. Defaults to the current time; the frame passes a
   * live one in preview (so the date rolls at midnight) and nothing in edit.
   */
  readonly now?: Date;
  /** Connectivity of the status chip. Defaults to online (the editor never passes it). */
  readonly online?: boolean;
  /**
   * The signed-in user's menu (the generated POS: lock, switch user, sign out).
   * Supplying it turns the user block into a button; the editor omits it, so its
   * header stays an inert picture.
   */
  readonly menu?: readonly PosHeaderMenuItem[];
  /** The bar's colour: the card colour (default), the brand, or ink. */
  readonly tone?: HeaderTone;
}

export interface PosHeaderMenuItem {
  readonly id: string;
  readonly label: string;
  readonly onSelect: () => void;
  /** Drawn in the danger colour (sign out). */
  readonly danger?: boolean;
}

export function PosHeader({
  businessName,
  logo,
  primaryColor,
  userName,
  userRole,
  now,
  online = true,
  menu,
  tone = 'light',
}: PosHeaderProps) {
  const { t, i18n } = useTranslation(POS_BUILDER_NAMESPACE);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menuOpen) return undefined;
    const close = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setMenuOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [menuOpen]);
  const name = userName ?? t('chrome.userName');
  const role = userRole ?? t('chrome.roleAdmin');
  const initials = initialsFor(name);
  const longDate = (now ?? new Date()).toLocaleDateString(dateLocale(i18n.language), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  return (
    <header
      data-testid="pos-header"
      className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--pb-border)] bg-[var(--pb-surface)] px-6"
      data-pb-tone={tone}
      style={{ ...(tone === 'brand' ? BRAND_SURFACE : tone === 'ink' ? INK_SURFACE : null), height: CHROME_HEADER_HEIGHT }}
    >
      {/* Left — logo + business name */}
      <div className="flex min-w-0 items-center gap-3">
        {logo ? (
          <img
            data-testid="pos-header-logo"
            src={logo}
            alt={businessName}
            className="h-8 w-8 shrink-0 rounded-lg border object-cover"
          />
        ) : (
          <div
            data-testid="pos-header-logo-placeholder"
            aria-hidden
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border bg-[color-mix(in_srgb,var(--pb-text)_6%,var(--pb-surface))] text-sm font-bold text-[var(--pb-text)]"
          >
            {businessName.trim().charAt(0).toUpperCase()}
          </div>
        )}
        <span className="truncate text-sm font-semibold text-[var(--pb-text)]">{businessName}</span>
      </div>

      {/* Centre — date + system status */}
      <div className="hidden items-center gap-4 md:flex">
        <span
          data-testid="pos-header-date"
          className="flex items-center gap-1.5 rounded-full bg-[color-mix(in_srgb,var(--pb-text)_6%,var(--pb-surface))] px-3 py-1 text-xs text-[var(--pb-muted)]"
        >
          <Calendar className="h-3.5 w-3.5" aria-hidden />
          {longDate}
        </span>
        {online ? (
          <span
            data-testid="pos-header-status"
            className="flex items-center gap-1.5 rounded-full bg-[color-mix(in_srgb,var(--pb-success)_14%,var(--pb-surface))] px-3 py-1 text-xs font-medium text-[var(--pb-success)]"
          >
            <span className="h-2 w-2 rounded-full bg-[var(--pb-success)]" aria-hidden />
            {t('chrome.systemOnline')}
          </span>
        ) : (
          <span
            data-testid="pos-header-status"
            data-offline="true"
            className="flex items-center gap-1.5 rounded-full bg-[color-mix(in_srgb,var(--pb-text)_6%,var(--pb-surface))] px-3 py-1 text-xs font-medium text-[var(--pb-muted)]"
          >
            <span className="h-2 w-2 rounded-full bg-[var(--pb-muted)]" aria-hidden />
            {t('chrome.systemOffline')}
          </span>
        )}
      </div>

      {/* Right — signed-in user (a menu button when the POS supplies actions) */}
      <div ref={menuRef} className="relative flex shrink-0 items-center">
        {menu ? (
          <button
            type="button"
            data-testid="pos-header-user"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((open) => !open)}
            className="flex items-center gap-2 rounded-xl p-1 hover:bg-[color-mix(in_srgb,var(--pb-text)_6%,transparent)]"
          >
            <UserBlock name={name} role={role} initials={initials} primaryColor={tone === 'brand' ? 'rgba(0, 0, 0, 0.28)' : primaryColor} />
          </button>
        ) : (
          <div className="flex items-center gap-2">
            <UserBlock name={name} role={role} initials={initials} primaryColor={tone === 'brand' ? 'rgba(0, 0, 0, 0.28)' : primaryColor} />
          </div>
        )}
        {menu && menuOpen ? (
          <div
            role="menu"
            data-testid="pos-header-menu"
            className="absolute end-0 top-full z-50 mt-2 w-56 rounded-xl border border-[var(--pb-border)] bg-[var(--pb-surface)] py-1.5 shadow-xl"
            // The menu opens over the page: plain paper, not the bar's colour.
            style={tone === 'light' ? undefined : PAPER_SURFACE}
          >
            {menu.map((item) => (
              <button
                key={item.id}
                type="button"
                role="menuitem"
                data-testid={`pos-header-menu-${item.id}`}
                onClick={() => {
                  setMenuOpen(false);
                  item.onSelect();
                }}
                className={`flex w-full items-center px-3 py-2.5 text-start text-sm hover:bg-[color-mix(in_srgb,var(--pb-text)_6%,transparent)] ${item.danger ? 'text-[var(--pb-danger)]' : 'text-[var(--pb-text)]'}`}
              >
                {item.label}
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </header>
  );
}

/** Avatar initials, name and role badge (the same markup with or without a menu). */
function UserBlock({
  name,
  role,
  initials,
  primaryColor,
}: {
  readonly name: string;
  readonly role: string;
  readonly initials: string;
  readonly primaryColor?: string;
}) {
  return (
    <>
      <span
        data-testid="pos-header-avatar"
        className="flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold text-white"
        style={{ background: primaryColor ?? 'var(--pb-primary)' }}
      >
        {initials}
      </span>
      <span className="hidden flex-col text-start md:flex">
        <span className="text-sm text-[var(--pb-text)]" data-testid="pos-header-user-name">{name}</span>
        <span
          data-testid="pos-header-user-role"
          className="inline-block w-fit rounded-full bg-[color-mix(in_srgb,var(--pb-danger)_14%,var(--pb-surface))] px-1.5 py-0.5 text-[10px] font-medium text-[var(--pb-danger)]"
        >
          {role}
        </span>
      </span>
      <ChevronDown className="h-3.5 w-3.5 text-[var(--pb-muted)]" aria-hidden />
    </>
  );
}

/** Up to two initials from a display name, e.g. "Admin Principal" -> "AP". */
function initialsFor(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  return words
    .slice(0, 2)
    .map((word) => word[0]!.toUpperCase())
    .join('');
}
