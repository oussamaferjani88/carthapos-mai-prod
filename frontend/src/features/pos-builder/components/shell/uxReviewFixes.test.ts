import { describe, expect, it } from 'vitest';

import { EDITOR_ROOT_CLASS, EDITOR_STYLESHEET } from './editorStyles';
import en from '../../i18n/en.json';
import fr from '../../i18n/fr.json';

/**
 * The low-risk fixes from EDITOR_UX_REVIEW.md that live in styles and copy. The hover
 * fix is also measured in a real browser (e2e-builder/uxWalkthrough.e2e.spec.ts).
 */

/** The declarations of the rule whose selector list contains `selector` exactly. */
function ruleFor(selector: string): string {
  const scoped = selector.replace('${R}', `.${EDITOR_ROOT_CLASS}`);
  const index = EDITOR_STYLESHEET.indexOf(scoped.replace(`.${EDITOR_ROOT_CLASS}`, '${R}'));
  const at = index >= 0 ? index : EDITOR_STYLESHEET.indexOf(scoped);
  expect(at, `no rule for ${selector}`).toBeGreaterThanOrEqual(0);
  const open = EDITOR_STYLESHEET.indexOf('{', at);
  return EDITOR_STYLESHEET.slice(open + 1, EDITOR_STYLESHEET.indexOf('}', open));
}

describe('EDITOR_UX_REVIEW fixes', () => {
  it('U1: a pressed button keeps a dark fill and white text under the mouse ("Retour à l\'édition")', () => {
    const rule = ruleFor(".pbe-btn-secondary[aria-pressed='true']:not(:disabled):hover");
    expect(rule).toMatch(/background:\s*var\(--pbe-accent-hover\)/);
    expect(rule).toMatch(/color:\s*#ffffff/);
  });

  it('U3: element and design descriptions wrap to two lines instead of one truncated line', () => {
    for (const selector of ['.pbe-tile-desc', '.pbe-design-desc']) {
      const rule = ruleFor(selector);
      expect(rule).toMatch(/-webkit-line-clamp:\s*2/);
      expect(rule).not.toMatch(/white-space:\s*nowrap/);
    }
  });

  it('U2: the publish banner speaks to a shop owner (no "backend", no "generated app")', () => {
    for (const bundle of [fr, en]) {
      const text = (bundle as { persistence: { layoutPending: string } }).persistence.layoutPending.toLowerCase();
      expect(text).not.toMatch(/backend|générée|generated/);
    }
  });

  it('U4/U5: no developer words in the search box or the style options', () => {
    expect((fr as { palette: { search: string } }).palette.search.toLowerCase()).not.toContain('widget');
    expect((en as { palette: { search: string } }).palette.search.toLowerCase()).not.toContain('widget');
    expect((fr as { styleTab: { inherit: string } }).styleTab.inherit).not.toBe('Hériter');
    expect((en as { styleTab: { inherit: string } }).styleTab.inherit).not.toBe('Inherit');
  });
});
