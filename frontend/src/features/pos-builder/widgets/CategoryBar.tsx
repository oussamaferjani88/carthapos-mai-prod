import { useTranslation } from 'react-i18next';

import { categoryLabel } from './categoryLabel';
import { POS_BUILDER_NAMESPACE } from '../i18n/register';
import { useSales } from './salesData';
import { useSampleShop } from './tradeSamples';
import { cardStyle, truncateStyle } from './styles';

/**
 * `category-bar` — horizontal category scroller above the catalogue.
 *
 * Overflowing items are hidden by scroll rather than wrap: a wrapped category bar
 * pushes the product grid down and the POS operator loses the sell area, which is
 * the screen they use most.
 *
 * IN PREVIEW the pills come from the demo catalogue and drive its filter: the
 * active pill follows `selectedCategory` and a click dispatches `catalog/setCategory`.
 * With no demo mounted (the editor, the gallery, the render tests) the widget falls
 * back to its static mock set, pixel for pixel.
 */
export interface CategoryBarProps {
  readonly showGlyphs: boolean;
  readonly maxItems: number;
}

export function CategoryBar({ showGlyphs, maxItems }: CategoryBarProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const samples = useSampleShop();
  const sales = useSales();
  const cap = Math.max(1, maxItems);

  return (
    <div
      aria-label={t('widgets.categoryBar.name')}
      style={{
        ...cardStyle({ padding: 'calc(var(--pb-pad) / 2)' }),
        display: 'flex',
        alignItems: 'center',
        gap: 'var(--pb-gap)',
        height: '100%',
        overflowX: 'auto',
        overflowY: 'hidden',
      }}
    >
      {sales
        ? // Every family: one left out would put its products out of reach (the row scrolls).
          sales.categories.map((category) => (
              <DemoPill
                key={category}
                category={category}
                active={category === sales.selectedCategory}
                onSelect={() => sales.dispatch({ type: 'catalog/setCategory', category })}
              />
            ))
        : samples.categories.slice(0, cap).map((item, index) => {
            const active = index === 0;
            return (
              <span
                key={item.key}
                data-active={active}
                className="inline-flex shrink-0 items-center"
                style={{
                  gap: 'calc(var(--pb-gap) / 2)',
                  minHeight: 'var(--pb-target)',
                  padding: '0 var(--pb-pad)',
                  // Pill shape: the reference category bar is fully rounded, not the
                  // card radius, so an active filter reads as a chip rather than a
                  // small card.
                  borderRadius: 9999,
                  background: active ? 'var(--pb-primary)' : 'var(--pb-surface)',
                  color: active ? 'var(--pb-on-primary, #FFFFFF)' : 'var(--pb-text)',
                  border: `1px solid ${active ? 'var(--pb-primary)' : 'var(--pb-border)'}`,
                  fontSize: 'calc(var(--pb-font-size) * 0.8)',
                  fontWeight: active ? 600 : 500,
                }}
              >
                {showGlyphs ? (
                  <span aria-hidden style={{ flexShrink: 0 }}>
                    {item.glyph}
                  </span>
                ) : null}
                {/* Glyph-only below ~18rem so the row never gets a half-item cut. */}
                <span className="@[18rem]:inline hidden" style={truncateStyle}>
                  {item.label ?? t(item.key)}
                </span>
              </span>
            );
          })}
    </div>
  );
}

/** A demo pill: a real button so the filter is operable, not a static chip. */
function DemoPill({
  category,
  active,
  onSelect,
}: {
  readonly category: string;
  readonly active: boolean;
  readonly onSelect: () => void;
}) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  return (
    <button
      type="button"
      data-active={active}
      data-testid={`category-pill-${category}`}
      onClick={onSelect}
      className="inline-flex shrink-0 items-center"
      style={{
        minHeight: 'var(--pb-target)',
        padding: '0 var(--pb-pad)',
        borderRadius: 9999,
        background: active ? 'var(--pb-primary)' : 'var(--pb-surface)',
        color: active ? 'var(--pb-on-primary, #FFFFFF)' : 'var(--pb-text)',
        border: `1px solid ${active ? 'var(--pb-primary)' : 'var(--pb-border)'}`,
        fontSize: 'calc(var(--pb-font-size) * 0.8)',
        fontWeight: active ? 600 : 500,
        cursor: 'pointer',
        fontFamily: 'inherit',
      }}
    >
      <span className="truncate" style={truncateStyle}>
        {categoryLabel(category, t)}
      </span>
    </button>
  );
}
