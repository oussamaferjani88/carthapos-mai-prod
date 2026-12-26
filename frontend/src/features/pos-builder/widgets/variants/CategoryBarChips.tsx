import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { useSales } from '../salesData';
import { useSampleShop } from '../tradeSamples';
import { cardStyle, truncateStyle } from '../styles';
import { categoryLabel } from '../categoryLabel';
import type { CategoryBarProps } from '../CategoryBar';
import { categoryColor } from './palette';
import { categoryIcon } from './categoryIcon';

interface Chip {
  readonly key: string;
  readonly label: string;
  readonly all: boolean;
  readonly active: boolean;
  readonly onSelect?: () => void;
}

/**
 * `category-bar` / `chips-icons`: large pill chips, each with an icon and its
 * category colour (the "all" chip uses the brand primary). Same
 * `catalog/setCategory` as the classic bar.
 */
export function CategoryBarChips({ maxItems }: CategoryBarProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const samples = useSampleShop();
  const sales = useSales();
  const cap = Math.max(1, maxItems);

  const chips: readonly Chip[] = sales
    ? // Every family: the row scrolls (one left out would put its products out of reach).
      sales.categories.map((category, index) => ({
          key: category,
          label: categoryLabel(category, t),
          all: index === 0,
          active: category === sales.selectedCategory,
          onSelect: () => sales.dispatch({ type: 'catalog/setCategory', category }),
        }))
    : samples.categories.slice(0, cap).map((item, index) => ({
        key: item.key,
        label: item.label ?? t(item.key),
        all: index === 0,
        active: index === 0,
      }));

  return (
    <div
      aria-label={t('widgets.categoryBar.name')}
      data-pb-variant="chips-icons"
      style={{
        ...cardStyle({ padding: 8 }),
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        height: '100%',
        overflowX: 'auto',
        overflowY: 'hidden',
      }}
    >
      {chips.map((chip) => {
        const color = chip.all ? 'var(--pb-primary)' : categoryColor(chip.label, sales?.categories);
        const Icon = categoryIcon(chip.all ? 'Tout' : chip.label);
        const style = {
          gap: 8,
          minHeight: 44,
          padding: '0 18px 0 8px',
          borderRadius: 9999,
          background: chip.active ? color : `color-mix(in srgb, ${color} 12%, var(--pb-surface))`,
          color: chip.active ? '#ffffff' : 'var(--pb-text)',
          border: `2px solid ${chip.active ? color : `color-mix(in srgb, ${color} 30%, var(--pb-surface))`}`,
          fontSize: 14,
          fontWeight: 700,
          fontFamily: 'inherit',
        } as const;
        const content = (
          <>
            <span
              aria-hidden
              className="inline-flex shrink-0 items-center justify-center"
              style={{
                width: 30,
                height: 30,
                borderRadius: 999,
                background: chip.active ? 'rgba(255,255,255,0.22)' : color,
                color: '#ffffff',
              }}
            >
              <Icon style={{ width: 16, height: 16 }} />
            </span>
            <span style={truncateStyle}>{chip.label}</span>
          </>
        );
        return chip.onSelect ? (
          <button
            key={chip.key}
            type="button"
            data-active={chip.active}
            aria-pressed={chip.active}
            data-testid={`category-pill-${chip.key}`}
            onClick={chip.onSelect}
            className="inline-flex shrink-0 cursor-pointer items-center"
            style={style}
          >
            {content}
          </button>
        ) : (
          <span key={chip.key} data-active={chip.active} className="inline-flex shrink-0 items-center" style={style}>
            {content}
          </span>
        );
      })}
    </div>
  );
}
