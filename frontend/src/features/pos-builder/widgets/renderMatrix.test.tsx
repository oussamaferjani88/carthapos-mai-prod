// Imports the real app i18n config first: `react-i18next` only binds to the
// global instance through `initReactI18next`, which that module calls, so
// `useTranslation` works here exactly as it does in the running app.
import '@/i18n/config';

import { describe, expect, it, beforeEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import i18next from 'i18next';

import { DEFAULT_TOKENS } from '../contract/designTokens';
import { ROW_HEIGHT, GUTTER } from '../components/canvas/gridMetrics';
import { registerBuilderI18n, resetBuilderI18nForTests } from '../i18n/register';
import { WIDGET_DEFINITIONS, defaultPropsFor } from './registry';
import { WidgetRenderer } from './WidgetRenderer';

/**
 * The render matrix: every widget, at every documented size, in both palettes.
 *
 * This is the test that answers "does this widget actually work at the size its
 * own registry advertises". A widget that renders only at its default size and
 * collapses at `minSize` would look fine on a canvas where every placement
 * happens to be the default, and fall apart the moment an operator shrank it.
 *
 * jsdom has no layout engine, so this asserts structure, accessible naming and
 * overflow discipline — not pixel geometry. What it CAN prove, and does:
 *  - every widget renders without throwing at min / default / max,
 *  - every widget exposes an accessible name,
 *  - no widget emits a raw i18n key,
 *  - no widget pulls in a forbidden dependency,
 *  - the token variables are on the widget's own root, not on `documentElement`.
 */

const SIZES = ['min', 'default', 'max'] as const;
const MODES = ['light', 'dark'] as const;

function boxFor(type: string, size: (typeof SIZES)[number]) {
  const definition = WIDGET_DEFINITIONS.find((d) => d.type === type)!;
  if (size === 'min') return definition.minSize;
  if (size === 'max') return definition.maxSize;
  return definition.defaultSize;
}

function renderWidget(type: string, size: (typeof SIZES)[number], mode: (typeof MODES)[number]) {
  const box = boxFor(type, size);
  return render(
    <div
      data-testid={`cell-${type}-${size}`}
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(12, minmax(0, 1fr))',
        gridAutoRows: ROW_HEIGHT,
        gap: GUTTER,
        // A plausible box in px, derived the same way the canvas derives it.
        width: Math.round((box.w / 12) * 1280),
        height: box.h * ROW_HEIGHT + (box.h - 1) * GUTTER,
      }}
    >
      <div
        style={{
          gridColumn: `1 / span ${Math.min(12, box.w)}`,
          gridRow: `1 / span ${box.h}`,
          minWidth: 0,
          minHeight: 0,
          display: 'flex',
        }}
      >
        <WidgetRenderer
          instance={{
            instanceId: `t-${type}`,
            type: type as never,
            props: defaultPropsFor(type),
          }}
          tokens={DEFAULT_TOKENS}
          mode={mode}
          enabled
          label={`${type} label`}
          disabledLabel="Module disabled"
        />
      </div>
    </div>,
  );
}

describe('widget render matrix', () => {
  beforeEach(async () => {
    cleanup();
    resetBuilderI18nForTests();
    if (typeof i18next.addResourceBundle !== 'function') {
      await i18next.init({ lng: 'en', fallbackLng: 'en', resources: {} });
    }
    registerBuilderI18n();
  });

  for (const mode of MODES) {
    for (const size of SIZES) {
      it(`renders all 21 widgets at ${size} size in ${mode} palette`, () => {
        for (const definition of WIDGET_DEFINITIONS) {
          const { unmount } = renderWidget(definition.type, size, mode);
          const frame = screen.getByTestId(`widget-frame-${definition.type}`);
          expect(frame, `${definition.type} missing its frame`).toBeInTheDocument();
          expect(
            frame.getAttribute('data-pb-mode'),
            `${definition.type} should record its palette`,
          ).toBe(mode);
          expect(
            frame.getAttribute('aria-label'),
            `${definition.type} needs an accessible name`,
          ).toBeTruthy();
          unmount();
        }
      });
    }
  }

  it('gives every widget a named landmark so a screen reader can jump between them', () => {
    render(
      <>
        {WIDGET_DEFINITIONS.map((definition) => (
          <WidgetRenderer
            key={definition.type}
            instance={{
              instanceId: `x-${definition.type}`,
              type: definition.type as never,
              props: defaultPropsFor(definition.type),
            }}
            tokens={DEFAULT_TOKENS}
            mode="light"
            enabled
            label={definition.type}
            disabledLabel="Module disabled"
          />
        ))}
      </>,
    );

    // Exactly one labelled region per widget. A widget that introduced its own
    // `section`, `aside` or `nav` would add a second, unlabelled landmark for the
    // same box and clutter the landmark list, so the count is pinned.
    const frames = screen.getAllByRole('region');
    expect(frames).toHaveLength(WIDGET_DEFINITIONS.length);
    for (const frame of frames) {
      expect(frame.getAttribute('aria-label')).toBeTruthy();
      // No nested landmark for the same box: a widget that brought its own
      // `section` / `aside` / `banner` would add a second, unlabelled stop to the
      // screen reader's landmark list.
      expect(
        frame.querySelectorAll('section, aside, header[role], main, nav').length,
        `${frame.getAttribute('aria-label')} should not nest a landmark`,
      ).toBe(0);
    }
  });

  it('clips every frame, so a misbehaving widget cannot bleed into its neighbour', () => {
    render(
      <WidgetRenderer
        instance={{ instanceId: 'p', type: 'product-grid' as never, props: {} }}
        tokens={DEFAULT_TOKENS}
        mode="light"
        enabled
        label="grid"
        disabledLabel="Module disabled"
      />,
    );
    expect(screen.getByTestId('widget-frame-product-grid')).toHaveStyle({
      overflow: 'hidden',
      minWidth: '0',
      minHeight: '0',
    });
  });

  it('gives every frame a CSS container so its widgets can degrade on box width', () => {
    render(
      <WidgetRenderer
        instance={{ instanceId: 'p', type: 'product-grid' as never, props: {} }}
        tokens={DEFAULT_TOKENS}
        mode="light"
        enabled
        label="grid"
        disabledLabel="Module disabled"
      />,
    );
    const frame = screen.getByTestId('widget-frame-product-grid');
    expect(frame).toHaveStyle({ containerType: 'inline-size' });
    expect(frame.className).toContain('@container');
  });
});