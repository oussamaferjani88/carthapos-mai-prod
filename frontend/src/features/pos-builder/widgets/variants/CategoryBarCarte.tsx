import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import type { CategoryBarProps } from '../CategoryBar';
import { useFamilies } from './families';

/**
 * `category-bar` / `carte`: the Bistrot model's families, the headings of a menu.
 * Plain words in the model's type, the open one underlined in the brand colour; the row
 * scrolls. 48px high, like every family control.
 */
export function CategoryBarCarte(_props: CategoryBarProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const families = useFamilies();
  return (
    <div
      role="group"
      aria-label={t('widgets.categoryBar.name')}
      data-pb-variant="carte"
      className="flex h-full items-center"
      style={{ overflowX: 'auto', overflowY: 'hidden' }}
    >
      {/* Auto margins centre the row, and give way (no cut first item) once it scrolls. */}
      <div className="flex items-center" style={{ margin: '0 auto', gap: 4 }}>
        {families.map((family) => (
          <button
            key={family.key}
            type="button"
            data-active={family.active}
            aria-pressed={family.active}
            data-testid={`category-pill-${family.key}`}
            onClick={family.onSelect}
            className="inline-flex shrink-0 items-center"
            style={{
              height: 48,
              padding: '0 16px',
              border: 'none',
              borderBottom: `3px solid ${family.active ? 'var(--pb-primary)' : 'transparent'}`,
              background: 'transparent',
              color: family.active ? 'var(--pb-primary-text, var(--pb-primary))' : 'var(--pb-text)',
              fontFamily: 'inherit',
              fontSize: 17,
              fontWeight: 700,
              whiteSpace: 'nowrap',
              cursor: family.onSelect ? 'pointer' : 'default',
            }}
          >
            {family.label}
          </button>
        ))}
      </div>
    </div>
  );
}
