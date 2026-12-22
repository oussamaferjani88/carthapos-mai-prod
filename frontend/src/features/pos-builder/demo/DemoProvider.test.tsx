import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import { useDemoDispatch, useDemoState } from './demoContext';
import { DemoProvider } from './DemoProvider';

afterEach(() => cleanup());

let errorSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  // The "must be used within a DemoProvider" guard is asserted by rendering the
  // hook outside a provider, which makes React log the thrown error.
  errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  errorSpy.mockRestore();
});

function Probe() {
  const state = useDemoState();
  const dispatch = useDemoDispatch();
  return (
    <div>
      <span data-testid="demo-page">{state.currentPageId}</span>
      <span data-testid="demo-products">{state.products.length}</span>
      <button
        type="button"
        data-testid="demo-goto-sales"
        onClick={() => dispatch({ type: 'nav/goto', pageId: 'sales' })}
      >
        sales
      </button>
      <button
        type="button"
        data-testid="demo-reset"
        onClick={() => dispatch({ type: 'demo/reset' })}
      >
        reset
      </button>
    </div>
  );
}

describe('DemoProvider', () => {
  it('seeds the demo state from the initial page', () => {
    render(
      <DemoProvider initialPageId="sales">
        <Probe />
      </DemoProvider>,
    );
    expect(screen.getByTestId('demo-page').textContent).toBe('sales');
    expect(screen.getByTestId('demo-products').textContent).toBe('20');
  });

  it('defaults the current page to the dashboard', () => {
    render(
      <DemoProvider>
        <Probe />
      </DemoProvider>,
    );
    expect(screen.getByTestId('demo-page').textContent).toBe('dashboard');
  });

  it('navigates on dispatch and keeps the seed on reset', () => {
    render(
      <DemoProvider>
        <Probe />
      </DemoProvider>,
    );

    fireEvent.click(screen.getByTestId('demo-goto-sales'));
    expect(screen.getByTestId('demo-page').textContent).toBe('sales');

    fireEvent.click(screen.getByTestId('demo-reset'));
    // Reset restores the data but keeps the page the user is on.
    expect(screen.getByTestId('demo-page').textContent).toBe('sales');
    expect(screen.getByTestId('demo-products').textContent).toBe('20');
  });

  it('throws a clear error when the hooks are used outside the provider', () => {
    expect(() => render(<Probe />)).toThrow(/DemoProvider/);
  });
});
