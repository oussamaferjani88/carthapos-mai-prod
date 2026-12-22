import { describe, expect, it, afterEach, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';

import '@/i18n/config';

import { BuilderProvider } from '../../store/BuilderProvider';
import { useBuilderState } from '../../store/builderContext';
import { currentDocument } from '../../store/reducer';
import i18next from 'i18next';
import type { DesignTokens } from '../../contract/designTokens';
import type { LayoutDocument } from '../../contract/layoutDocument';
import { DEFAULT_TOKENS } from '../../contract/designTokens';
import { docV1 } from '../../test/docV1';
import { contrastRatio, formatRatio } from '../../utils/contrast';
import { DARK_PRESET_OVERRIDES } from '../../widgets/tokens';
import { ThemePanel } from './ThemePanel';

// Heavy render tests. Alone each takes ~1.5s or less, but the first
// render in a worker pays the cold module transform, which on the full parallel
// builder run can pass the 5s default; the timeout covers that cold start.
vi.setConfig({ testTimeout: 20_000 });

afterEach(() => cleanup());

let latestDocument: LayoutDocument | null = null;
let previewMode: 'light' | 'dark' = 'light';
let previewTokens: DesignTokens | null = null;
let historyLength = 0;

function Probe() {
  const state = useBuilderState();
  previewMode = state.ui.previewMode;
  previewTokens = state.ui.previewTokens;
  latestDocument = currentDocument(state);
  historyLength = state.history.past.length;
  return null;
}

function renderTheme() {
  return render(
    <BuilderProvider document={docV1()}>
      <ThemePanel />
      <Probe />
    </BuilderProvider>,
  );
}

const hexFieldFor = (label: string) =>
  screen.getByLabelText(i18next.t('posBuilder:theme.hexField', { role: label })) as HTMLInputElement;

const baseTokens = () => latestDocument?.tokens;
const baseColor = () => latestDocument?.tokens.color;

/** The "Warm café" preset button, found by its translated title. */
function presetButton(): HTMLElement {
  return screen.getByRole('button', {
    name: new RegExp(`^${i18next.t('posBuilder:theme.presets.warmCafe')}`),
  });
}

describe('ThemePanel', () => {
  it('edits the light palette by default', () => {
    renderTheme();
    expect(previewMode).toBe('light');
    expect(latestDocument?.tokens.color.primary).toBe('#3B82F6');
  });

  it('lists every one of the 8 POS colour roles', () => {
    renderTheme();
    for (const role of [
      'primary',
      'secondary',
      'accent',
      'background',
      'text',
      'muted',
      'cardBackground',
      'cardBorder',
    ] as const) {
      expect(screen.getByLabelText(i18next.t(`posBuilder:theme.colors.${role}`))).toBeTruthy();
    }
  });

  it('switches the canvas palette to dark without touching tokens or history', () => {
    renderTheme();
    fireEvent.click(screen.getByRole('button', { name: i18next.t('posBuilder:theme.modes.dark') }));
    expect(previewMode).toBe('dark');
    expect(screen.getByRole('button', { name: i18next.t('posBuilder:theme.modes.dark') })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    // UI-only: the document and its history are untouched.
    expect(baseTokens()).toEqual(docV1().tokens);
    expect(historyLength).toBe(0);
  });

  it('reports the default on-primary pair as low contrast and the rest as passing', () => {
    renderTheme();
    // #FFF on #3B82F6 measures 3.68:1 — below the 4.5 AA bar.
    expect(screen.getByText(`${i18next.t('posBuilder:theme.contrastFail')} ${i18next.t('posBuilder:theme.pairs.onPrimary')}`)).toBeTruthy();
    expect(screen.getByText('3.7:1')).toBeTruthy();
    // The passing trio is announced, not just colour-coded.
    expect(
      screen.getByText(`${i18next.t('posBuilder:theme.contrastPass')} ${i18next.t('posBuilder:theme.pairs.textOnBackground')}`),
    ).toBeTruthy();
    expect(
      screen.getByText(`${i18next.t('posBuilder:theme.contrastPass')} ${i18next.t('posBuilder:theme.pairs.mutedOnBackground')}`),
    ).toBeTruthy();
    expect(
      screen.getByText(`${i18next.t('posBuilder:theme.contrastPass')} ${i18next.t('posBuilder:theme.pairs.textOnSurface')}`),
    ).toBeTruthy();
  });

  it('re-evaluates contrast over the dark palette when dark is previewed', () => {
    renderTheme();
    fireEvent.click(screen.getByRole('button', { name: i18next.t('posBuilder:theme.modes.dark') }));
    // Text on the dark base is a NEW ratio; the brand colour is the client's in both
    // modes, so white on it stays the light palette's 3.7:1 (#3B82F6).
    const onPage = contrastRatio(DARK_PRESET_OVERRIDES.text!, DARK_PRESET_OVERRIDES.background!);
    expect(screen.getByText(formatRatio(onPage))).toBeTruthy();
    expect(screen.getByText('3.7:1')).toBeTruthy();
  });

  it('commits a strict-hex colour from the hex field on blur', () => {
    renderTheme();
    const field = hexFieldFor('Primary');
    fireEvent.change(field, { target: { value: '#123abc' } });
    // Not committed while typing.
    expect(baseColor()?.primary).toBe('#3B82F6');
    fireEvent.blur(field);
    expect(baseColor()?.primary).toBe('#123ABC');
    expect(historyLength).toBe(1);
  });

  it('reverts an invalid hex instead of storing it', () => {
    renderTheme();
    const field = hexFieldFor('Primary');
    fireEvent.change(field, { target: { value: '#12' } });
    fireEvent.blur(field);
    expect(field.value).toBe('#3B82F6');
    expect(baseColor()?.primary).toBe('#3B82F6');
  });

  it('changes the shape radius through the select', () => {
    renderTheme();
    const field = screen.getByLabelText(i18next.t('posBuilder:theme.radius')) as HTMLSelectElement;
    fireEvent.change(field, { target: { value: 'large' } });
    expect(baseTokens()?.shape.borderRadius).toBe('large');
  });

  it('changes the font through the select', () => {
    renderTheme();
    const field = screen.getByLabelText(i18next.t('posBuilder:theme.font')) as HTMLSelectElement;
    fireEvent.change(field, { target: { value: 'Segoe UI' } });
    expect(baseTokens()?.typography.fontFamily).toBe('Segoe UI');
  });

  it('toggles compact density and breadcrumbs in the shell group', () => {
    renderTheme();
    fireEvent.click(screen.getByLabelText(i18next.t('posBuilder:theme.compactMode')));
    expect(baseTokens()?.shell.compactMode).toBe(true);
    fireEvent.click(screen.getByLabelText(i18next.t('posBuilder:theme.breadcrumbs')));
    expect(baseTokens()?.shell.showBreadcrumbs).toBe(false);
  });

  it('previews a hovered preset on the canvas but keeps the document alone', () => {
    renderTheme();
    const button = presetButton();
    fireEvent.mouseEnter(button);
    // The canvas palette becomes the merged preset…
    expect(previewTokens?.color.primary).toBe('#7C2D12');
    // …while the document and history stay untouched.
    expect(baseColor()?.primary).toBe('#3B82F6');
    expect(historyLength).toBe(0);

    fireEvent.mouseLeave(button);
    expect(previewTokens).toBeNull();
  });

  it('clears a preset preview with Escape', () => {
    renderTheme();
    const button = presetButton();
    fireEvent.mouseEnter(button);
    expect(previewTokens).not.toBeNull();
    fireEvent.keyDown(button, { key: 'Escape' });
    expect(previewTokens).toBeNull();
  });

  it('applies a preset as ONE undo step after a confirm', () => {
    renderTheme();
    fireEvent.click(presetButton());
    const dialog = within(screen.getByRole('alertdialog'));
    dialog.getByText(
      i18next.t('posBuilder:theme.presetConfirmTitle', {
        name: i18next.t('posBuilder:theme.presets.warmCafe'),
      }),
    );

    // Cancel changes nothing.
    fireEvent.click(dialog.getByRole('button', { name: i18next.t('posBuilder:shell.cancel') }));
    expect(baseColor()?.primary).toBe('#3B82F6');

    // Apply: six groups share one gesture id → a single undo step.
    fireEvent.click(presetButton());
    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', {
        name: i18next.t('posBuilder:theme.applyPreset'),
      }),
    );
    expect(baseColor()?.primary).toBe('#7C2D12');
    expect(previewTokens).toBeNull();
    expect(historyLength).toBe(1);
  });

  it('resets the theme back to defaults as one step', () => {
    renderTheme();
    // Move the palette first so the reset has something to undo.
    fireEvent.click(presetButton());
    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', {
        name: i18next.t('posBuilder:theme.applyPreset'),
      }),
    );
    expect(baseColor()?.primary).toBe('#7C2D12');

    fireEvent.click(screen.getByRole('button', { name: i18next.t('posBuilder:theme.reset') }));
    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', {
        name: i18next.t('posBuilder:theme.reset'),
      }),
    );
    expect(baseColor()).toEqual(DEFAULT_TOKENS.color);
    expect(previewTokens).toBeNull();
    expect(historyLength).toBe(2);
  });
});