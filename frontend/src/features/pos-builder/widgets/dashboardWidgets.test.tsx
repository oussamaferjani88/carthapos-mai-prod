// The real app i18n config first, so `useTranslation` binds exactly as it does
// in the running app. Same reason as `renderMatrix.test.tsx`.
import '@/i18n/config';

import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

import { POS_BUILDER_NAMESPACE, registerBuilderI18n, resetBuilderI18nForTests } from '../i18n/register';
import i18n from 'i18next';
import { summaryLabel } from './summaryLabel';
import { GreetingHeader } from './GreetingHeader';
import { KpiTile } from './KpiTile';
import { KeyValueCard } from './KeyValueCard';
import { RankedList } from './RankedList';
import { MOCK_KEY_VALUE_CARDS, MOCK_RANKED_ITEMS } from './mockData';

/**
 * The three dashboard widgets, beyond the generic matrices.
 *
 * `renderMatrix` proves they render at every size in both palettes and
 * `propRender` proves every editable prop reaches the DOM. Neither can say
 * anything about the things that are specific to these widgets: that each of the
 * key-value card's three presets actually paints its own data, that a hostile
 * text prop is rendered as TEXT and never as markup, and that the ranking caps
 * its rows and formats with the brand currency. That is this file.
 */

beforeAll(() => {
  registerBuilderI18n();
});

afterEach(() => {
  resetBuilderI18nForTests();
  cleanup();
});

function labelOf(element: Element | null): string | null {
  return element?.getAttribute('aria-label') ?? null;
}

describe('dashboard widgets accessible names', () => {
  it('names the greeting header', () => {
    const { container } = render(
      <GreetingHeader greeting="" showClock showStatus statusLabel="" />,
    );
    expect(labelOf(container.firstElementChild)).toBe(
      i18n.t(`${POS_BUILDER_NAMESPACE}:widgets.greetingHeader.name`),
    );
  });

  it('names the key-value card', () => {
    const { container } = render(
      <KeyValueCard title="" variant="status-icon" statusLabel="" />,
    );
    expect(labelOf(container.firstElementChild)).toBe(
      i18n.t(`${POS_BUILDER_NAMESPACE}:widgets.keyValueCard.name`),
    );
  });

  it('names the ranked list', () => {
    const { container } = render(
      <RankedList title="" maxItems={5} showCurrency currency="EUR" currencyPosition="before" />,
    );
    expect(labelOf(container.firstElementChild)).toBe(
      i18n.t(`${POS_BUILDER_NAMESPACE}:widgets.rankedList.name`),
    );
  });
});

describe('key-value card variants', () => {
  it.each(['status-icon', 'key-value', 'status'] as const)(
    'paints the "%s" preset from its own mock payload',
    (variant) => {
      const card = MOCK_KEY_VALUE_CARDS[variant];
      // The data names them in French, the screen shows them in its own language.
      const shown = (text: string) => summaryLabel(text, (key) => i18n.t(`${POS_BUILDER_NAMESPACE}:${key}`));
      render(<KeyValueCard title="" variant={variant} statusLabel="" />);

      // The title falls back to the preset's own title, and every row's label and
      // value must be on screen — proving the variant actually selects data.
      expect(screen.getByText(shown(card.title))).toBeInTheDocument();
      for (const row of card.rows) {
        expect(screen.getByText(shown(row.label))).toBeInTheDocument();
        expect(screen.getByText(row.value)).toBeInTheDocument();
      }
    },
  );

  it('shows the till pill for the "status" preset even with no typed label', () => {
    render(<KeyValueCard title="" variant="status" statusLabel="" />);
    expect(
      screen.getByText(i18n.t(`${POS_BUILDER_NAMESPACE}:widgets.keyValueCard.tillOpen`)),
    ).toBeInTheDocument();
  });

  it('keeps the pill hidden for other presets until a label is typed', () => {
    const { unmount } = render(<KeyValueCard title="" variant="key-value" statusLabel="" />);
    expect(
      screen.queryByText(i18n.t(`${POS_BUILDER_NAMESPACE}:widgets.keyValueCard.tillOpen`)),
    ).toBeNull();
    unmount();

    render(<KeyValueCard title="" variant="key-value" statusLabel="Service midi" />);
    expect(screen.getByText('Service midi')).toBeInTheDocument();
  });
});

