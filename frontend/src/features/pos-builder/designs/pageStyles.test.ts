import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PAGE_STYLES, pageRadius, pageStyleAttributes, pageStyleOf } from './pageStyles';
import { DESIGNS } from './registry';

const css = readFileSync(join(process.cwd(), 'src/features/pos-builder/page-styles.css'), 'utf8');
const PARTS = ['head', 'stats', 'tabs', 'list', 'box', 'product', 'menu', 'button'] as const;

describe('the pages outside the blocks follow the model', () => {
  it('gives every model its own style, and no style to an unknown one', () => {
    expect(Object.keys(PAGE_STYLES).sort()).toEqual(DESIGNS.map((design) => design.id).sort());
    expect(pageStyleOf({})).toBeNull();
    expect(pageStyleOf({ design: { id: 'toString' } })).toBeNull();
    expect(pageRadius({})).toBeNull();
  });

  it('never gives two models the same look', () => {
    const styles = Object.entries(PAGE_STYLES);
    for (const [index, [id, style]] of styles.entries()) {
      for (const [other, second] of styles.slice(index + 1)) {
        const different = PARTS.filter((part) => style[part] !== second[part]);
        expect(different.length, `${id} and ${other} differ only by ${different.join(', ')}`).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it('takes the attributes off when a design has no model', () => {
    expect(Object.values(pageStyleAttributes(null)).every((value) => value === undefined)).toBe(true);
    expect(pageStyleAttributes(PAGE_STYLES.bistrot)['data-pg-head']).toBe('carte');
  });

  it('draws every title, list, box and figure a model asks for', () => {
    // « plain » and the like are the till's own look: nothing to draw.
    const own = new Set(['plain', 'strip', 'pills', 'lines', 'line', 'top', 'grid']);
    for (const [id, style] of Object.entries(PAGE_STYLES)) {
      for (const part of ['head', 'stats', 'tabs', 'list', 'box', 'menu'] as const) {
        if (!own.has(style[part])) expect(css, `${id}: ${part} ${style[part]}`).toContain(`[data-pg-${part}='${style[part]}']`);
      }
    }
  });
});
