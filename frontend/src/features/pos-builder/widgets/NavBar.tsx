import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../i18n/register';
import { MOCK_NAV_ITEMS } from './mockData';
import { cardStyle, truncateStyle } from './styles';

/**
 * `nav-bar` — POS navigation.
 *
 * Mirrors `pos-template/src/config/moduleRoutes.js`: items are canonical nav ids,
 * and the generated POS filters them by the licence's modules. The preview cannot
 * filter (it has no licence), so it shows every item and lets the frame's disabled
 * state stand in for that.
 *
 * At `minSize` (3 columns) labels are dropped and only glyphs remain; the row
 * still scrolls horizontally rather than wrapping, because a wrapped nav eats
 * vertical space the POS needs.
 */
export interface NavBarProps {
  readonly position: 'top' | 'left';
  readonly showLabels: boolean;
  readonly maxItems: number;
}

export function NavBar({ position, showLabels, maxItems }: NavBarProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const items = MOCK_NAV_ITEMS.slice(0, Math.max(1, maxItems));

  return (
    <div
      style={{
        ...cardStyle({ padding: 'calc(var(--pb-pad) / 2)' }),
        display: 'flex',
        flexDirection: position === 'left' ? 'column' : 'row',
        alignItems: 'center',
        gap: 'var(--pb-gap)',
        height: '100%',
        overflowX: 'auto',
        overflowY: 'hidden',
      }}
    >
      {items.map((item) => (
        <span
          key={item.id}
          className="inline-flex shrink-0 items-center"
          style={{
            gap: 'calc(var(--pb-gap) / 2)',
            minHeight: 'var(--pb-target)',
            padding: '0 var(--pb-pad)',
            borderRadius: 'var(--pb-radius)',
            background: 'var(--pb-primary)',
            color: 'var(--pb-on-primary, #FFFFFF)',
          }}
        >
          <span aria-hidden>{item.glyph}</span>
          {/* Labels collapse below ~22rem of box width, glyph-only above that. */}
          {showLabels ? (
            <span className="@[22rem]:inline hidden" style={truncateStyle}>
              {t(item.labelKey)}
            </span>
          ) : null}
        </span>
      ))}
    </div>
  );
}