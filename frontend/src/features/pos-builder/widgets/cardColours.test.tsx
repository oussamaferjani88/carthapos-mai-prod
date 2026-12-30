import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';

import '@/i18n/config';

import { DEFAULT_TOKENS } from '../contract/designTokens';
import type { WidgetInstance } from '../contract/layoutDocument';
import { registerBuilderI18n } from '../i18n/register';
import { contrastRatio } from '../utils/contrast';
import { isBlockOffered } from '../components/panels/pageKinds';
// @ts-expect-error: the till is plain JavaScript.
import { LIVE_WIDGET_TYPES } from '../../../../../pos-template/src/layout-renderer/designNavigation.js';
import { STOCK_PAGE_ID } from '../templates/posPages';
import { WIDGET_DEFINITIONS } from './registry';
import { styleOverrideVars } from './styleOverrides';
import { tokenVariables } from './tokens';
import { WIDGET_VARIANTS, variantPropOf } from './variants/catalog';
import { WidgetRenderer } from './WidgetRenderer';

registerBuilderI18n();
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const theme = tokenVariables(DEFAULT_TOKENS, { mode: 'light' });
const vars = (style: Parameters<typeof styleOverrideVars>[0]) => styleOverrideVars(style, theme) as Record<string, string>;
const show = (type: string, props: Record<string, unknown> = {}, style?: WidgetInstance['style']) =>
  render(
    <WidgetRenderer
      instance={{ instanceId: 'w', type: type as never, props, style }}
      tokens={DEFAULT_TOKENS}
      mode="light"
      enabled
      label="block"
      disabledLabel=""
    />,
  );

describe('the background chosen for one card', () => {
  it('is the colour the card is drawn on, with text that can be read there', () => {
    for (const backgroundColor of ['#0F172A', '#FFE08A', '#FFFFFF', '#7F1D1D', '#8A8A8A']) {
      const out = vars({ backgroundColor });
      expect(out['--pb-surface']).toBe(backgroundColor);
      for (const name of ['--pb-text', '--pb-success', '--pb-danger', '--pb-warning', '--pb-info']) {
        expect(contrastRatio(out[name] ?? theme[name as keyof typeof theme]!, backgroundColor), `${name} on ${backgroundColor}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('never makes a variable refer to itself, and keeps the buttons visible on the main colour', () => {
    const out = vars({ backgroundColor: 'primary', textColor: 'text' });
    for (const [name, value] of Object.entries(out)) expect(value).not.toContain(`var(${name})`);
    expect(out['--pb-surface']).toBe(theme['--pb-primary']);
    expect(out['--pb-primary']).not.toBe(theme['--pb-primary']);
    expect(out['--pb-on-primary']).toBe(theme['--pb-primary']);
  });

  it('leaves every other card alone', () => {
    expect(vars({ radius: 4 })).toEqual({ '--pb-radius': '4px' });
  });
});

describe('styles and shapes', () => {
  it('draws each style as itself, in every block', () => {
    for (const [type, variants] of Object.entries(WIDGET_VARIANTS)) {
      const drawn = variants.map((variant) => {
        const view = show(type, { [variantPropOf(type as never)]: variant.id });
        const html = view.container.innerHTML;
        view.unmount();
        return html;
      });
      expect(new Set(drawn).size, type).toBe(variants.length);
    }
  }, 20_000); // every style of every block: over a hundred drawings

  it('gives the ticket’s buttons the shape asked, and leaves them alone otherwise', () => {
    show('cart', { buttonShape: 'pill' });
    expect(document.querySelector('[data-pb-buttons="pill"] style')?.textContent).toContain('999px');
    cleanup();
    show('cart', { buttonShape: 'theme' });
    expect(document.querySelector('[data-pb-buttons]')).toBeNull();
  });

  it('keeps a way to be paid on every ticket, with or without the keypad', () => {
    for (const variant of WIDGET_VARIANTS.cart!) {
      const view = show('cart', { variant: variant.id });
      expect(view.container.textContent, variant.id).toMatch(/Encaisser|Espèces|Charge|Pay|Cash/i);
      view.unmount();
    }
  });
});

describe('the clock', () => {
  it('tells the real time and keeps running', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 2, 5, 9, 4, 58));
    show('clock-date', { showSeconds: true });
    expect(screen.getByText('09:04:58')).toBeInTheDocument();
    act(() => void vi.advanceTimersByTime(3000));
    expect(screen.getByText('09:05:01')).toBeInTheDocument();
  });
});

describe('the blocks offered on a page', () => {
  it('are all ones the till draws there: one it cannot draw would cost the whole page', () => {
    const live = new Set<string>(LIVE_WIDGET_TYPES);
    for (const pageId of ['dashboard', 'sales', STOCK_PAGE_ID]) {
      const offered = WIDGET_DEFINITIONS.filter(({ type }) => isBlockOffered(pageId, type));
      expect(offered.length).toBeGreaterThan(2);
      for (const { type } of offered) expect(live.has(type), `${type} on ${pageId}`).toBe(true);
    }
  });
});
