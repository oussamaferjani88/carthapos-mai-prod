import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { useSales } from '../salesData';
import { useSampleShop } from '../tradeSamples';
import { categoryLabel } from '../categoryLabel';
import type { CategoryBarProps } from '../CategoryBar';

/**
 * `category-bar` / `comptoir`: the Comptoir model's families.
 *
 * Plain 48px pills (a finger, not a pointer), the open family in the text colour. EVERY
 * family is listed and the row scrolls: `maxItems` is a layout hint for the other
 * styles, and dropping a family here would put its products out of reach.
 */
export function CategoryBarComptoir(_props: CategoryBarProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const samples = useSampleShop();
  const sales = useSales();
  const items = sales
    ? sales.categories.map((category) => ({
        key: category,
        label: categoryLabel(category, t),
        active: category === sales.selectedCategory,
        onSelect: () => sales.dispatch({ type: 'catalog/setCategory', category }),
      }))
    : samples.categories.map((item, index) => ({ key: item.key, label: item.label ?? t(item.key), active: index === 0, onSelect: undefined }));

  return (
    <div
      role="group"
      aria-label={t('widgets.categoryBar.name')}
      data-pb-variant="comptoir"
      className="flex h-full items-center"
      style={{ gap: 8, overflowX: 'auto', overflowY: 'hidden', padding: 2 }}
    >
      {items.map((item) => (
        <button
          key={item.key}
          type="button"
          data-active={item.active}
          aria-pressed={item.active}
          data-testid={`category-pill-${item.key}`}
          onClick={item.onSelect}
          className="inline-flex shrink-0 items-center"
          style={{
            height: 48,
            padding: '0 20px',
            borderRadius: 999,
            border: `1px solid ${item.active ? 'var(--pb-text)' : 'var(--pb-border)'}`,
            background: item.active ? 'var(--pb-text)' : 'var(--pb-surface)',
            color: item.active ? 'var(--pb-surface)' : 'var(--pb-text)',
            fontFamily: 'inherit',
            fontSize: 15,
            fontWeight: 700,
            whiteSpace: 'nowrap',
            cursor: item.onSelect ? 'pointer' : 'default',
          }}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}
