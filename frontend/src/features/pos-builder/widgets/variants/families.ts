import { useTranslation } from 'react-i18next';

import { categoryLabel } from '../categoryLabel';
import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { useSampleShop } from '../tradeSamples';
import { useSales } from '../salesData';
import { categoryColor } from './palette';

export interface Family {
  readonly key: string;
  readonly label: string;
  /** « Tout ». */
  readonly all: boolean;
  readonly color: string;
  readonly active: boolean;
  /** How many products it holds. */
  readonly count: number;
  readonly onSelect?: () => void;
}

/**
 * Every product family, the open one marked: from the till, the demo or the sample. None
 * is dropped: a family left out of the bar would put its products out of reach.
 */
export function useFamilies(): readonly Family[] {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const samples = useSampleShop();
  const sales = useSales();
  if (!sales) {
    const labels = samples.categories.map((item) => item.label ?? t(item.key));
    return samples.categories.map((item, index) => {
      const label = labels[index]!;
      return { key: item.key, label, all: index === 0, color: categoryColor(label, labels), active: index === 0, count: index === 0 ? samples.products.length : samples.products.filter((product) => product.category === label).length };
    });
  }
  const counts = new Map<string, number>();
  for (const product of sales.products) counts.set(product.category, (counts.get(product.category) ?? 0) + 1);
  return sales.categories.map((category, index) => ({
    key: category,
    label: categoryLabel(category, t),
    all: index === 0,
    color: categoryColor(category, sales.categories),
    active: category === sales.selectedCategory,
    count: index === 0 ? sales.products.length : (counts.get(category) ?? 0),
    onSelect: () => sales.dispatch({ type: 'catalog/setCategory', category }),
  }));
}