describe('ranked list', () => {
  it('caps its rows at maxItems', () => {
    render(<RankedList title="" maxItems={3} showCurrency currency="EUR" currencyPosition="before" />);
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getByText(MOCK_RANKED_ITEMS[0]!.name)).toBeInTheDocument();
    expect(screen.queryByText(MOCK_RANKED_ITEMS[3]!.name)).toBeNull();
  });

  it('never asks for more rows than the mock dataset holds', () => {
    render(<RankedList title="" maxItems={10} showCurrency currency="EUR" currencyPosition="before" />);
    expect(screen.getAllByRole('listitem')).toHaveLength(MOCK_RANKED_ITEMS.length);
  });

  it('formats the amount with the brand currency, before or after', () => {
    const { unmount } = render(
      <RankedList title="" maxItems={1} showCurrency currency="EUR" currencyPosition="before" />,
    );
    expect(screen.getByText('€336.00')).toBeInTheDocument();
    unmount();

    render(<RankedList title="" maxItems={1} showCurrency currency="USD" currencyPosition="after" />);
    expect(screen.getByText('336.00 $')).toBeInTheDocument();
  });

  it('drops the currency entirely when showCurrency is off', () => {
    render(<RankedList title="" maxItems={1} showCurrency={false} currency="EUR" currencyPosition="before" />);
    expect(screen.getByText('336.00')).toBeInTheDocument();
    expect(screen.queryByText('€336.00')).toBeNull();
  });
});

describe('kpi tile reference content', () => {
  it('names the tile from its own label and figure', () => {
    const { container } = render(
      <KpiTile showDelta={false} align="left" label="Revenus du jour" value="1247.50" />,
    );
    expect(container.querySelector('article')?.getAttribute('aria-label')).toBe(
      'Revenus du jour: 1247.50',
    );
  });

  it('formats the figure with the brand currency, before or after', () => {
    const before = render(
      <KpiTile showDelta={false} align="left" value="1247.50" isCurrency currency="EUR" currencyPosition="before" />,
    );
    expect(screen.getByText('€1247.50')).toBeInTheDocument();
    before.unmount();

    render(
      <KpiTile showDelta={false} align="left" value="1247.50" isCurrency currency="USD" currencyPosition="after" />,
    );
    expect(screen.getByText('1247.50 $')).toBeInTheDocument();
  });

  it('draws the tinted chip for a chosen icon or a non-default tint only', () => {
    // Default: no icon, `primary` tint — no chip, so an old document is unchanged.
    const plain = render(<KpiTile showDelta={false} align="left" />);
    expect(plain.container.querySelector('article span[aria-hidden]')).toBeNull();
    plain.unmount();

    // A non-default tint alone shows the chip, which is what makes `tint` editable.
    const tinted = render(<KpiTile showDelta={false} align="left" tint="green" />);
    expect(tinted.container.querySelector('article span[aria-hidden]')).not.toBeNull();
    tinted.unmount();

    // A known icon draws a glyph inside the chip.
    const iconic = render(<KpiTile showDelta={false} align="left" icon="euro" />);
    expect(iconic.container.querySelector('article span[aria-hidden] svg')).not.toBeNull();
  });

  it('draws no chip for an unknown icon and never crashes', () => {
    const { container } = render(<KpiTile showDelta={false} align="left" icon="not-a-real-icon" />);
    expect(container.querySelector('article span[aria-hidden]')).toBeNull();
    expect(container.querySelector('article')).not.toBeNull();
  });
});

describe('dashboard widgets resist hostile text props', () => {
  const HOSTILE = '<img src=x onerror="alert(1)">';
  const LONG = 'A'.repeat(500);
  const RTL = 'مرحبا بالعالم';
  const EMOJI = '🍕🥖☕';

  it('renders an HTML-shaped greeting as inert text', () => {
    const { container } = render(
      <GreetingHeader greeting={HOSTILE} showClock showStatus statusLabel="" />,
    );
    expect(container.textContent).toContain(HOSTILE);
    // Rendered as text, so no element was created from it.
    expect(container.querySelector('img')).toBeNull();
  });

  it('renders a hostile title and status label as inert text', () => {
    const { container } = render(
      <KeyValueCard title={HOSTILE} variant="key-value" statusLabel={HOSTILE} />,
    );
    expect(container.textContent).toContain(HOSTILE);
    expect(container.querySelector('img')).toBeNull();
  });

  it('renders a hostile KPI label and figure as inert text', () => {
    const { container } = render(
      <KpiTile showDelta={false} align="left" label={HOSTILE} value={HOSTILE} />,
    );
    expect(container.textContent).toContain(HOSTILE);
    expect(container.querySelector('img')).toBeNull();
  });

  it('survives very long, RTL and emoji strings in every text prop', () => {
    for (const value of [LONG, RTL, EMOJI]) {
      const greeting = render(
        <GreetingHeader greeting={value} showClock showStatus statusLabel={value} />,
      );
      expect(greeting.container.textContent).toContain(value);
      greeting.unmount();

      const card = render(<KeyValueCard title={value} variant="key-value" statusLabel={value} />);
      expect(card.container.textContent).toContain(value);
      card.unmount();

      const ranked = render(
        <RankedList title={value} maxItems={5} showCurrency currency="EUR" currencyPosition="before" />,
      );
      expect(ranked.container.textContent).toContain(value);
      ranked.unmount();

      const kpi = render(<KpiTile showDelta={false} align="left" label={value} value={value} />);
      expect(kpi.container.textContent).toContain(value);
      kpi.unmount();
    }
  });
});
