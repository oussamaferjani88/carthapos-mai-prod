import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import type { CategoryBarProps } from '../CategoryBar';
import { useFamilies } from './families';
import { vivid } from './palette';
import { FamilyIcon } from './productTiles';
import { twoLines } from './useProductTiles';

/**
 * `category-bar` / `blocks`: the Nocturne model's families, one block of colour each, all
 * the width of the page. The open one stays lit, the others dim a little.
 */
export function CategoryBarBlocks({ showGlyphs }: CategoryBarProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const families = useFamilies();
  const everything = families.some((family) => family.all && family.active);
  return (
    <div role="group" aria-label={t('widgets.categoryBar.name')} data-pb-variant="blocks" className="flex h-full items-stretch overflow-x-auto overflow-y-hidden" style={{ gap: 8, padding: 2 }}>
      {families.map((family) => (
        <button
          key={family.key}
          type="button"
          data-active={family.active}
          aria-pressed={family.active}
          data-testid={`category-pill-${family.key}`}
          onClick={family.onSelect}
          className="flex min-w-0 flex-col justify-between text-start"
          style={{
            flex: '1 0 116px',
            minHeight: 0,
            gap: 4,
            padding: '9px 12px',
            overflow: 'hidden',
            border: 'none',
            borderRadius: 'calc(var(--pb-radius) - 2px)',
            background: family.all ? 'color-mix(in srgb, var(--pb-text) 14%, var(--pb-surface))' : vivid(family.color),
            color: family.all ? 'var(--pb-text)' : '#FFFFFF',
            boxShadow: family.active ? 'inset 0 0 0 3px var(--pb-primary)' : undefined,
            opacity: family.active || everything ? 1 : 0.62,
            fontFamily: 'inherit',
            cursor: family.onSelect ? 'pointer' : 'default',
          }}
        >
          {showGlyphs ? <FamilyIcon category={family.all ? 'Tout' : family.label} size={20} style={{ strokeWidth: 1.8, flexShrink: 1, minHeight: 0 }} /> : null}
          <span className="flex min-w-0 max-w-full flex-col">
            <span style={{ ...twoLines, WebkitLineClamp: 1, fontSize: 15, fontWeight: 700, lineHeight: 1.2 }}>{family.label}</span>
            {family.count > 0 ? <span style={{ fontSize: 12.5, fontWeight: 500, whiteSpace: 'nowrap' }}>{t('widgets.variants.itemCount', { count: family.count })}</span> : null}
          </span>
        </button>
      ))}
    </div>
  );
}

/** `category-bar` / `counts`: the Rendez-vous model's list, each family with how much it holds. */
export function CategoryBarCounts(_props: CategoryBarProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  return (
    <div role="group" aria-label={t('widgets.categoryBar.name')} data-pb-variant="counts" className="flex h-full flex-col overflow-y-auto overflow-x-hidden" style={{ gap: 4, padding: 8, borderRadius: 'var(--pb-radius)', background: 'color-mix(in srgb, var(--pb-text) 4%, var(--pb-surface))' }}>
      {useFamilies().map((family) => (
        <button
          key={family.key}
          type="button"
          data-active={family.active}
          aria-pressed={family.active}
          data-testid={`category-pill-${family.key}`}
          onClick={family.onSelect}
          className="flex w-full shrink-0 items-center justify-between text-start"
          style={{
            minHeight: 48,
            gap: 8,
            padding: '6px 14px',
            border: 'none',
            borderRadius: 'calc(var(--pb-radius) - 2px)',
            background: family.active ? 'var(--pb-text)' : 'transparent',
            color: family.active ? 'var(--pb-surface)' : 'var(--pb-text)',
            fontFamily: 'inherit',
            fontSize: 15,
            fontWeight: 600,
            cursor: family.onSelect ? 'pointer' : 'default',
          }}
        >
          <span style={{ ...twoLines, lineHeight: 1.2 }}>{family.label}</span>
          <span className="shrink-0 tabular-nums" style={{ fontSize: 13.5, fontWeight: 500, opacity: 0.8 }}>{family.count}</span>
        </button>
      ))}
    </div>
  );
}

/** `category-bar` / `stack`: the Minute model's column of large icon keys, the open one in the brand colour. */
export function CategoryBarStack({ showGlyphs }: CategoryBarProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  return (
    <div role="group" aria-label={t('widgets.categoryBar.name')} data-pb-variant="stack" className="flex h-full flex-col overflow-y-auto overflow-x-hidden" style={{ gap: 8, padding: 2 }}>
      {useFamilies().map((family) => (
        <button
          key={family.key}
          type="button"
          data-active={family.active}
          aria-pressed={family.active}
          data-testid={`category-pill-${family.key}`}
          onClick={family.onSelect}
          className="flex w-full flex-col items-center justify-center text-center"
          style={{
            flex: '1 0 78px',
            maxHeight: 120,
            gap: 7,
            padding: '8px 6px',
            border: 'none',
            borderRadius: 'var(--pb-radius)',
            background: family.active ? 'var(--pb-primary)' : 'color-mix(in srgb, var(--pb-text) 6%, var(--pb-surface))',
            color: family.active ? 'var(--pb-on-primary, #FFFFFF)' : 'var(--pb-text)',
            fontFamily: 'inherit',
            fontSize: 14,
            fontWeight: 600,
            lineHeight: 1.15,
            cursor: family.onSelect ? 'pointer' : 'default',
          }}
        >
          {showGlyphs ? <FamilyIcon category={family.all ? 'Tout' : family.label} size={27} style={{ strokeWidth: 1.7 }} /> : null}
          <span style={{ ...twoLines, maxWidth: '100%' }}>{family.label}</span>
        </button>
      ))}
    </div>
  );
}
