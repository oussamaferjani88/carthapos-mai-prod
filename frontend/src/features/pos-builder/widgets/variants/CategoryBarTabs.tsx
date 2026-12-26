import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { useSales } from '../salesData';
import { useSampleShop } from '../tradeSamples';
import { cardStyle, truncateStyle } from '../styles';
import { categoryLabel } from '../categoryLabel';
import type { CategoryBarProps } from '../CategoryBar';
import { categoryColor } from './palette';

interface Tab {
  readonly key: string;
  readonly label: string;
  readonly all: boolean;
  readonly active: boolean;
  readonly onSelect?: () => void;
}

/**
 * `category-bar` / `tabs`: large solid tabs, 48px high, sharing the bar's width.
 * A category tab wears its colour (the same one its menu buttons wear); the
 * active tab is solid, the others a tint with a coloured underline. The "all" tab
 * uses inverse tokens, so it reads in both the light and the dark palette. Same
 * `catalog/setCategory` as the classic bar.
 */
export function CategoryBarTabs({ maxItems }: CategoryBarProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const samples = useSampleShop();
  const sales = useSales();
  const cap = Math.max(1, maxItems);

  const tabs: readonly Tab[] = sales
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
      role="group"
      aria-label={t('widgets.categoryBar.name')}
      data-pb-variant="tabs"
      style={{
        ...cardStyle({ padding: 8 }),
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        height: '100%',
        overflowX: 'auto',
        overflowY: 'hidden',
      }}
    >
      {tabs.map((tab) => {
        const color = tab.all ? 'var(--pb-text)' : categoryColor(tab.label, sales?.categories);
        const style = {
          flex: '1 0 auto',
          minWidth: 96,
          height: 48,
          padding: '0 18px',
          borderRadius: 'var(--pb-radius)',
          border: 'none',
          boxShadow: `inset 0 -4px 0 ${color}`,
          background: tab.active ? color : 'transparent',
          color: tab.active ? (tab.all ? 'var(--pb-surface)' : '#FFFFFF') : 'var(--pb-text)',
          fontSize: 16,
          fontWeight: 800,
          fontFamily: 'inherit',
        } as const;
        const label = <span style={truncateStyle}>{tab.label}</span>;
        return tab.onSelect ? (
          <button
            key={tab.key}
            type="button"
            data-active={tab.active}
            aria-pressed={tab.active}
            data-testid={`category-pill-${tab.key}`}
            onClick={tab.onSelect}
            className="inline-flex cursor-pointer items-center justify-center"
            style={style}
          >
            {label}
          </button>
        ) : (
          <span key={tab.key} data-active={tab.active} className="inline-flex items-center justify-center" style={style}>
            {label}
          </span>
        );
      })}
    </div>
  );
}
