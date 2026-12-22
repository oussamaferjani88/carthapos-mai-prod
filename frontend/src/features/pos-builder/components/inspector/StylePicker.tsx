import { memo, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { DesignTokens } from '../../contract/designTokens';
import type { WidgetInstance } from '../../contract/layoutDocument';
import type { WidgetType } from '../../contract/widgetTypes';
import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { useDesignTokens, usePreviewMode } from '../../store/selectors';
import { resolveVariant, variantPropOf, WIDGET_VARIANTS } from '../../widgets/variants/catalog';
import { WidgetRenderer } from '../../widgets/WidgetRenderer';

/** How wide a picture is drawn; the block inside is laid out at its stage size and scaled. */
const PICTURE_WIDTH = 112;

/** The size each kind of block is laid out at for its picture. */
const STAGES: Readonly<Partial<Record<WidgetType, readonly [number, number]>>> = {
  'product-grid': [440, 290],
  'category-bar': [440, 110],
  cart: [300, 400],
  'payment-pad': [240, 320],
  'search-barcode': [400, 80],
  'kpi-tile': [230, 110],
  'greeting-header': [620, 90],
  'key-value-card': [300, 200],
  'text-block': [300, 110],
  'clock-date': [230, 110],
  'logo-image': [190, 110],
  'stock-table': [760, 300],
  'product-cards': [620, 300],
};
const FIRST_SHOWN = 4;
const DEFAULT_STAGE: readonly [number, number] = [460, 260];

export interface StylePickerProps {
  readonly instance: WidgetInstance;
  readonly onPick: (prop: string, variant: string) => void;
}

/**
 * The ways of drawing a block, as pictures of THIS block: its own content, the shop's own
 * colours. Nothing for a block with a single look.
 */
export function StylePicker({ instance, onPick }: StylePickerProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const tokens = useDesignTokens();
  const mode = usePreviewMode();
  const [all, setAll] = useState(false);
  const variants = WIDGET_VARIANTS[instance.type];
  if (!variants) return null;
  const current = resolveVariant(instance.type, instance.props);
  const index = variants.findIndex((variant) => variant.id === current);
  // The style in use is always among the few shown first.
  const few = index < FIRST_SHOWN ? variants.slice(0, FIRST_SHOWN) : [...variants.slice(0, FIRST_SHOWN - 1), variants[index]!];
  const shown = all ? variants : few;
  return (
    <div className="pbe-field" data-testid="style-picker">
      <span className="pbe-field-label">{t('inspector.card.style')}</span>
      <div className="pbe-styles" role="radiogroup" aria-label={t('inspector.card.style')}>
        {shown.map((variant) => (
          // The picture holds real (unusable) buttons, so it sits under the choice, not in it.
          <div key={variant.id} className="pbe-style">
            <Picture instance={instance} variant={variant.id} tokens={tokens} mode={mode} />
            <button
              type="button"
              role="radio"
              aria-checked={variant.id === current}
              data-testid={`style-variant-${variant.id}`}
              onClick={() => {
                if (variant.id !== current) onPick(variantPropOf(instance.type), variant.id);
              }}
            >
              {t(variant.nameKey)}
            </button>
          </div>
        ))}
      </div>
      {variants.length > FIRST_SHOWN ? (
        <button type="button" className="pbe-link" aria-expanded={all} data-testid="style-all" onClick={() => setAll((open) => !open)}>
          {all ? t('inspector.card.fewerStyles') : t('inspector.card.allStyles', { count: variants.length })}
        </button>
      ) : null}
    </div>
  );
}

/** Nothing in a picture can be reached with the keyboard. */
const makeInert = (node: HTMLElement | null) => node?.setAttribute('inert', '');

const Picture = memo(function Picture({
  instance,
  variant,
  tokens,
  mode,
}: {
  readonly instance: WidgetInstance;
  readonly variant: string;
  readonly tokens: DesignTokens;
  readonly mode: 'light' | 'dark';
}) {
  const [width, height] = STAGES[instance.type] ?? DEFAULT_STAGE;
  const scale = PICTURE_WIDTH / width;
  const drawn = useMemo<WidgetInstance>(
    () => ({
      ...instance,
      instanceId: `${instance.instanceId}-${variant}`,
      props: { ...instance.props, [variantPropOf(instance.type)]: variant },
    }),
    [instance, variant],
  );
  return (
    <span className="pbe-style-picture" style={{ width: PICTURE_WIDTH, height: height * scale }} aria-hidden ref={makeInert}>
      <span style={{ width, height, transform: `scale(${scale})` }}>
        <WidgetRenderer instance={drawn} tokens={tokens} mode={mode} enabled label="" disabledLabel="" />
      </span>
    </span>
  );
});
