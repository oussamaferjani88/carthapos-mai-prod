import { describe, expect, it } from 'vitest';

import { BREAKPOINT_COLUMNS } from '../contract/breakpoints';
import { WIDGET_TYPES } from '../contract/widgetTypes';
import { MIN_TARGET_ROWS } from '../store/guardrails';
import { WIDGET_DEFINITIONS, defaultPropsFor, widgetDefinition } from './registry';
import { widgetDefinitionSchema } from '../contract/widgetDefinition';
import { ALLOWED_FONT_VALUES, FONT_OPTIONS, fontStackFor, isAllowedFont } from './tokens';
import { CANONICAL_MODULE_IDS } from '../registry/moduleIds';

/**
 * The registry is the contract between the palette, the canvas, the inspector and
 * the tests. These tests pin the things that would silently rot:
 * a widget type with no definition, a default that violates its own min/max, a
 * module id that does not exist in `navigationConfig`, or a prop control whose
 * default is outside the control's own range.
 */
describe('WIDGET_DEFINITIONS', () => {
  it('declares exactly the 28 v1 widget types (27 + users-table), once each', () => {
    expect(WIDGET_DEFINITIONS).toHaveLength(28);
    const declared = WIDGET_DEFINITIONS.map((definition) => definition.type);
    expect(new Set(declared).size).toBe(declared.length);
    expect([...declared].sort()).toEqual([...WIDGET_TYPES].sort());
  });

  it('has a definition for every contract widget type', () => {
    for (const type of WIDGET_TYPES) {
      expect(widgetDefinition(type), `missing definition for ${type}`).toBeDefined();
    }
  });

  it('keeps every size inside the grid, and min <= default <= max', () => {
    for (const definition of WIDGET_DEFINITIONS) {
      const { type, minSize, defaultSize, maxSize, narrowDefaultSize } = definition;

      // Mobile is the narrowest grid: 4 columns.
      expect(minSize.w, `${type} min w`).toBeLessThanOrEqual(4);
      expect(defaultSize.w, `${type} default w`).toBeLessThanOrEqual(12);
      expect(maxSize.w, `${type} max w`).toBeLessThanOrEqual(12);

      expect(minSize.w, `${type} min w <= default w`).toBeLessThanOrEqual(defaultSize.w);
      expect(defaultSize.w, `${type} default w <= max w`).toBeLessThanOrEqual(maxSize.w);
      expect(minSize.h, `${type} min h <= default h`).toBeLessThanOrEqual(defaultSize.h);
      expect(defaultSize.h, `${type} default h <= max h`).toBeLessThanOrEqual(maxSize.h);
      expect(minSize.h, `${type} min h >= 1`).toBeGreaterThanOrEqual(1);

      if (narrowDefaultSize) {
        // `narrowDefaultSize` is the TABLET default: 8 columns, not 4. The mobile
        // grid is reflowed by `clampPlacement`, not authored by hand.
        expect(narrowDefaultSize.w, `${type} narrow w fits 8 tablet columns`).toBeLessThanOrEqual(
          BREAKPOINT_COLUMNS.tablet,
        );
        expect(narrowDefaultSize.w, `${type} narrow w >= min w`).toBeGreaterThanOrEqual(minSize.w);
      }
    }
  });

  it('never advertises a minimum below the touch-target floor the reducer enforces', () => {
    // `guardrails.applyMinimumTarget` raises every placement to MIN_TARGET_ROWS.
    // A definition whose minSize.h was lower would advertise a size the reducer
    // silently refuses, which reads as a bug in the palette.
    for (const definition of WIDGET_DEFINITIONS) {
      expect(
        definition.minSize.h,
        `${definition.type} min rows >= MIN_TARGET_ROWS`,
      ).toBeGreaterThanOrEqual(MIN_TARGET_ROWS);
    }
  });

  it('gates only on module ids that exist in navigationConfig', () => {
    for (const definition of WIDGET_DEFINITIONS) {
      for (const module of definition.requiresModule ?? []) {
        expect(CANONICAL_MODULE_IDS as readonly string[], `${definition.type}: ${module}`).toContain(module);
      }
    }
  });

  it('gives every prop a label key and a default inside its own control range', () => {
    for (const definition of WIDGET_DEFINITIONS) {
      for (const [name, spec] of Object.entries(definition.props)) {
        expect(spec.labelKey, `${definition.type}.${name} labelKey`).not.toBe('');
        expect(
          spec.defaultValue,
          `${definition.type}.${name} must have a default`,
        ).not.toBeUndefined();

        if (spec.control.kind === 'number') {
          const { min, max } = spec.control;
          const value = Number(spec.defaultValue);
          expect(Number.isFinite(value), `${definition.type}.${name} default is a number`).toBe(true);
          if (min !== undefined) {
            expect(value, `${definition.type}.${name} default >= control min`).toBeGreaterThanOrEqual(min);
          }
          if (max !== undefined) {
            expect(value, `${definition.type}.${name} default <= control max`).toBeLessThanOrEqual(max);
          }
        }

        if (spec.control.kind === 'select') {
          const values = spec.control.options.map((option) => option.value);
          expect(values, `${definition.type}.${name} default is an option`).toContain(
            spec.defaultValue,
          );
        }

        if (spec.control.kind === 'alignment') {
          expect(
            spec.control.options as readonly string[],
            `${definition.type}.${name} default is an alignment`,
          ).toContain(spec.defaultValue);
        }

        if (spec.control.kind === 'toggle') {
          expect(typeof spec.defaultValue, `${definition.type}.${name} default is boolean`).toBe('boolean');
        }

        if (spec.control.kind === 'text' || spec.control.kind === 'textarea') {
          expect(typeof spec.defaultValue, `${definition.type}.${name} default is string`).toBe('string');
          const { maxLength } = spec.control;
          if (maxLength !== undefined) {
            expect(
              String(spec.defaultValue).length,
              `${definition.type}.${name} default fits maxLength`,
            ).toBeLessThanOrEqual(maxLength);
          }
        }
      }
    }
  });

  it('validates every definition against the structural schema', () => {
    for (const definition of WIDGET_DEFINITIONS) {
      const parsed = widgetDefinitionSchema.safeParse(definition);
      expect(parsed.success, `${definition.type}: ${parsed.error?.message ?? ''}`).toBe(true);
    }
  });

  it('gives every prop spec a default that survives its own schema', () => {
    for (const definition of WIDGET_DEFINITIONS) {
      const parsed = widgetDefinitionSchema.shape.props.parse(definition.props);
      for (const [name, spec] of Object.entries(parsed)) {
        expect(spec.defaultValue, `${definition.type}.${name}`).not.toBeUndefined();
      }
    }
  });

  it('flags exactly the widgets that must always exist', () => {
    const required = WIDGET_DEFINITIONS.filter((definition) => definition.required).map((d) => d.type);
    expect(required.sort()).toEqual(['header-bar', 'nav-bar']);

    const singletons = WIDGET_DEFINITIONS.filter((definition) => definition.singleton).map((d) => d.type);
    expect(singletons.sort()).toEqual([
      'cart',
      'clock-date',
      'header-bar',
      'logo-image',
      'nav-bar',
      'payment-pad',
    ]);
  });

  it('returns an empty prop set for an unknown type rather than throwing', () => {
    expect(defaultPropsFor('no-such-widget')).toEqual({});
    expect(widgetDefinition('no-such-widget')).toBeUndefined();
  });
});

