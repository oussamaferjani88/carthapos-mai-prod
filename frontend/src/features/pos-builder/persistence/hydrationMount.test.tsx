import '@/i18n/config';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import { PosBuilderApp } from '../PosBuilderApp';
import { buildDocumentFromConfiguration } from '../contract/legacyHydration';
import { saveDraft } from './draft';

/**
 * THE HYDRATION MATRIX THROUGH THE REAL MOUNT (Phase 7.1E).
 *
 * `flagMount.test.tsx` deliberately MOCKS `PosBuilderApp` so it can count how
 * many times the module was evaluated. This file is the opposite: it mounts the
 * REAL `PosBuilderApp` — real hydrate, real draft/history/assets persistence,
 * real Provider, real shell, real EditableCanvas — and lets
 * each source in the hydration priority produce visible evidence end to end.
 *
 * THE ONE JSdom ACCOMMODATION. jsdom has no layout engine, so
 * `getBoundingClientRect` is always 0 and `EditableCanvas` would stay in its
 * honest "unmeasured" state and paint no widgets. The canvas itself supports a
 * `width` prop for exactly this situation, but the shell does not forward one.
 * Only the `useMeasuredWidth` LEAF hook is therefore stubbed (the same number the
 * isolated canvas tests inject via their `width` prop); everything else —
 * hydration, storage, providers, shell, canvas renderer — is untouched.
 * Without this line nothing in jsdom could ever prove that a mounted document
 * PAINTS, and this matrix exists to prove exactly that.
 */
vi.mock('../widgets/useMeasuredWidth', () => ({
  useMeasuredWidth: () => ({ ref: { current: null }, width: 1280, measured: true }),
}));

/**
 * Dialog identity is asserted by CONTENT, not by `role="dialog"`: at this
 * viewport the left panel is a `PanelDrawer` (also a dialog) that is open by
 * default, so a bare `getByRole('dialog')` matches the drawer.
 */

/** A flat legacy configuration with a plain identity, for fallback rows. */
function legacyConfig(businessName: string) {
  return { businessName, primaryColor: '#112233', sector: 'retail' };
}

const canvasCount = () => document.querySelectorAll('[data-testid^="canvas-box-"]').length;

