import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { DEFAULT_TOKENS, type DesignTokens } from '../contract/designTokens';
import type { WidgetInstance } from '../contract/layoutDocument';
import type { WidgetType } from '../contract/widgetTypes';
import { POS_BUILDER_NAMESPACE } from '../i18n/register';
import { WidgetRenderer } from './WidgetRenderer';
import { WIDGET_DEFINITIONS, defaultPropsFor, widgetDefinition } from './registry';
import { tokenVariables, DEFAULT_ROW_HEIGHT_PX } from './tokens';

/**
 * The dev-only widget gallery: every widget, at every documented size, in both
 * palettes, side by side with its min/max boxes.
 *
 * WHY THIS IS A SEPARATE DEV-ONLY ENTRY POINT.
 * This is the surface used to review a widget's degradation behaviour, which is
 * the one thing the builder canvas cannot show well: the canvas renders each
 * widget at whatever size the current document happens to use, so you cannot see
 * a widget at its `minSize`, at its `maxSize`, or in the dark palette, all at
 * once. `gallery/WidgetGallery.tsx` is reached only through
 * `if (import.meta.env.DEV)` in the Vite entry, which means the production build
 * replaces that branch with `false` and tree-shakes the gallery and every widget's
 * test scaffolding out of the bundle. `gallery.test.ts` asserts the production
 * chunk does not contain the gallery's marker.
 *
 * IT IS NOT A PREVIEW OF THE GENERATED POS. The real POS renders these widgets
 * from the document with its own components; this renders the builder's preview
 * components. They share the tokens and the geometry, not the markup.
 */

const SIZES = ['min', 'default', 'max'] as const;
type Size = (typeof SIZES)[number];

const MODES = ['light', 'dark'] as const;
type Mode = (typeof MODES)[number];

function instanceFor(type: WidgetType, index: number, instanceProps: Record<string, unknown>): WidgetInstance {
  return {
    instanceId: `gallery-${type}-${index}`,
    type,
    props: instanceProps,
    ...(widgetDefinition(type)?.requiresModule
      ? { requiresModule: [...widgetDefinition(type)!.requiresModule!] }
      : {}),
  };
}

function sizeFor(type: WidgetType, size: Size) {
  const definition = widgetDefinition(type)!;
  if (size === 'min') return definition.minSize;
  if (size === 'max') return definition.maxSize;
  return definition.defaultSize;
}

export function WidgetGallery() {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const [mode, setMode] = useState<Mode>('light');
  const [size, setSize] = useState<Size>('default');
  const [tokens] = useState<DesignTokens>(DEFAULT_TOKENS);

  const variables = useMemo(() => tokenVariables(tokens, { mode }), [tokens, mode]);

  return (
    <div style={variables as React.CSSProperties} className="min-h-screen bg-background p-4 text-foreground">
      <header className="mx-auto mb-4 flex max-w-[80rem] flex-wrap items-center gap-3">
        <h1 className="text-lg font-semibold">{t('widgets.galleryName')}</h1>

        <fieldset className="flex items-center gap-2">
          <legend className="sr-only">{t('widgets.galleryPalette')}</legend>
          {MODES.map((candidate) => (
            <label key={candidate} className="flex items-center gap-1 text-sm">
              <input
                type="radio"
                name="pb-gallery-mode"
                checked={mode === candidate}
                onChange={() => setMode(candidate)}
              />
              {candidate}
            </label>
          ))}
        </fieldset>

        <fieldset className="flex items-center gap-2">
          <legend className="sr-only">{t('widgets.gallerySize')}</legend>
          {SIZES.map((candidate) => (
            <label key={candidate} className="flex items-center gap-1 text-sm">
              <input
                type="radio"
                name="pb-gallery-size"
                checked={size === candidate}
                onChange={() => setSize(candidate)}
              />
              {candidate}
            </label>
          ))}
        </fieldset>
      </header>

      <ul className="mx-auto grid max-w-[80rem] grid-cols-[repeat(auto-fill,minmax(18rem,1fr))] gap-4 p-0">
        {WIDGET_DEFINITIONS.map((definition) => {
          const box = sizeFor(definition.type, size);
          return (
            <li key={definition.type} className="flex min-w-0 flex-col gap-2">
              <h2 className="text-sm font-medium">{t(`palette.${definition.type}.name`)}</h2>
              <p className="text-xs text-muted-foreground">
                {t(`palette.${definition.type}.description`)}
              </p>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: `repeat(12, minmax(0, 1fr))`,
                  gridAutoRows: DEFAULT_ROW_HEIGHT_PX,
                  gap: 8,
                }}
              >
                <div
                  data-testid={`gallery-cell-${definition.type}`}
                  style={{
                    gridColumn: `1 / span ${Math.min(12, Math.max(3, box.w))}`,
                    gridRow: `span ${Math.max(4, Math.min(20, box.h))}`,
                    minWidth: 0,
                    minHeight: 0,
                    display: 'flex',
                  }}
                >
                  <WidgetRenderer
                    instance={instanceFor(definition.type, 0, {
                      ...defaultPropsFor(definition.type),
                      ...(definition.type === 'kpi-tile' ? { index: 0 } : {}),
                    })}
                    tokens={tokens}
                    mode={mode}
                    enabled
                    label={t(`palette.${definition.type}.name`)}
                    disabledLabel={t('widgets.disabled', { module: definition.type })}
                  />
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
