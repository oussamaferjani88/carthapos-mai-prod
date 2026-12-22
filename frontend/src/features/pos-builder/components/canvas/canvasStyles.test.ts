import { afterEach, describe, expect, it } from 'vitest';

import {
  CANVAS_ROOT_ATTRIBUTE,
  CANVAS_STYLE_MARKER,
  injectCanvasStyles,
} from './canvasStyles';

/**
 * The scoped canvas stylesheet.
 *
 * The point of scoping is a claim about the DOCUMENT, not about the builder: a rule
 * in `<head>` that is not scoped still applies to any element with a matching class
 * name, forever, in this page and any lazy chunk that lands later. So the tests
 * check both halves of the claim — that no selector is unscoped, and that a matching
 * class outside the canvas does not actually match.
 */

afterEach(() => {
  for (const style of document.querySelectorAll(`style[${CANVAS_STYLE_MARKER}]`)) {
    style.remove();
  }
});

describe('scoped canvas stylesheet', () => {
  it('injects exactly one style element however many times it is called', () => {
    injectCanvasStyles();
    injectCanvasStyles();
    injectCanvasStyles();
    expect(document.querySelectorAll(`style[${CANVAS_STYLE_MARKER}]`)).toHaveLength(1);
  });

  it('re-injects after the element is removed, rather than remembering that it ran', () => {
    injectCanvasStyles();
    document.querySelector(`style[${CANVAS_STYLE_MARKER}]`)?.remove();
    injectCanvasStyles();
    expect(document.querySelectorAll(`style[${CANVAS_STYLE_MARKER}]`)).toHaveLength(1);
  });

  it('injects into a document other than the global one', () => {
    // A second builder in another document (an iframe preview, a test) must not
    // depend on `document.head` having already been touched.
    const other = document.implementation.createHTMLDocument('other');
    injectCanvasStyles(other);
    expect(other.querySelectorAll(`style[${CANVAS_STYLE_MARKER}]`)).toHaveLength(1);
    expect(document.querySelectorAll(`style[${CANVAS_STYLE_MARKER}]`)).toHaveLength(0);
  });

  it('prefixes every selector with the canvas root', () => {
    // A bare `.pb-card` rule would apply to the whole page. Parsing the
    // sheet rather than grepping it means a selector split across lines or written
    // as a comma group is still checked.
    injectCanvasStyles();
    const sheet = [...document.querySelectorAll('style')]
      .map((style) => style.sheet)
      .filter((value): value is CSSStyleSheet => value !== null)
      .flatMap((value) => [...value.cssRules]);

    expect(sheet.length).toBeGreaterThan(0);
    const offenders: string[] = [];
    for (const rule of sheet) {
      if (rule instanceof CSSImportRule || rule instanceof CSSMediaRule) continue;
      if (!(rule instanceof CSSStyleRule)) continue;
      for (const selector of rule.selectorText.split(',')) {
        const trimmed = selector.trim();
        if (!trimmed.startsWith(`[${CANVAS_ROOT_ATTRIBUTE}]`)) {
          offenders.push(trimmed);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it('does not apply to a matching class outside the canvas root', () => {
    injectCanvasStyles();
    const outside = document.createElement('div');
    outside.className = 'pb-zoom-plane';
    document.body.append(outside);

    const scoped = document.createElement('div');
    scoped.setAttribute(CANVAS_ROOT_ATTRIBUTE, '');
    const inside = document.createElement('div');
    inside.className = 'pb-zoom-plane';
    scoped.append(inside);
    document.body.append(scoped);

    const positionOf = (element: HTMLElement): string =>
      getComputedStyle(element).position;

    expect(positionOf(inside)).toBe('relative');
    expect(positionOf(outside)).not.toBe('relative');

    outside.remove();
    scoped.remove();
  });

});