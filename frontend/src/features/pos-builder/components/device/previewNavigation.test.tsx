import { afterEach, describe, expect, it } from 'vitest';
import { useEffect } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import i18n from 'i18next';

import '@/i18n/config';

import { registerBuilderI18n } from '../../i18n/register';
import { DASHBOARD_PAGE_ID, posPages } from '../../templates/posPages';
import { BuilderProvider } from '../../store/BuilderProvider';
import { useBuilderDispatch, useBuilderState } from '../../store/builderContext';
import { createEmptyDocument } from '../../test/fixtures';
import type { LayoutDocument } from '../../contract/layoutDocument';
import { useActivePage } from '../../store/selectors';
import { BuilderDeviceFrame } from './BuilderDeviceFrame';
import { gridAreaSize, useFrameSize } from './frameSize';

registerBuilderI18n();

afterEach(() => cleanup());

/** The reference five-page POS document (Dashboard + Sales + Stock + Reports + Settings). */
function posDocument(): LayoutDocument {
  return { ...createEmptyDocument(), pages: [...posPages()], activePageId: DASHBOARD_PAGE_ID };
}

function AsPreview() {
  const dispatch = useBuilderDispatch();
  useEffect(() => {
    dispatch({ type: 'ui/setMode', mode: 'preview' });
  }, [dispatch]);
  return null;
}

function Probe() {
  const page = useActivePage();
  const dirty = useBuilderState().ui.dirty;
  return (
    <>
      <span data-testid="active-page">{page.pageId}</span>
      <span data-testid="doc-dirty">{String(dirty)}</span>
    </>
  );
}

function renderFrame(preview: boolean, enabledModules?: readonly string[]) {
  return render(
    <BuilderProvider document={posDocument()} enabledModules={enabledModules}>
      {preview ? <AsPreview /> : null}
      <BuilderDeviceFrame preset="standard">
        <Probe />
      </BuilderDeviceFrame>
    </BuilderProvider>,
  );
}

describe('preview sidebar navigation', () => {
  it('keeps the rail inert in edit mode', () => {
    renderFrame(false);
    expect(screen.getByTestId('pos-sidebar')).toBeTruthy();
    // No live controls until preview mounts the demo.
    expect(screen.queryByTestId('pos-sidebar-nav-dashboard')).toBeNull();
    expect(screen.queryByTestId('pos-sidebar-nav-sales')).toBeNull();
  });

  it('makes the reference pages live and marks the current one active', () => {
    renderFrame(true);
    expect(screen.getByTestId('pos-sidebar-nav-dashboard')).toBeTruthy();
    expect(screen.getByTestId('pos-sidebar-item-dashboard')).toHaveAttribute(
      'data-pb-active',
      'true',
    );
    expect(screen.getByTestId('active-page').textContent).toBe('dashboard');
  });

  it('tags destinations without a designed page as coming soon', () => {
    // Produits is the till's own catalogue screen: listed here, opened in the till.
    renderFrame(true, ['inventory']);
    expect(screen.getByTestId('pos-sidebar-item-products')).toHaveAttribute(
      'title',
      i18n.t('chrome.comingSoon', { ns: 'posBuilder' }),
    );
    expect(screen.queryByTestId('pos-sidebar-nav-products')).toBeNull();
    for (const id of ['inventory', 'reports', 'settings']) expect(screen.getByTestId(`pos-sidebar-nav-${id}`)).toBeTruthy();
  });

  it('navigates the Stock item to the Stock page, as in the till', () => {
    renderFrame(true, ['inventory']);
    fireEvent.click(screen.getByTestId('pos-sidebar-nav-inventory'));
    expect(screen.getByTestId('active-page').textContent).toBe('stock');
    expect(screen.getByTestId('pos-sidebar-item-inventory')).toHaveAttribute('data-pb-active', 'true');
  });

  it('navigates the Reports item to the Reports page', () => {
    renderFrame(true);
    fireEvent.click(screen.getByTestId('pos-sidebar-nav-reports'));
    expect(screen.getByTestId('active-page').textContent).toBe('reports');
    expect(screen.getByTestId('pos-sidebar-item-reports')).toHaveAttribute(
      'data-pb-active',
      'true',
    );
  });

  it('navigates the Settings item to the Settings page', () => {
    renderFrame(true);
    fireEvent.click(screen.getByTestId('pos-sidebar-nav-settings'));
    expect(screen.getByTestId('active-page').textContent).toBe('settings');
    expect(screen.getByTestId('pos-sidebar-item-settings')).toHaveAttribute(
      'data-pb-active',
      'true',
    );
  });

  it('navigates the preview without dirtying the document', () => {
    renderFrame(true);
    expect(screen.getByTestId('doc-dirty').textContent).toBe('false');

    fireEvent.click(screen.getByTestId('pos-sidebar-nav-sales'));

    expect(screen.getByTestId('active-page').textContent).toBe('sales');
    expect(screen.getByTestId('pos-sidebar-item-sales')).toHaveAttribute('data-pb-active', 'true');
    expect(screen.getByTestId('pos-sidebar-item-dashboard')).not.toHaveAttribute('data-pb-active');
    // The whole point: browsing the preview is not an edit.
    expect(screen.getByTestId('doc-dirty').textContent).toBe('false');
  });

  it('the menu button folds a menu with names, and the page takes the room', () => {
    const Area = () => {
      const frame = useFrameSize();
      return <span data-testid="area">{frame ? gridAreaSize(frame.width, frame.height, frame.sidebar).width : ''}</span>;
    };
    render(
      <BuilderProvider document={{ ...posDocument(), shell: { sidebar: 'labeled' } }}>
        <AsPreview />
        <BuilderDeviceFrame preset="standard"><Area /></BuilderDeviceFrame>
      </BuilderProvider>,
    );
    expect(screen.getByTestId('area').textContent).toBe('1182');
    fireEvent.click(screen.getByTestId('pos-sidebar-toggle'));
    expect(screen.getByTestId('pos-sidebar').style.width).toBe('64px');
    expect(screen.getByTestId('area').textContent).toBe('1302');
    fireEvent.click(screen.getByTestId('pos-sidebar-toggle'));
    expect(screen.getByTestId('area').textContent).toBe('1182');
  });
});
