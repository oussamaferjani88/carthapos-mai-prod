import { describe, expect, it } from 'vitest';
import i18next from 'i18next';

// The real app config, so `registerBuilderI18n` finds a live instance exactly as
// it does at startup rather than having to fake one.
import '@/i18n/config';

import en from './en.json';
import fr from './fr.json';
import {
  BUILDER_LOCALES,
  POS_BUILDER_NAMESPACE,
  registerBuilderI18n,
  resetBuilderI18nForTests,
} from './register';

/**
 * Placeholder interpolation.
 *
 * i18next's default syntax is DOUBLE braces, `{{name}}`. A key written with single
 * braces renders the braces literally — the user sees `Delete page "Kitchen"?`
 * with the word "name" where the page name should be, and nothing in the app
 * errors, so it ships.
 *
 * That is not hypothetical: the Phase 3 bundles were written with single braces
 * (`panels.comingSoon`, `topbar.undoLabel`, `pageSettings.deletePageConfirm`, …)
 * and this file was written because those keys were found to be un-interpolated.
 * The lint below is the regression guard.
 */

function leafEntries(node: unknown, prefix = ''): Array<[string, string]> {
  if (node === null || typeof node !== 'object') return [[prefix, String(node)]];
  return Object.entries(node as Record<string, unknown>).flatMap(([key, value]) =>
    leafEntries(value, prefix ? `${prefix}.${key}` : key),
  );
}

/** A single-brace placeholder: `{name}` but not `{{name}}`. */
const SINGLE_BRACE = /(?<!\{)\{[^{}]+\}(?!\})/;

describe('posBuilder placeholders', () => {
  it('uses i18next double-brace syntax everywhere', () => {
    for (const [language, bundle] of [
      ['fr', fr],
      ['en', en],
    ] as const) {
      for (const [path, value] of leafEntries(bundle)) {
        expect(
          SINGLE_BRACE.test(value),
          `${language}${path} uses single braces, which i18next will not interpolate: ${value}`,
        ).toBe(false);
      }
    }
  });

  it('interpolates a placeholder end to end', async () => {
    resetBuilderI18nForTests();
    registerBuilderI18n();
    await i18next.changeLanguage('en');

    const title = i18next.t(`${POS_BUILDER_NAMESPACE}:templates.confirmTitle`, {
      page: 'Kitchen',
    });
    expect(title).toContain('Kitchen');
    expect(title).not.toContain('{{');
    expect(title).not.toMatch(SINGLE_BRACE);
  });

  it('interpolates the error fallback and the widget disabled reason', async () => {
    resetBuilderI18nForTests();
    registerBuilderI18n();

    for (const language of BUILDER_LOCALES) {
      await i18next.changeLanguage(language);
      const disabled = i18next.t(`${POS_BUILDER_NAMESPACE}:widgets.disabled`, { module: 'kitchen' });
      expect(disabled, `${language} disabled reason`).toContain('kitchen');
      expect(disabled).not.toMatch(SINGLE_BRACE);

      const error = i18next.t(`${POS_BUILDER_NAMESPACE}:widgets.error.title`, { widget: 'cart' });
      expect(error, `${language} error title`).toContain('cart');
      expect(error).not.toMatch(SINGLE_BRACE);
    }

    await i18next.changeLanguage('en');
  });

  it('interpolates the plural-ish count and the undo labels', async () => {
    resetBuilderI18nForTests();
    registerBuilderI18n();
    await i18next.changeLanguage('en');

    expect(i18next.t(`${POS_BUILDER_NAMESPACE}:pages.pageCount`, { count: 3 })).toContain('3');
    expect(i18next.t(`${POS_BUILDER_NAMESPACE}:panels.comingSoon`, { name: 'Layers' })).toContain('Layers');
    expect(i18next.t(`${POS_BUILDER_NAMESPACE}:topbar.undoLabel`, { action: 'move' })).toContain('move');
    expect(
      i18next.t(`${POS_BUILDER_NAMESPACE}:pageSettings.deletePageConfirm`, { name: 'Kitchen' }),
    ).toContain('Kitchen');
  });
});