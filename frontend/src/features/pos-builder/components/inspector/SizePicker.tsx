import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Minus, Plus } from 'lucide-react';

import { columnsFor } from '../../contract/breakpoints';
import type { Placement, WidgetInstance } from '../../contract/layoutDocument';
import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { useBuilderDispatch } from '../../store/builderContext';
import { sectionContextFor } from '../../store/sectionOps';
import { edgesFor, familyOf, resizeCard, widthChoices, type SectionContext } from '../../store/sections';
import { useActivePage, useActivePlacements, useCurrentBreakpoint } from '../../store/selectors';
import { goodWidths } from '../canvas/cardGesture';

const NAMES = ['small', 'medium', 'large', 'larger'] as const;

/** At most four widths, always with the current one, spread from narrow to wide. */
function offeredWidths(
  placements: readonly Placement[],
  id: string,
  context: SectionContext,
): readonly number[] {
  const current = placements.find((placement) => placement.instanceId === id)?.w;
  const good = goodWidths(context.typeOf(id), context.columns);
  const possible = widthChoices(placements, id, context).filter((w) => w === current || good.includes(w));
  if (possible.length <= NAMES.length) return possible;
  const picked = NAMES.map((_, index) => possible[Math.round((index * (possible.length - 1)) / (NAMES.length - 1))]!);
  if (current !== undefined && !picked.includes(current)) {
    const nearest = picked.reduce((best, w, index) =>
      Math.abs(w - current) < Math.abs(picked[best]! - current) ? index : best, 0);
    picked[nearest] = current;
  }
  return picked;
}

/**
 * A card's size in words: small, medium, large, full width, and taller or shorter. The same
 * engine as pulling its border, so the cards beside it give or take the room. Nothing when
 * the card has only one possible size.
 */
export function SizePicker({ instance }: { readonly instance: WidgetInstance }) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const dispatch = useBuilderDispatch();
  const page = useActivePage();
  const placements = useActivePlacements();
  const breakpoint = useCurrentBreakpoint();
  const id = instance.instanceId;
  const columns = columnsFor(breakpoint);

  const { box, widths, shorter, taller } = useMemo(() => {
    const context = sectionContextFor(page.instances, breakpoint);
    const placement = placements.find((entry) => entry.instanceId === id);
    if (!placement || placement.locked === true) return { box: null, widths: [], shorter: null, taller: null };
    const edges = edgesFor(placements, id, context);
    const edge = edges.includes('s') ? 's' : edges.includes('n') ? 'n' : null;
    const step = familyOf(instance.type) === 'figure' ? 1 : 2;
    const heightBy = (delta: number) => {
      if (!edge || placement.h + delta < 1) return null;
      const next = resizeCard(placements, id, { h: placement.h + delta, edge: { y: edge } }, context);
      const h = next?.find((entry) => entry.instanceId === id)?.h;
      return next && h !== undefined && Math.sign(h - placement.h) === Math.sign(delta) ? next : null;
    };
    return {
      box: placement,
      widths: offeredWidths(placements, id, context),
      shorter: heightBy(-step),
      taller: heightBy(step),
    };
  }, [page.instances, placements, breakpoint, id, instance.type]);

  if (!box || (widths.length < 2 && !shorter && !taller)) return null;

  const commit = (next: Placement[] | null) => {
    if (next) dispatch({ type: 'layout/commit', pageId: page.pageId, breakpoint, placements: next });
  };
  const nameOf = (w: number, index: number) =>
    w === columns ? 'full' : widths.length === 2 && index === 1 ? 'large' : NAMES[index]!;

  return (
    <div className="pbe-field" data-testid="size-picker">
      <span className="pbe-field-label">{t('inspector.card.size')}</span>
      {widths.length > 1 ? (
        <div className="pbe-sizes" role="radiogroup" aria-label={t('inspector.card.width')}>
          {widths.map((w, index) => (
            <button
              key={w}
              type="button"
              role="radio"
              aria-checked={w === box.w}
              data-testid={`size-width-${w}`}
              onClick={() => {
                if (w !== box.w) commit(resizeCard(placements, id, { w }, sectionContextFor(page.instances, breakpoint)));
              }}
            >
              <span className="pbe-size-bar" aria-hidden>
                <span style={{ width: `${(w / columns) * 100}%` }} />
              </span>
              <span>{t(`inspector.card.sizes.${nameOf(w, index)}`)}</span>
            </button>
          ))}
        </div>
      ) : null}
      {shorter || taller ? (
        <div className="pbe-check">
          <span>{t('inspector.card.height')}</span>
          <span className="pbe-stepper">
            <button
              type="button"
              aria-label={t('inspector.card.shorter')}
              title={t('inspector.card.shorter')}
              disabled={!shorter}
              data-testid="size-shorter"
              onClick={() => commit(shorter)}
            >
              <Minus aria-hidden />
            </button>
            <button
              type="button"
              aria-label={t('inspector.card.taller')}
              title={t('inspector.card.taller')}
              disabled={!taller}
              data-testid="size-taller"
              onClick={() => commit(taller)}
            >
              <Plus aria-hidden />
            </button>
          </span>
        </div>
      ) : null}
    </div>
  );
}
