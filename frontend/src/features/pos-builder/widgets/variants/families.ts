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
    return samples.categories.map((item, index) => {
      const label = item.label ?? t(item.key);
      return { key: item.key, label, all: index === 0, color: categoryColor(label), active: index === 0 };
    });
  }
  return sales.categories.map((category, index) => ({
    key: category,
    label: categoryLabel(category, t),
    all: index === 0,
    color: categoryColor(category, sales.categories),
    active: category === sales.selectedCategory,
    onSelect: () => sales.dispatch({ type: 'catalog/setCategory', category }),
  }));
}
