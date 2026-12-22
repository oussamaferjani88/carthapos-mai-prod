import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import i18next from 'i18next';

import '@/i18n/config';

import { BuilderRail, DEFAULT_RAIL_ITEM } from './BuilderRail';

afterEach(() => cleanup());

const ITEMS = ['appearance', 'widgets', 'pages', 'templates'] as const;

function renderRail(overrides: Partial<Parameters<typeof BuilderRail>[0]> = {}) {
  return render(
    <BuilderRail
      activeItem="appearance"
      panelOpen
      onItemClick={() => undefined}
      onToggleFocus={() => undefined}
      {...overrides}
    />,
  );
}

describe('BuilderRail labels', () => {
  it('renders a visible label under every rail item, in order', () => {
    renderRail();

    const rail = screen.getByTestId('builder-rail');
    for (const id of ITEMS) {
      expect(within(rail).getByText(i18next.t(`posBuilder:rail.${id}`))).toBeInTheDocument();
    }
    expect(
      ITEMS.map((id) => screen.getByTestId(`rail-item-${id}`).compareDocumentPosition(rail)),
    ).toBeTruthy();
  });

  it('opens on « Modèle et thème » by default', () => {
    expect(DEFAULT_RAIL_ITEM).toBe('templates');
  });

  it('highlights the active item only while its panel is open', () => {
    const { rerender } = renderRail({ activeItem: 'pages' });
    expect(screen.getByTestId('rail-item-pages')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('rail-item-appearance')).toHaveAttribute('aria-pressed', 'false');

    rerender(
      <BuilderRail
        activeItem="pages"
        panelOpen={false}
        onItemClick={() => undefined}
        onToggleFocus={() => undefined}
      />,
    );
    expect(screen.getByTestId('rail-item-pages')).toHaveAttribute('aria-pressed', 'false');
  });

  it('reports clicks and the focus toggle, with the shortcut in the tooltip', () => {
    const onItemClick = vi.fn();
    const onToggleFocus = vi.fn();
    renderRail({ onItemClick, onToggleFocus });

    fireEvent.click(screen.getByTestId('rail-item-widgets'));
    expect(onItemClick).toHaveBeenCalledWith('widgets');

    const focus = screen.getByTestId('rail-focus-toggle');
    expect(focus.getAttribute('title')).toContain('(\\)');
    fireEvent.click(focus);
    expect(onToggleFocus).toHaveBeenCalledTimes(1);
  });
});
