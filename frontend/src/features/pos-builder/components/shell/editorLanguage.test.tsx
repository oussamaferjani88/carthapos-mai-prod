import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useEffect } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import i18next from 'i18next';

import '@/i18n/config';

import { PosBuilderShell } from './PosBuilder';
import { BuilderProvider } from '../../store/BuilderProvider';
import { useBuilderDispatch, useBuilderDocument } from '../../store/builderContext';
import { docV1 } from '../../test/docV1';
import { registerBuilderI18n } from '../../i18n/register';
import { applyTemplate } from '../../templates/sectorTemplates';
import {
  EDITOR_LANGUAGE_STORAGE_KEY,
  currentEditorLanguage,
  setEditorLanguage,
} from '../../i18n/editorLanguage';

/**
 * The editor's own language switch (top bar "…" → Editor language, and the command
 * palette): every visible string of the top bar, the Appearance, Elements, Pages and
 * Templates panels, the inspector and the palette changes between French and English,
 * in both directions, and no raw key is ever shown.
 */

registerBuilderI18n();
vi.setConfig({ testTimeout: 60_000 });

/**
 * Strings that are the same word in both languages, or not language at all (codes,
 * font and language names, sector names). Any OTHER string that is identical in fr and
 * en is an untranslated string and fails the test.
 */
const SAME_IN_BOTH = new Set([
  'Studio', 'Nocturne', 'Minute',
  'Logo', 'Email', 'TND', 'EUR', 'USD', 'GBP', 'CHF', 'Français', 'English', 'Español', 'Deutsch',
  'Accent', 'Surface', 'Style', 'Compact', 'Navigation', 'Inter', 'Segoe UI', 'Helvetica', 'Georgia',
  'Courier New', 'Animations', 'Tables', 'Menu', 'Production', 'Structure', 'Pages', '5 pages', 'Stock',
  'Designs', 'Service', 'Restaurant', 'Café', 'Services', 'Design', 'Position', 'Actions', 'Suggestions', '6 pages',
  'Ctrl+Z', 'Ctrl+Shift+Z',
  // A block style's name and a screen size, the same word in both languages; a demo card's title.
  'Minimal', 'Standard', 'Profit', 'Normal',
  // The fonts of the models.
  'Archivo', 'Figtree', 'Fredoka', 'IBM Plex Sans', 'Instrument Sans', 'Jost', 'Lexend', 'Lora', 'Manrope', 'Nunito', 'Outfit',
  'Plus Jakarta Sans', 'Quicksand', 'Rubik', 'Source Sans 3', 'Space Grotesk', 'Urbanist', 'Work Sans',
  // shadcn's Dialog renders a fixed sr-only "Close" (src/components/ui/dialog.tsx, outside the builder).
  'Close',
]);

/** A lucide icon id, as the KPI cards' icon picker lists them. */
const ICON_ID = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

/** A translation key rendered instead of its text (`palette.stockTable.name`…). */
const RAW_KEY = /^[a-z][a-zA-Z]*(\.[a-zA-Z0-9-]+)+$/;

let selectFirst: () => void = () => undefined;
function Driver() {
  const dispatch = useBuilderDispatch();
  const doc = useBuilderDocument();
  useEffect(() => {
    selectFirst = () => {
      const page = doc.pages.find((p) => p.instances.length > 0);
      if (!page) throw new Error('template has no widget');
      dispatch({ type: 'page/activate', pageId: page.pageId });
      dispatch({ type: 'widget/select', pageId: page.pageId, instanceId: page.instances[0]!.instanceId });
    };
  }, [dispatch, doc]);
  return null;
}

