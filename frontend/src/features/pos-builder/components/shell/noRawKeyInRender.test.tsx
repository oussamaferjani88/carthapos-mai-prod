import { render } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import '@/i18n/config';
import { I18nextProvider } from 'react-i18next';
import i18n from 'i18next';
import { MemoryRouter } from 'react-router-dom';

import { PosBuilderShell } from './PosBuilder';
import { BuilderProvider } from '../../store/BuilderProvider';
import { registerBuilderI18n } from '../../i18n/register';
import type { LayoutDocument } from '../../contract/layoutDocument';
import { createEmptyDocument } from '../../test/fixtures';

registerBuilderI18n();

// Seed minimal document
const doc: LayoutDocument = createEmptyDocument();

const keyList = [
  'shell.loading',
  'shell.openLeftPanel',
  'shell.openRightPanel',
  'shell.closePanel',
  'shell.leftPanel',
  'shell.rightPanel',
  'shell.title',
  'shell.subtitle',
  'shell.drawersHint',
  'rail.label',
  'rail.pages',
  'rail.widgets',
  'rail.layers',
  'rail.templates',
  'rail.brand',
  'rail.theme',
  'rail.pagesHint',
  'rail.widgetsHint',
  'rail.layersHint',
  'rail.templatesHint',
  'rail.brandHint',
  'rail.themeHint',
  'topbar.deviceCompact',
  'topbar.deviceStandard',
  'topbar.deviceWide',
  'topbar.undo',
  'topbar.redo',
  'topbar.save',
  'topbar.saving',
  'panels.widgetsTitle',
  'panels.widgetsHint',
  'panels.templatesTitle',
  'panels.templatesHint',
  'panels.brandTitle',
  'panels.brandHint',
  'panels.themeTitle',
  'panels.themeHint',
  'canvas.emptyPage',
  'canvas.emptyPageHint',
  'inspector.title',
  'inspector.noSelection',
  'inspector.tabsPlaceholder',
  // Phase 5 panels. The palette builds its labels from the registry, so the raw
  // key paths it could leak are the ones below.
  'layers.title',
  'layers.hint',
  'layers.empty',
  'layers.emptyHint',
  'layers.hidden',
  'layers.locked',
  'layers.suspended',
  'layers.renameLabel',
  'layers.selectedCount',
  'layers.confirmDeleteTitle',
  'layers.confirmDeleteBody',
  'palette.title',
  'palette.search',
  'palette.empty',
  'palette.categories.dashboard',
  'palette.categories.structure',
  'palette.categories.sales',
  'palette.categories.operations',
  'palette.categories.insight',
  'palette.categories.content',
  'palette.blocked.module',
  'palette.blocked.singleton',
  'canvas.invalidDrop.drop-occupied',
  'canvas.invalidDrop.drop-out-of-bounds',
  'canvas.invalidDrop.drop-below-min-size',
  'canvas.invalidDrop.drop-above-max-size',
  'canvas.invalidDrop.drop-zero-size',
  'canvas.invalidDrop.drop-not-allowed-here',
  'canvas.invalidDrop.generic',
  // Fixed POS chrome (sidebar/header/footer) painted by BuilderDeviceFrame.
  'chrome.menu',
  'chrome.navLabel',
  'chrome.nav.dashboard',
  'chrome.nav.sales',
  'chrome.nav.products',
  'chrome.nav.inventory',
  'chrome.nav.customers',
  'chrome.nav.reports',
  'chrome.nav.settings',
  'chrome.shield',
  'chrome.systemOnline',
  'chrome.userName',
  'chrome.roleAdmin',
  'chrome.poweredBy',
  'chrome.versionLabel',
  'chrome.online',
];

describe('PosBuilderShell renders no raw i18n key paths', () => {
  it('does not render any translation key as visible text', () => {
    render(
      <I18nextProvider i18n={i18n}>
        <MemoryRouter>
          <BuilderProvider document={doc}>
            <PosBuilderShell onSave={() => {}} />
          </BuilderProvider>
        </MemoryRouter>
      </I18nextProvider>,
    );

    // Check all text nodes
    const allText = Array.from(document.body.querySelectorAll('*'))
      .map((el) => el.textContent)
      .join('\n')
      .trim();

    for (const k of keyList) {
      expect(allText).not.toContain(k);
    }
  });
});
