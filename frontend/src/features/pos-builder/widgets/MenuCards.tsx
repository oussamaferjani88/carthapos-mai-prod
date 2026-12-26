import { Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../i18n/register';
import { iconFor, isKnownIcon } from './icons';
import { MENU_CARD_TINTS, MOCK_SETTINGS_MENU } from './mockData';
import { EmptyState } from './primitives';
import { cardStyle, clampStyle, mutedTextStyle } from './styles';

/**
 * `menu-cards` — a landing grid of section cards: an icon chip, a title and a
 * one-line description. Mirrors the Paramètres landing screen
 * (`pos-template/src/pages/Settings.jsx`'s `activeModule === null` view) —
 * the page an operator actually sees first, not the per-section forms behind
 * each card, same "preview the primary view" scoping as every other
 * reference page this phase covers.
 *
 * STATIC ONLY: the search box is decorative (same convention as
 * `stock-table`'s inert search with no demo mounted), and a card click does
 * nothing — there is nowhere for it to navigate inside a one-page preview.
 */

export interface MenuCardsProps {
  readonly title: string;
  readonly showSearch: boolean;
}

export function MenuCards({ title, showSearch }: MenuCardsProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const heading = title.trim() || t('widgets.menuCards.name');

  return (
    <div
      aria-label={heading}
      data-testid="menu-cards"
      className="flex flex-col overflow-hidden"
      style={cardStyle({
        height: '100%',
        padding: 4,
        border: 'none',
        background: 'transparent',
        boxShadow: 'none',
        gap: 'var(--pb-gap)',
      })}
    >
      <strong className="shrink-0 truncate" style={{ fontSize: 'calc(var(--pb-font-size) * var(--pb-type-scale) * 1.6)', lineHeight: 1.2 }}>
        {heading}
      </strong>

      {showSearch ? (
        <div className="relative shrink-0">
          <Search
            aria-hidden
            size={14}
            style={{
              position: 'absolute',
              insetInlineStart: 10,
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--pb-muted)',
            }}
          />
          <input
            type="search"
            aria-label={t('widgets.menuCards.searchPlaceholder')}
            placeholder={t('widgets.menuCards.searchPlaceholder')}
            readOnly
            className="w-full"
            style={{
              ...mutedTextStyle({}),
              paddingInline: '28px calc(var(--pb-pad) / 2)',
              height: 44,
              borderRadius: 'var(--pb-radius)',
              border: '1px solid var(--pb-border)',
              background: 'var(--pb-surface)',
            }}
          />
        </div>
      ) : null}

      {MOCK_SETTINGS_MENU.length === 0 ? (
        <EmptyState label={t('widgets.menuCards.empty')} />
      ) : (
        <div
          className="grid min-h-0 flex-1 overflow-hidden"
          style={{
            gridTemplateColumns: 'repeat(auto-fill, minmax(min(300px, 100%), 1fr))',
            gap: 'var(--pb-gap)',
            alignContent: 'start', gridAutoRows: 'max-content',
          }}
        >
          {MOCK_SETTINGS_MENU.map((item) => (
            <MenuCardItemView key={item.id} id={item.id} title={item.title} description={item.description} icon={item.icon} tint={item.tint} />
          ))}
        </div>
      )}
    </div>
  );
}

function MenuCardItemView({
  id,
  title,
  description,
  icon,
  tint,
}: {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly icon: string;
  readonly tint: keyof typeof MENU_CARD_TINTS;
}) {
  const Icon = isKnownIcon(icon) ? iconFor(icon) : undefined;
  const color = MENU_CARD_TINTS[tint];

  return (
    <article
      data-testid={`menu-card-${id}`}
      className="flex min-w-0 items-start overflow-hidden"
      style={{
        gap: 14,
        padding: 18,
        border: '1px solid var(--pb-border)',
        borderRadius: 'var(--pb-radius)',
        background: 'var(--pb-surface)',
      }}
    >
      <div
        aria-hidden
        className="flex shrink-0 items-center justify-center"
        style={{ width: 44, height: 44, borderRadius: 'var(--pb-radius)', background: `color-mix(in srgb, ${color} 15%, var(--pb-surface))` }}
      >
        {Icon ? <Icon size={22} style={{ color: `color-mix(in srgb, ${color} 80%, var(--pb-text))` }} /> : null}
      </div>
      <div className="min-w-0">
      <strong className="block truncate" style={{ fontSize: 16, lineHeight: 1.4 }}>
        {title}
      </strong>
      <span
        className="min-w-0"
        style={mutedTextStyle({ fontSize: 14, ...clampStyle(2) })}
      >
        {description}
      </span>
      </div>
    </article>
  );
}