/** Text nodes plus aria-label / title / placeholder of everything under `el`. */
function texts(el: Element): string[] {
  const out = new Set<string>();
  el.querySelectorAll('*').forEach((node) => {
    // The shop's own content (a card's title) is the document's, the same in every editor language.
    if (node.closest('[data-pb-content="true"]')) return;
    for (const child of Array.from(node.childNodes)) {
      const value = child.nodeType === 3 ? child.textContent?.trim() : '';
      if (value) out.add(value);
    }
    for (const attr of ['aria-label', 'title', 'placeholder']) {
      const value = node.getAttribute(attr)?.trim();
      if (value) out.add(value.replace(/ #[0-9A-Fa-f]{3,8}$/, ''));
    }
  });
  return [...out];
}

type Areas = Record<string, string[]>;

async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

async function openLeft(id: string) {
  const button = screen.getByTestId(`rail-item-${id}`);
  if (button.getAttribute('aria-pressed') !== 'true' && button.getAttribute('aria-current') !== 'true') {
    fireEvent.click(button);
  }
  await settle();
  if (!screen.queryByTestId('builder-left-panel')) {
    fireEvent.click(button);
    await settle();
  }
  return screen.getByTestId('builder-left-panel');
}

async function openRight(id: string) {
  await withResizeObserver(async () => {
    const trigger = screen.getByTestId('topbar-more');
    trigger.focus();
    fireEvent.keyDown(trigger, { key: 'Enter' });
    await settle();
    fireEvent.click(await screen.findByTestId(`more-${id}`));
    await settle();
  });
  return screen.getByTestId('builder-inspector-panel');
}

/** Everything an operator reads, area by area, in the current language. */
async function readAreas(): Promise<Areas> {
  const areas: Areas = {};
  areas.topbar = texts(screen.getByTestId('builder-topbar'));
  areas.toolbar = texts(screen.getByTestId('builder-toolbar'));
  for (const id of ['appearance', 'sale', 'widgets', 'pages', 'templates']) areas[id] = texts(await openLeft(id));
  for (const id of ['history', 'shop']) areas[`right-${id}`] = texts(await openRight(id));
  act(() => selectFirst());
  await settle();
  areas.inspector = texts(screen.getByTestId('builder-inspector-panel'));
  return areas;
}

async function readPalette(): Promise<string[]> {
  fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
  await settle();
  const strings = texts(screen.getByTestId('command-palette'));
  fireEvent.keyDown(screen.getByTestId('command-palette'), { key: 'Escape' });
  await settle();
  return strings;
}

function renderEditor() {
  return render(
    <MemoryRouter>
      <BuilderProvider document={applyTemplate(docV1(), 'cafe')}>
        <Driver />
        <PosBuilderShell onSave={() => undefined} />
      </BuilderProvider>
    </MemoryRouter>,
  );
}

/** Opens the top bar "…" menu (Radix opens on keyboard in jsdom) and picks a language. */
async function pickFromTopbar(language: 'fr' | 'en') {
  const trigger = screen.getByTestId('topbar-more');
  trigger.focus();
  fireEvent.keyDown(trigger, { key: 'Enter' });
  await settle();
  fireEvent.click(await screen.findByTestId(`topbar-editor-language-${language}`));
  await settle();
}

async function pickFromPalette(language: 'fr' | 'en') {
  fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
  await settle();
  fireEvent.click(screen.getByTestId(`command-editor-language-${language}`));
  await settle();
}

function untranslated(fr: Areas, en: Areas): string[] {
  const out: string[] = [];
  for (const area of Object.keys(fr)) {
    const english = new Set(en[area]);
    for (const value of fr[area] ?? []) {
      // Icon ids (`trending-up`) are values in an icon picker, not words to translate.
      if (ICON_ID.test(value)) continue;
      if (english.has(value) && /[A-Za-zÀ-ÿ]{3,}/.test(value) && !SAME_IN_BOTH.has(value)) out.push(`${area}: ${value}`);
    }
  }
  return out;
}

function rawKeys(areas: Areas): string[] {
  return Object.entries(areas).flatMap(([area, values]) => values.filter((v) => RAW_KEY.test(v)).map((v) => `${area}: ${v}`));
}

// The palette (cmdk) needs a ResizeObserver; the shell must NOT see one while it measures
// its width (with a no-op observer it would read 0px and close the side panels).
function withResizeObserver<T>(fn: () => Promise<T>): Promise<T> {
  const g = globalThis as unknown as { ResizeObserver?: unknown };
  const previous = g.ResizeObserver;
  g.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  return fn().finally(() => {
    if (previous === undefined) delete g.ResizeObserver;
    else g.ResizeObserver = previous;
  });
}

beforeEach(async () => {
  window.matchMedia = vi.fn().mockReturnValue({
    matches: true, media: '', onchange: null, dispatchEvent: () => true,
    addEventListener: () => undefined, removeEventListener: () => undefined,
    addListener: () => undefined, removeListener: () => undefined,
  }) as unknown as typeof window.matchMedia;
  Element.prototype.scrollIntoView ??= () => undefined;
  window.localStorage.removeItem(EDITOR_LANGUAGE_STORAGE_KEY);
  await i18next.changeLanguage('fr');
});
afterEach(async () => {
  cleanup();
  window.localStorage.removeItem(EDITOR_LANGUAGE_STORAGE_KEY);
  await i18next.changeLanguage('en');
});

describe('editor language switch', () => {
  it('fr → en from the top bar menu, en → fr from the command palette: every area translates, no raw key', async () => {
    renderEditor();
    const fr = await readAreas();
    const frPalette = await withResizeObserver(readPalette);

    await withResizeObserver(() => pickFromTopbar('en'));
    expect(currentEditorLanguage()).toBe('en');
    expect(window.localStorage.getItem(EDITOR_LANGUAGE_STORAGE_KEY)).toBe('en');
    const en = await readAreas();
    const enPalette = await withResizeObserver(readPalette);

    expect(untranslated({ ...fr, palette: frPalette }, { ...en, palette: enPalette })).toEqual([]);
    expect(rawKeys({ ...fr, palette: frPalette })).toEqual([]);
    expect(rawKeys({ ...en, palette: enPalette })).toEqual([]);
    // A few anchors, so an empty area cannot pass.
    expect(en.topbar).toContain(i18next.t('posBuilder:topbar.preview', { lng: 'en' }));
    expect(fr.topbar).toContain(i18next.t('posBuilder:topbar.preview', { lng: 'fr' }));
    for (const area of ['appearance', 'sale', 'widgets', 'pages', 'templates', 'inspector', 'right-shop']) {
      expect(en[area]!.length).toBeGreaterThan(5);
    }

    await withResizeObserver(() => pickFromPalette('fr'));
    expect(currentEditorLanguage()).toBe('fr');
    expect(window.localStorage.getItem(EDITOR_LANGUAGE_STORAGE_KEY)).toBe('fr');
    const back = await readAreas();
    // The save status may have moved ("Saved" → "Unsaved changes"): compare the rest.
    const status = (lng: string) => [i18next.t('posBuilder:topbar.savedStatus', { lng }), i18next.t('posBuilder:topbar.unsavedStatus', { lng })];
    const withoutStatus = (values: string[] | undefined) => (values ?? []).filter((v) => !status('fr').includes(v));
    expect(withoutStatus(back.topbar)).toEqual(withoutStatus(fr.topbar));
  });

  it('the remembered editor language is applied when the editor opens', async () => {
    window.localStorage.setItem(EDITOR_LANGUAGE_STORAGE_KEY, 'en');
    await i18next.changeLanguage('fr');
    renderEditor();
    await settle();
    expect(currentEditorLanguage()).toBe('en');
    expect(screen.getByTestId('topbar-try').textContent).toContain(i18next.t('posBuilder:topbar.preview', { lng: 'en' }));
  });

  it('a storage failure does not stop the switch', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceeded');
    });
    try {
      await setEditorLanguage('en');
      expect(currentEditorLanguage()).toBe('en');
    } finally {
      setItem.mockRestore();
    }
  });

  it('the Shop tab language is labelled as the GENERATED POS language, distinct from the editor language', async () => {
    renderEditor();
    const panel = await openRight('shop');
    const label = panel.querySelector('label[for="pb-brand-language"]');
    expect(label?.textContent).toBe(i18next.t('posBuilder:brand.language', { lng: 'fr' }));
    expect(label?.textContent).not.toBe(i18next.t('posBuilder:editorLanguage.label', { lng: 'fr' }));
    expect(panel.querySelector('#pb-brand-language')?.getAttribute('aria-describedby')).toBe('pb-brand-language-hint');
    // Switching the EDITOR language never touches the document's POS language.
    const select = panel.querySelector('#pb-brand-language') as HTMLSelectElement;
    const before = select.value;
    await withResizeObserver(() => pickFromTopbar('en'));
    expect((screen.getByTestId('builder-inspector-panel').querySelector('#pb-brand-language') as HTMLSelectElement).value).toBe(before);
  });
});
