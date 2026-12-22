import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { WidgetInstance, WidgetStyleOverride } from '../../contract/layoutDocument';
import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { useBuilderDispatch, useBuilderState } from '../../store/builderContext';
import { useActivePage, useSelectedInstanceIds } from '../../store/selectors';
import { ContentTab } from './ContentTab';
import { offeredProps, propsAfter } from './cardOptions';
import { SizePicker } from './SizePicker';
import { StylePicker } from './StylePicker';
import { StyleTab } from './StyleTab';
import { TicketSettings } from './TicketSettings';

/**
 * THE SETTINGS OF THE SELECTED CARD, one short column without tabs:
 *
 *   Style          the ways of drawing it, as pictures
 *   Ce qu'elle montre   its content
 *   Taille         small to full width, taller or shorter
 *   Couleurs et forme
 *   Plus de réglages    the finer values, closed until asked for
 *
 * With several cards selected only the colours and the shape show: they are the only thing
 * several cards have in common.
 */
const STYLE_FIELDS: readonly (keyof WidgetStyleOverride)[] = [
  'textColor',
  'backgroundColor',
  'radius',
  'shadow',
  'padding',
  'fontWeight',
  'textAlign',
];

export function BuilderInspector() {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const dispatch = useBuilderDispatch();
  const { enabledModules } = useBuilderState().ui;
  const page = useActivePage();
  const selectedIds = useSelectedInstanceIds();
  // Open or closed is the person's choice, kept from one card to the next.
  const [more, setMore] = useState(false);

  const selected = selectedIds
    .map((id) => page.instances.find((instance) => instance.instanceId === id))
    .filter((instance): instance is WidgetInstance => instance !== undefined);
  if (selected.length === 0) return null;
  const single = selected.length === 1 ? selected[0]! : null;
  const merged = mergeStyles(selected);

  const commitProp = (name: string, value: unknown, gestureId?: string) => {
    if (!single) return;
    dispatch({
      type: 'widget/updateProps',
      pageId: page.pageId,
      instanceId: single.instanceId,
      props: propsAfter(single, name, value),
      ...(gestureId === undefined ? {} : { gestureId }),
    });
  };
  const styleFields = (part: 'main' | 'more') => (
    <StyleTab
      part={part}
      style={merged.style}
      mixed={merged.mixed}
      onCommit={(style, gestureId) =>
        dispatch({ type: 'widget/updateStyle', pageId: page.pageId, instanceIds: selectedIds, style, gestureId })
      }
    />
  );

  return (
    <div className="pbe-card-settings" data-testid="builder-inspector">
      {single ? (
        <>
          <section className="pbe-simple">
            <StylePicker instance={single} onPick={commitProp} />
            {single.type === 'cart' ? null : <SizePicker instance={single} />}
          </section>
          {single.type === 'cart' ? (
            <>
              <TicketSettings instance={single} />
              <section className="pbe-simple">
                <SizePicker instance={single} />
              </section>
            </>
          ) : null}
          {offeredProps(single, 'main', enabledModules).length > 0 ? (
            <section aria-label={t('inspector.card.content')}>
              <h3 className="pbe-group-title">{t('inspector.card.content')}</h3>
              <ContentTab instance={single} onCommitProp={commitProp} />
            </section>
          ) : null}
        </>
      ) : null}
      <section aria-label={t('inspector.card.look')}>
        <h3 className="pbe-group-title">{t('inspector.card.look')}</h3>
        {styleFields('main')}
      </section>
      <button
        type="button"
        className="pbe-more-settings"
        aria-expanded={more}
        data-testid="inspector-advanced"
        onClick={() => setMore((value) => !value)}
      >
        {t('frame.advanced')}
      </button>
      {more ? (
        <section data-testid="inspector-more">
          {single ? <ContentTab instance={single} part="more" onCommitProp={commitProp} /> : null}
          {styleFields('more')}
        </section>
      ) : null}
      {single?.visibility?.length ? (
        <div className="pbe-simple" data-testid="legacy-visibility">
          <p className="text-[13px] leading-snug text-[#5A6267]">{t('inspector.card.hiddenForSome')}</p>
          <button
            type="button"
            className="pbe-btn pbe-btn-secondary"
            data-testid="legacy-visibility-clear"
            onClick={() =>
              dispatch({
                type: 'widget/updateVisibility',
                pageId: page.pageId,
                instanceId: single.instanceId,
                visibility: [],
              })
            }
          >
            {t('inspector.card.showToAll')}
          </button>
        </div>
      ) : null}
    </div>
  );
}

/** What the selected cards agree on, and the fields where they differ. */
function mergeStyles(instances: readonly WidgetInstance[]): {
  style: WidgetStyleOverride | undefined;
  mixed: ReadonlySet<keyof WidgetStyleOverride>;
} {
  const style: WidgetStyleOverride = {};
  const mixed = new Set<keyof WidgetStyleOverride>();
  for (const field of STYLE_FIELDS) {
    const present = instances.map((instance) => instance.style?.[field]).filter((value) => value !== undefined);
    if (present.length === 0) continue;
    if (new Set(present).size === 1) style[field] = present[0] as never;
    else mixed.add(field);
  }
  return { style: Object.keys(style).length === 0 ? undefined : style, mixed };
}
