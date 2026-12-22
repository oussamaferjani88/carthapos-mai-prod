import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useEffect } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import '@/i18n/config';

import { PosBuilderShell } from './PosBuilder';
import { BuilderProvider } from '../../store/BuilderProvider';
import { useBuilderDispatch, useBuilderDocument } from '../../store/builderContext';
import { docV1 } from '../../test/docV1';

// Heavy render tests. Alone each takes ~1.5s or less, but the first
// render in a worker pays the cold module transform, which on the full parallel
// builder run can pass the 5s default; the timeout covers that cold start.
vi.setConfig({ testTimeout: 20_000 });

/**
 * The layout never changes under a held pointer: pressing an unselected widget
 *    selects it, but the docked inspector only slides in once the press ends
 *    (otherwise the canvas re-centres mid-drag and the widget lands off-cell).
 */

let select: (id: string | null) => void = () => undefined;
function Driver() {
  const dispatch = useBuilderDispatch();
  const pageId = useBuilderDocument().activePageId;
  useEffect(() => {
    select = (instanceId) => dispatch({ type: 'widget/select', pageId, instanceId });
  }, [dispatch, pageId]);
  return null;
}

beforeEach(() => {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: true,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => true,
    onchange: null,
  })) as unknown as typeof window.matchMedia;
});
afterEach(() => cleanup());

function renderShell() {
  return render(
    <MemoryRouter>
      <BuilderProvider document={docV1()}>
        <Driver />
        <PosBuilderShell onSave={() => undefined} />
      </BuilderProvider>
    </MemoryRouter>,
  );
}

describe('the inspector never moves the canvas under a held pointer', () => {
  it('waits for the press on a canvas box to end before sliding in', () => {
    renderShell();
    // The side folded by the user: the case where a selection would slide it in.
    fireEvent.click(screen.getByTestId('right-panel-close'));
    const box = document.createElement('div');
    box.setAttribute('data-testid', 'canvas-box-probe');
    const canvas = document.createElement('div');
    canvas.setAttribute('data-pb-canvas', 'edit');
    canvas.append(box);
    document.body.append(canvas);

    // The press and the selection it makes arrive together.
    act(() => {
      fireEvent.pointerDown(box);
      select('w-grid');
    });
    expect(screen.getByTestId('builder-inspector-panel')).toHaveAttribute('data-state', 'closed');

    act(() => {
      fireEvent.pointerUp(window);
    });
    expect(screen.getByTestId('builder-inspector-panel')).toHaveAttribute('data-state', 'open');
    canvas.remove();
  });

  it('opens at once for a selection that is not a canvas press (layers, keyboard)', () => {
    renderShell();
    act(() => select('w-grid'));
    expect(screen.getByTestId('builder-inspector-panel')).toHaveAttribute('data-state', 'open');
  });
});

