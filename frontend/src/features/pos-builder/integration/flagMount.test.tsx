import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup } from '@testing-library/react';

/**
 * Exercises the real `React.lazy` boundary in `LazyPosBuilder`.
 *
 * `PosBuilderApp` is not stubbed out with a plain mock component: the mock
 * factory increments a counter when the module is *evaluated*. That is what
 * lets the flag-off case prove the builder chunk is never requested, rather
 * than merely proving it never rendered.
 */

let builderModuleEvaluations = 0;

vi.mock('../PosBuilderApp', () => {
  builderModuleEvaluations += 1;
  return {
    default: function PosBuilderAppMock({ onSave }: { onSave?: () => void }) {
      return (
        <div data-testid="pos-builder-app" onClick={() => onSave?.()}>
          builder shell
        </div>
      );
    },
  };
});

async function loadEntry(flag: boolean) {
  vi.resetModules();
  builderModuleEvaluations = 0;
  vi.doMock('../config/featureFlag', () => ({ POS_BUILDER_V1: flag }));
  const mod = await import('../LazyPosBuilder');
  return mod.PosBuilderEntry;
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 25));

describe('PosBuilderEntry feature-flag mount', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('flag off: renders the legacy element and never requests the builder chunk', async () => {
    const Entry = await loadEntry(false);

    render(<Entry legacy={<div data-testid="legacy-customizer" />} onSave={() => {}} />);

    expect(screen.getByTestId('legacy-customizer')).toBeDefined();
    expect(screen.queryByTestId('pos-builder-app')).toBeNull();
    expect(builderModuleEvaluations).toBe(0);

    // Give any stray dynamic import every chance to resolve first.
    await flush();

    expect(screen.getByTestId('legacy-customizer')).toBeDefined();
    expect(screen.queryByTestId('pos-builder-app')).toBeNull();
    expect(builderModuleEvaluations).toBe(0);
  });

  it('flag on: shows the Suspense fallback first, then the builder shell', async () => {
    const Entry = await loadEntry(true);

    render(<Entry legacy={<div data-testid="legacy-customizer" />} onSave={() => {}} />);

    // Legacy is never mounted while the flag is on.
    expect(screen.queryByTestId('legacy-customizer')).toBeNull();

    // The lazy chunk has not resolved yet, so the fallback is on screen.
    expect(screen.getByRole('status').getAttribute('aria-busy')).toBe('true');
    expect(screen.queryByTestId('pos-builder-app')).toBeNull();
    expect(builderModuleEvaluations).toBe(0);

    await waitFor(() => {
      expect(screen.getByTestId('pos-builder-app')).toBeDefined();
    });

    expect(builderModuleEvaluations).toBe(1);
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.queryByTestId('legacy-customizer')).toBeNull();
  });

  it('flag on: forwards onSave to the builder', async () => {
    const Entry = await loadEntry(true);
    const onSave = vi.fn();

    render(<Entry legacy={<div />} onSave={onSave} />);

    await waitFor(() => {
      expect(screen.getByTestId('pos-builder-app')).toBeDefined();
    });

    screen.getByTestId('pos-builder-app').click();
    expect(onSave).toHaveBeenCalledTimes(1);
  });
});