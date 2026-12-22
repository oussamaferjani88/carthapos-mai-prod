import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import type { CategoryBarProps } from '../CategoryBar';
import { useFamilies } from './families';
import { FamilyIcon } from './productTiles';
import { twoLines } from './useProductTiles';

/**
 * `category-bar` / `column`: the Express model's families, stacked down the side.
 *
 * One tall key per family with its icon; the open one fills with its own colour, the
 * colour of its products beside it. The column scrolls when the shop has many.
 */
export function CategoryBarColumn(_props: CategoryBarProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const families = useFamilies();
  return (
    <div
      role="group"
      aria-label={t('widgets.categoryBar.name')}
      data-pb-variant="column"
      className="flex h-full flex-col overflow-y-auto overflow-x-hidden"
      style={{ gap: 8, padding: 2 }}
    >
      {families.map((family) => {
        const color = family.all ? 'var(--pb-text)' : family.color;
        return (
          <button
            key={family.key}
            type="button"
            data-active={family.active}
            aria-pressed={family.active}
            data-testid={`category-pill-${family.key}`}
            onClick={family.onSelect}
            className="relative flex w-full shrink-0 flex-col items-center justify-center text-center"
            style={{
              minHeight: 80,
              maxHeight: 112,
              flex: '1 0 80px',
              gap: 6,
              padding: '8px 6px',
              overflow: 'hidden',
              borderRadius: 'calc(var(--pb-radius) + 4px)',
              border: `1px solid ${family.active ? 'transparent' : 'var(--pb-border)'}`,
              background: family.active ? color : 'var(--pb-surface)',
              color: family.active ? (family.all ? 'var(--pb-surface)' : '#FFFFFF') : 'var(--pb-text)',
              fontFamily: 'inherit',
              fontSize: 14,
              fontWeight: 700,
              lineHeight: 1.15,
              cursor: family.onSelect ? 'pointer' : 'default',
            }}
          >
            <FamilyIcon
              category={family.all ? 'Tout' : family.label}
              size={26}
              style={{ color: family.active ? 'currentColor' : `color-mix(in srgb, ${color} 78%, var(--pb-text))` }}
            />
            <span style={{ ...twoLines, maxWidth: '100%' }}>{family.label}</span>
          </button>
        );
      })}
    </div>
  );
}
