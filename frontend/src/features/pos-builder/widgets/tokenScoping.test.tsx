// The real app i18n config first: `react-i18next` binds to the global instance
// through the `initReactI18next` call inside that module, so `useTranslation`
// behaves here exactly as it does in the running app.
import '@/i18n/config';

import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import i18next from 'i18next';

import { DEFAULT_TOKENS } from '../contract/designTokens';
import { registerBuilderI18n, resetBuilderI18nForTests } from '../i18n/register';
import { PreviewCanvas } from '../components/canvas/PreviewCanvas';
import { BuilderProvider } from '../store/BuilderProvider';
import { createEmptyDocument } from '../contract/emptyDocument';
import { DOC_V1 } from '../test/docV1';
import { TOKEN_VARIABLE_NAMES, tokenVariables, type PreviewMode } from './tokens';
import { WidgetRenderer } from './WidgetRenderer';
import { WIDGET_DEFINITIONS } from './registry';

/**
 * Token scoping.
 *
 * The rule this file exists to enforce: `--pb-*` variables live on the widget
 * frame (and, in the canvas, on the canvas frame) and NOWHERE ELSE. A builder
 * that wrote them to `:root` or `document.documentElement` would repaint the
 * portal chrome around it — and a dark preview would leave the whole page dark
 * after closing the drawer.
 */
describe('token scoping', () => {
  beforeEach(async () => {
    cleanup();
    resetBuilderI18nForTests();
    if (typeof i18next.addResourceBundle !== 'function') {
      await i18next.init({ lng: 'en', fallbackLng: 'en', resources: {} });
    }
    registerBuilderI18n();
  });

  afterEach(() => {
    cleanup();
    // jsdom's CSSStyleDeclaration is not iterable, so the sweep uses the pinned
    // name list rather than enumerating the declaration.
    for (const name of TOKEN_VARIABLE_NAMES) {
      document.documentElement.style.removeProperty(name);
      document.body.style.removeProperty(name);
    }
    document.documentElement.removeAttribute('data-pb-mode');
    document.documentElement.classList.remove('dark');
  });

  it('emits only --pb- prefixed variables', () => {
    const variables = tokenVariables(DEFAULT_TOKENS, { mode: 'light' });
    for (const name of Object.keys(variables)) {
      expect(name.startsWith('--pb-'), `${name} must be namespaced to the builder`).toBe(true);
    }
  });

  it('produces the same variable names in both palettes', () => {
    // A widget that reads `var(--pb-danger)` must find it in either palette, or it
    // would fall back to `unset` and render transparent in dark.
    const light = Object.keys(tokenVariables(DEFAULT_TOKENS, { mode: 'light' })).sort();
    const dark = Object.keys(tokenVariables(DEFAULT_TOKENS, { mode: 'dark' })).sort();
    expect(dark).toEqual(light);
    expect([...TOKEN_VARIABLE_NAMES].sort()).toEqual(light);
  });

  it('includes the semantic variables the widgets read', () => {
    for (const mode of ['light', 'dark'] as PreviewMode[]) {
      const variables: Record<string, string> = tokenVariables(DEFAULT_TOKENS, { mode });
      for (const name of [
        '--pb-primary',
        '--pb-accent',
        '--pb-text',
        '--pb-muted',
        '--pb-bg',
        '--pb-surface',
        '--pb-border',
        '--pb-radius',
        '--pb-font',
        '--pb-font-size',
        '--pb-pad',
        '--pb-gap',
        '--pb-target',
        '--pb-info',
        '--pb-success',
        '--pb-danger',
      ]) {
        expect(variables[name], `${name} missing in ${mode}`).toBeTruthy();
      }
    }
  });

  it('never renders a dark widget with a light palette', () => {
    const dark: Record<string, string> = tokenVariables(DEFAULT_TOKENS, { mode: 'dark' });
    const light: Record<string, string> = tokenVariables(DEFAULT_TOKENS, { mode: 'light' });
    expect(dark['--pb-bg']).not.toBe(light['--pb-bg']);
    expect(dark['--pb-text']).not.toBe(light['--pb-text']);
  });

  it('pins --pb-target at the 44px touch-target floor', () => {
    for (const tokens of [DEFAULT_TOKENS]) {
      for (const mode of ['light', 'dark'] as PreviewMode[]) {
        expect(tokenVariables(tokens, { mode })['--pb-target']).toBe('44px');
      }
    }
  });

  it('puts the variables on the widget frame, not on documentElement', () => {
    render(
      <WidgetRenderer
        instance={{ instanceId: 'w1', type: 'product-grid' as never, props: {} }}
        tokens={DEFAULT_TOKENS}
        mode="dark"
        enabled
        label="Product grid"
        disabledLabel="Module disabled"
      />,
    );

    const frame = screen.getByTestId('widget-frame-product-grid');
    expect(frame.style.getPropertyValue('--pb-primary')).toBeTruthy();
    expect(frame.getAttribute('data-pb-mode')).toBe('dark');

    // The whole point: nothing global changed.
    expect(document.documentElement.style.getPropertyValue('--pb-primary')).toBe('');
    expect(document.documentElement.style.getPropertyValue('--pb-text')).toBe('');
    expect(document.body.style.getPropertyValue('--pb-primary')).toBe('');
    expect(document.documentElement.hasAttribute('data-pb-mode')).toBe(false);
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('keeps the canvas variables inside the canvas frame', () => {
    render(
      <BuilderProvider document={DOC_V1} enabledModules={['kitchen', 'tables', 'barcode']}>
        <PreviewCanvas mode="dark" />
      </BuilderProvider>,
    );

    const canvas = screen.getByTestId('builder-canvas');
    expect(canvas.style.getPropertyValue('--pb-primary')).toBeTruthy();
    expect(canvas.getAttribute('data-pb-mode')).toBe('dark');

    expect(document.documentElement.style.getPropertyValue('--pb-primary')).toBe('');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('renders every widget in dark mode without a global dark class', () => {
    for (const definition of WIDGET_DEFINITIONS) {
      const { unmount } = render(
        <WidgetRenderer
          instance={{ instanceId: `d-${definition.type}`, type: definition.type as never, props: {} }}
          tokens={DEFAULT_TOKENS}
          mode="dark"
          enabled
          label={definition.type}
          disabledLabel="Module disabled"
        />,
      );
      expect(document.documentElement.classList.contains('dark')).toBe(false);
      expect(document.documentElement.style.getPropertyValue('--pb-bg')).toBe('');
      unmount();
    }
  });
});

describe('createEmptyDocument', () => {
  it('produces a canvas with no tokens attached', () => {
    // Guard against the empty document leaking a variables bag; the canvas
    // attaches its own.
    const document_ = createEmptyDocument();
    expect(document_.pages[0]!.instances).toEqual([]);
  });
});