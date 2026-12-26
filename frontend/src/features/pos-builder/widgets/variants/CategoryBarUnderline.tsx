import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { useSales } from '../salesData';
import { useSampleShop } from '../tradeSamples';
import { truncateStyle, widgetRootStyle } from '../styles';
import { categoryLabel } from '../categoryLabel';
import type { CategoryBarProps } from '../CategoryBar';

/**
 * `category-bar` / `underline`: quiet text tabs on the page, the active one in
 * the text colour with a 2px accent underline, the others muted. No fills, no
 * colours per category. Same `catalog/setCategory` as the classic bar.
 */
export function CategoryBarUnderline({ maxItems }: CategoryBarProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const samples = useSampleShop();
  const sales = useSales();
  const cap = Math.max(1, maxItems);

  const tabs = sales
    ? // Every family: the row scrolls (one left out would put its products out of reach).
      sales.categories.map((category) => ({
          key: category,
          label: categoryLabel(category, t),
          active: category === sales.selectedCategory,
          onSelect: () => sales.dispatch({ type: 'catalog/setCategory', category }),
        }))
    : samples.categories.slice(0, cap).map((item, index) => ({
        key: item.key,
        label: item.label ?? t(item.key),
        active: index === 0,
        onSelect: undefined,
      }));

  return (
    <div
      role="group"
      aria-label={t('widgets.categoryBar.name')}
      data-pb-variant="underline"
      style={{
        ...widgetRootStyle({ background: 'var(--pb-surface)', boxShadow: 'none', borderRadius: 0 }),
        display: 'flex',
        alignItems: 'stretch',
        gap: 24,
        height: '100%',
        padding: '0 16px',
        borderBottom: '1px solid var(--pb-border)',
        overflowX: 'auto',
        overflowY: 'hidden',
      }}
    >
      {tabs.map((tab) => {
        const style = {
          display: 'inline-flex',
          alignItems: 'center',
          flexShrink: 0,
          padding: '0 0',
          border: 'none',
          borderBottom: `2px solid ${tab.active ? 'var(--pb-primary)' : 'transparent'}`,
          background: 'transparent',
          color: tab.active ? 'var(--pb-text)' : 'var(--pb-muted)',
          fontWeight: tab.active ? 600 : 500,
          fontFamily: 'inherit',
          fontSize: 14,
        } as const;
        return tab.onSelect ? (
          <button
            key={tab.key}
            type="button"
            data-active={tab.active}
            aria-pressed={tab.active}
            data-testid={`category-pill-${tab.key}`}
            onClick={tab.onSelect}
            style={{ ...style, cursor: 'pointer' }}
          >
            <span style={truncateStyle}>{tab.label}</span>
          </button>
        ) : (
          <span key={tab.key} data-active={tab.active} style={style}>
            <span style={truncateStyle}>{tab.label}</span>
          </span>
        );
      })}
    </div>
  );
}