// Each case mounts the WHOLE editor (shell, Look panel with its twelve theme cards,
// canvas, device frame). The first pays the cold-import cost too, which under a
// full parallel run can exceed vitest's 5s default, so the budget is explicit.
describe('hydration matrix through the real mount', { timeout: 20_000 }, () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => cleanup());

  it('opens the reference pages when there is no source: canvas paints, no dialog', () => {
    render(<MemoryRouter><PosBuilderApp projectKey="new" /></MemoryRouter>);

    expect(document.querySelector('[data-testid="canvas-unmeasured"]')).toBeNull();
    // A fresh builder now seeds the default template's Dashboard, so the canvas is
    // populated on first open rather than showing the empty state.
    expect(canvasCount()).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /download original|télécharger l'original/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /restore draft|restaurer le brouillon/i })).toBeNull();
  });

  it('opens a legacy-only configuration as a templated layout and paints its name', () => {
    render(<MemoryRouter><PosBuilderApp projectKey="legacy" configuration={legacyConfig('Le Gourmet')} /></MemoryRouter>);

    expect(canvasCount()).toBeGreaterThan(0);
    // The name paints in BOTH the fixed chrome header and the canvas's own
    // `header-bar` widget, so the query is by-all rather than unique.
    expect(screen.getAllByText('Le Gourmet').length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /download original|télécharger l'original/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /restore draft|restaurer le brouillon/i })).toBeNull();
  });

  it('lets a valid layoutDocument beat legacy keys and paint ITS name', () => {
    const layoutDocument = buildDocumentFromConfiguration({
      ...legacyConfig('Valid Cafe'),
      sector: 'cafe',
      primaryColor: '#446688',
    });
    render(
      <MemoryRouter>
        <PosBuilderApp
          projectKey="valid"
          configuration={{ ...legacyConfig('Legacy Diner'), layoutDocument }}
        />
      </MemoryRouter>,
    );

    expect(screen.getAllByText('Valid Cafe').length).toBeGreaterThan(0);
    expect(screen.queryByText('Legacy Diner')).toBeNull();
    expect(screen.queryByRole('button', { name: /download original|télécharger l'original/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /restore draft|restaurer le brouillon/i })).toBeNull();
  });

  it('drops unknown keys from a valid document silently and never mutates the raw config', () => {
    const layoutDocument = buildDocumentFromConfiguration({
      ...legacyConfig('Clean Bistro'),
      sector: 'restaurant',
      primaryColor: '#77aa22',
    });
    const withUnknowns: unknown = {
      ...layoutDocument,
      customCSS: '.x{color:red}',
      tokens: { ...layoutDocument.tokens, brandGuideline: 'never-a-key' },
    };
    const configuration = { ...legacyConfig('Legacy Diner'), layoutDocument: withUnknowns };
    render(<MemoryRouter><PosBuilderApp projectKey="unknowns" configuration={configuration} /></MemoryRouter>);

    expect(screen.getAllByText('Clean Bistro').length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /download original|télécharger l'original/i })).toBeNull();
    // The DOM painted the stripped doc, but the caller's raw value is untouched.
    expect((configuration.layoutDocument as { customCSS?: string }).customCSS).toBe('.x{color:red}');
  });

  it('falls back to legacy for an older (pre-v1) schema and shows the notice dialog', () => {
    render(
      <MemoryRouter>
        <PosBuilderApp
          projectKey="older"
          configuration={{ ...legacyConfig('Comfort Kitchen'), layoutDocument: { schemaVersion: 0 } }}
        />
      </MemoryRouter>,
    );

    expect(screen.getByText(/unmigratable-schema-version/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /download original|télécharger l'original/i })).toBeTruthy();
    // The fallback legacy document painted behind the dialog.
    expect(screen.getAllByText('Comfort Kitchen').length).toBeGreaterThan(0);
  });

  it('reports a corrupt layoutDocument and opens on the legacy fallback', () => {
    render(
      <MemoryRouter>
        <PosBuilderApp
          projectKey="corrupt"
          configuration={{
            ...legacyConfig('Paper Trail'),
            layoutDocument: { schemaVersion: 999, junk: true },
          }}
        />
      </MemoryRouter>,
    );

    expect(screen.getByText(/future-schema-version/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /download original|télécharger l'original/i })).toBeTruthy();
    expect(screen.getAllByText('Paper Trail').length).toBeGreaterThan(0);
  });

  it('proposes restore for a surviving draft and mounts the DRAFT document, not the config', () => {
    const draftDocument = buildDocumentFromConfiguration({ ...legacyConfig('Draft HQ'), sector: 'cafe' });
    saveDraft('draft', draftDocument, 1234);
    render(<MemoryRouter><PosBuilderApp projectKey="draft" configuration={legacyConfig('Legacy Diner')} /></MemoryRouter>);

    expect(screen.getByRole('button', { name: /restore draft|restaurer le brouillon/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^discard$|^ignorer$/i })).toBeTruthy();
    expect(screen.getAllByText('Draft HQ').length).toBeGreaterThan(0);
    expect(screen.queryByText('Legacy Diner')).toBeNull();
  });

  it('treats a corrupt draft as an absent draft and opens the config without a prompt', () => {
    saveDraft('corrupt-draft', { schemaVersion: 999, junk: true }, 1234);
    render(<MemoryRouter><PosBuilderApp projectKey="corrupt-draft" configuration={legacyConfig('Fallback Diner')} /></MemoryRouter>);

    expect(screen.getByText(/future-schema-version/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /restore draft|restaurer le brouillon/i })).toBeNull();
    expect(screen.getAllByText('Fallback Diner').length).toBeGreaterThan(0);
  });
});