describe('FONT_OPTIONS', () => {
  it('offers Inter plus system families only', () => {
    // Inter is the only webfont `frontend/index.html` requests. Everything else
    // must be a family the OS already has, or the preview would silently fall
    // back and show the operator something the client cannot reproduce.
    expect(ALLOWED_FONT_VALUES).toContain('Inter');
    for (const value of ALLOWED_FONT_VALUES) {
      expect(value.trim(), 'no blank font value').not.toBe('');
    }
    expect(ALLOWED_FONT_VALUES).not.toContain('Poppins');
    expect(ALLOWED_FONT_VALUES).not.toContain('Montserrat');
    expect(ALLOWED_FONT_VALUES).not.toContain('Open Sans');
  });

  it('gives every font a real fallback stack that ends in a generic family', () => {
    for (const option of FONT_OPTIONS) {
      expect(option.stack, `${option.value} needs fallbacks`).toContain(',');
      expect(
        option.stack,
        `${option.value} should end in a generic family`,
      ).toMatch(/(sans-serif|serif|monospace)\s*$/);
      expect(fontStackFor(option.value)).toBe(option.stack);
      expect(isAllowedFont(option.value)).toBe(true);
    }
  });

  it('substitutes Inter for an unknown font instead of passing it through', () => {
    expect(isAllowedFont('Comic Sans MS')).toBe(false);
    expect(fontStackFor('Comic Sans MS')).toBe(fontStackFor('Inter'));
  });
});