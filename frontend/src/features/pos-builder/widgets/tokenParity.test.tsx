import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

import '@/i18n/config';

import { DEFAULT_TOKENS } from '../contract/designTokens';
import { BuilderProvider } from '../store/BuilderProvider';
import { PreviewCanvas } from '../components/canvas/PreviewCanvas';
import { WidgetFrame } from './WidgetFrame';
import { tokenVariables } from './tokens';
import { docV1 } from '../test/docV1';

/**
 * Decision: the canvas root and the widget frames read their `--pb-*` variables
 * from ONE helper, and the two sites must be byte-identical.
 *
 * WHY THIS IS PINNED BY A TEST. The token bag is attached in two places, and
 * Phase 4 shipped a working preview with the canvas carrying the variables and the
 * frames re-deriving their own. Two call sites of one pure helper cannot drift
 * while the helper takes the tokens and the mode and nothing else — but that
 * property is only true if BOTH sites pass the same arguments and use the same
 * helper. The day someone hand-builds a `--pb-*` map in a component, a widget
 * rendered inside the canvas would start resolving `var(--pb-muted)` against its
 * own stale palette while every other widget on the page uses the document's, and
 * the canvas would show one colour per widget.
 *
 * So this test reads the ACTUAL custom properties off both rendered elements and
 * compares them, rather than asserting that two functions are equal (which would
 * pass even if one site stopped calling the helper).
 */

/**
 * Only the `--pb-*` entries, as the raw strings the browser would resolve.
 *
 * Read from the serialised `style` attribute rather than from `element.style`:
 * jsdom's CSSOM (cssstyle) does not model custom properties, so iterating
 * `element.style` yields `{}` and every assertion below would pass vacuously.
 * React writes them with `setProperty`, which the attribute serializer does
 * preserve — that is exactly the string a browser would parse.
 */
function tokenBagFrom(element: HTMLElement): Record<string, string> {
  const attribute = element.getAttribute('style') ?? '';
  const out: Record<string, string> = {};
  for (const declaration of attribute.split(';')) {
    const separator = declaration.indexOf(':');
    if (separator < 0) continue;
    const name = declaration.slice(0, separator).trim();
    if (!name.startsWith('--pb-')) continue;
    out[name] = declaration.slice(separator + 1).trim();
  }
  return out;
}

afterEach(() => cleanup());

describe('token parity between the canvas root and the widget frames', () => {
  it.each([
    ['light', DEFAULT_TOKENS],
    ['dark', DEFAULT_TOKENS],
  ] as const)('emits the same bag in %s mode on both sites', (mode, tokens) => {
    const document = docV1();
    render(
      <BuilderProvider document={document}>
        <PreviewCanvas mode={mode} />
        <WidgetFrame widgetType="spacer" tokens={tokens} mode={mode} label="Spacer">
          <span>child</span>
        </WidgetFrame>
      </BuilderProvider>,
    );

    const canvasBag = tokenBagFrom(screen.getByTestId('builder-canvas'));
    const frameBag = tokenBagFrom(screen.getByTestId('widget-frame-spacer'));

    expect(Object.keys(frameBag).length).toBeGreaterThan(0);
    expect(frameBag).toEqual(canvasBag);
  });

  it('emits exactly what the shared helper emits, so neither site can hand-roll it', () => {
    const expected = tokenVariables(DEFAULT_TOKENS, { mode: 'light' });

    render(
      <WidgetFrame
        widgetType="spacer"
        tokens={DEFAULT_TOKENS}
        mode="light"
        label="Spacer"
      >
        <span>child</span>
      </WidgetFrame>,
    );

    expect(tokenBagFrom(screen.getByTestId('widget-frame-spacer'))).toEqual(expected);
  });

  it('keeps the parity for a token set with every group overridden', () => {
    // The default document happens to use the default palette for both palettes,
    // which would let a mode bug hide. This doc is deliberately asymmetric.
    const document = docV1();
    document.tokens.color.primary = '#101010';
    document.tokens.typography.fontSize = '17px';
    document.tokens.shell.compactMode = true;

    render(
      <BuilderProvider document={document}>
        <PreviewCanvas />
      </BuilderProvider>,
    );

    const canvasBag = tokenBagFrom(screen.getByTestId('builder-canvas'));
    const expected = tokenVariables(document.tokens, { mode: 'light' });

    expect(canvasBag).toEqual(expected);
    expect(canvasBag['--pb-primary']).toBe('#101010');
  });
});