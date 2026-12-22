// Imports the real app i18n config first: `react-i18next` only binds to the
// global instance through `initReactI18next`, which that module calls, so
// `useTranslation` works here exactly as it does in the running app.
import '@/i18n/config';

import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';

import { DEFAULT_TOKENS } from '../contract/designTokens';
import type { WidgetPropSchema } from '../contract/widgetDefinition';
import { registerBuilderI18n, resetBuilderI18nForTests } from '../i18n/register';
import { ICON_NAMES } from './icons';
import { WIDGET_DEFINITIONS, defaultPropsFor } from './registry';
import { WidgetRenderer } from './WidgetRenderer';

/**
 * THE PER-PROP RENDER MATRIX.
 *
 * For every editable prop of every widget, render the widget twice — once with the
 * definition's default and once with an alternative valid value of the same control
 * kind — and require the DOM to differ. This is the proof that a prop an operator
 * can edit actually changes what a client sees.
 *
 * A prop that cannot be wired is REMOVED from the schema, not parked here as
 * ignored: with the exception of `icon` and `list`, whose editors write plain
 * values, a schema prop that produces no DOM change is a bug this file flags.
 * (`spacer` genuinely has no props, so there is nothing to prove.)
 *
 * The comparison is `container.innerHTML`, so a change in an attribute, class,
 * text node or CSS variable counts. Geometry and tokens are held constant; only
 * the prop under test varies.
 */

function alternativeFor(_name: string, spec: WidgetPropSchema[string]): unknown {
  switch (spec.control.kind) {
    case 'toggle':
      return !(spec.defaultValue === true);
    case 'number':
      return numberCandidates(spec);
    case 'text':
    case 'textarea': {
      const base = typeof spec.defaultValue === 'string' ? spec.defaultValue : '';
      return base.length === 0 ? 'Altered' : 'X';
    }
    case 'select': {
      const options = spec.control.options;
      const base = typeof spec.defaultValue === 'string' ? spec.defaultValue : '';
      const alt = options.find((entry) => entry.value !== base)?.value ?? base;
      return alt === base ? spec.defaultValue : alt;
    }
    case 'alignment': {
      const options = spec.control.options;
      const base = typeof spec.defaultValue === 'string' ? spec.defaultValue : '';
      const alt = options.find((entry) => entry !== base);
      return alt === undefined ? base : alt;
    }
    case 'icon': {
      const base = typeof spec.defaultValue === 'string' ? spec.defaultValue : '';
      return ICON_NAMES.find((entry) => entry !== base) ?? base;
    }
    case 'color': {
      const roles = spec.control.roles ?? [];
      const base = typeof spec.defaultValue === 'string' ? spec.defaultValue : '';
      const alt = roles.find((entry) => entry !== base);
      return alt === undefined ? base : alt;
    }
    case 'list': {
      const base = Array.isArray(spec.defaultValue) ? (spec.defaultValue as readonly string[]) : [];
      return base.length === 0 ? ['One'] : [...base, 'One-more-item'];
    }
    default:
      return spec.defaultValue;
  }
}

/**
 * Number candidates for the probe, in preference order.
 *
 * The step depends on the widget's semantics, which the schema cannot say: an
 * item-count prop caps at the mock dataset's length (raising it is invisible),
 * while `table-map.columns` only re-flows at the 1-vs-multi boundary. So the
 * probe offers several genuinely different values and the test keeps the first
 * one that changes the DOM — a prop that NO value changes is inert and fails.
 */
function numberCandidates(spec: WidgetPropSchema[string]): readonly number[] {
  const min = spec.control.kind === 'number' ? (spec.control.min ?? 0) : 0;
  const max = spec.control.kind === 'number' ? (spec.control.max ?? min + 1) : min + 1;
  const base = typeof spec.defaultValue === 'number' ? spec.defaultValue : min;
  const ordered: number[] = [];
  for (const candidate of [base - 1, base + 1, min, max]) {
    if (candidate >= min && candidate <= max && candidate !== base && !ordered.includes(candidate)) {
      ordered.push(candidate);
    }
  }
  return ordered;
}

function renderAt(type: string, props: Record<string, unknown>) {
  return render(
    <WidgetRenderer
      instance={{ instanceId: 'p', type: type as never, props }}
      tokens={DEFAULT_TOKENS}
      mode="light"
      enabled
      label={`${type} label`}
      disabledLabel="Module disabled"
    />,
  ).container.innerHTML;
}

describe('every editable prop changes the rendered output', () => {
  beforeAll(() => {
    registerBuilderI18n();
  });
  afterEach(() => {
    resetBuilderI18nForTests();
    document.body.innerHTML = '';
  });

  for (const definition of WIDGET_DEFINITIONS) {
    const specNames = Object.keys(definition.props);
    if (specNames.length === 0) {
      it(`${definition.type} has no editable props (nothing to prove)`, () => {
        expect(definition.props).toEqual({});
      });
      continue;
    }

    describe(definition.type, () => {
      for (const name of specNames) {
        it(`changes output when "${name}" changes`, () => {
          const spec = definition.props[name]!;
          const defaults = defaultPropsFor(definition.type);
          const candidates = Array.isArray(alternativeFor(name, spec))
            ? (alternativeFor(name, spec) as readonly number[])
            : ([alternativeFor(name, spec)] as readonly unknown[]);

          const baseMarkup = renderAt(definition.type, defaults);
          const changedMarkup = candidates.find((alt) => {
            expect(alt, `alternative for "${name}" must differ from its default`).not.toEqual(
              defaults[name],
            );
            return renderAt(definition.type, { ...defaults, [name]: alt }) !== baseMarkup;
          });

          expect(
            changedMarkup,
            `at least one editable value of "${definition.type}.${name}" must reach the DOM`,
          ).toBeDefined();
        });
      }
    });
  }
});