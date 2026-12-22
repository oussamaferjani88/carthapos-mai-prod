import { afterEach, describe, expect, it, vi } from 'vitest';
import { useEffect } from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import i18next from 'i18next';

import '@/i18n/config';

import { registerBuilderI18n } from '../i18n/register';
import { BuilderProvider } from '../store/BuilderProvider';
import { useBuilderDispatch } from '../store/builderContext';
import { useActivePage } from '../store/selectors';
import { BuilderDeviceFrame } from '../components/device/BuilderDeviceFrame';
import { createEmptyDocument } from '../test/fixtures';
import { DESIGNS } from '../designs/registry';
import { applyTemplate, SECTOR_IDS } from './sectorTemplates';
import { USERS_PAGE_ID } from './posPages';
import { resolveInitialDocument } from '../persistence/hydrate';

/**
 * The Users page is in every sector template (not only in the five designs), so a
 * document built from ANY template shows a working Users entry — a real link, not
 * "coming soon" — in the sidebar of every design's shell (rail, labeled, top; brand or
 * light), and the entry opens the Users page.
 */

registerBuilderI18n();
vi.setConfig({ testTimeout: 30_000 });
afterEach(() => cleanup());

function AsPreview() {
  const dispatch = useBuilderDispatch();
  useEffect(() => {
    dispatch({ type: 'ui/setMode', mode: 'preview' });
  }, [dispatch]);
  return null;
}

function ActivePage() {
  return <span data-testid="active-page">{useActivePage().pageId}</span>;
}

const CASES = SECTOR_IDS.flatMap((sector) => DESIGNS.map((design) => [sector, design.id, design.shell] as const));

describe('the Users entry in every template × every design shell', () => {
  it.each(CASES)('%s template, %s shell', (sector, _design, shell) => {
    const document = { ...applyTemplate(createEmptyDocument(), sector), shell };
    render(
      <BuilderProvider document={document}>
        <AsPreview />
        <BuilderDeviceFrame preset="standard">
          <ActivePage />
        </BuilderDeviceFrame>
      </BuilderProvider>,
    );
    const item = screen.getByTestId('pos-sidebar-item-users');
    const label = i18next.t('posBuilder:chrome.nav.users');
    expect(item.getAttribute('title')).toBe(label);
    expect(item.textContent ?? '').not.toContain(i18next.t('posBuilder:chrome.comingSoon'));
    fireEvent.click(within(item).getByRole('button'));
    expect(screen.getByTestId('active-page').textContent).toBe(USERS_PAGE_ID);
  });

  it('the default document (nothing saved: hydration fallback) has the Users page after Settings', () => {
    const { initialDocument } = resolveInitialDocument({ configuration: null, projectKey: 'users-everywhere-test' });
    const ids = initialDocument.pages.map((page) => page.pageId);
    expect(ids.slice(-2)).toEqual(['settings', USERS_PAGE_ID]);
  });
});
