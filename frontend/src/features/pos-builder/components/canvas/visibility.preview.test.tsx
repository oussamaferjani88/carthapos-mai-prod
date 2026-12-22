import { describe, expect, it, afterEach } from 'vitest';
import { cleanup, render, screen, within, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import '@/i18n/config';

import type { LayoutDocument } from '../../contract/layoutDocument';
import { BuilderProvider } from '../../store/BuilderProvider';
import { useBuilderDispatch } from '../../store/builderContext';
import { BuilderTopbar } from '../topbar/BuilderTopbar';
import { BuilderToolbar } from '../topbar/BuilderToolbar';
import { PreviewCanvas } from '../canvas/PreviewCanvas';
import { BuilderPreviewDemo } from '../shell/BuilderPreviewDemo';
import { EditableCanvas, type EditableCanvasProps } from '../canvas/EditableCanvas';
import { docV1 } from '../../test/docV1';

/** A widget whose visibility rules make it manager-only after 18:00. */
function gatedDocument(): LayoutDocument {
  const base = docV1();
  return {
    ...base,
    pages: [
      {
        ...base.pages[0]!,
        instances: base.pages[0]!.instances.map((instance) =>
          instance.instanceId === 'w-grid'
            ? {
                ...instance,
                visibility: [
                  { kind: 'role', values: ['manager'] },
                  { kind: 'timeRange', from: { h: 9, m: 0 }, to: { h: 18, m: 0 } },
                ],
              }
            : instance,
        ),
      },
    ],
  };
}

/** Pins the preview-as context on mount by speaking the same action language as the tab. */
function AsManager() {
  const dispatch = useBuilderDispatch();
  dispatch({ type: 'ui/setPreviewContext', previewContext: { role: 'manager', timeOfDay: 780 } });
  return null;
}

function AsCashier() {
  const dispatch = useBuilderDispatch();
  dispatch({ type: 'ui/setPreviewContext', previewContext: { role: 'cashier', timeOfDay: 780 } });
  return null;
}

function renderPreview(extra: React.ReactNode = null) {
  return render(
    <BuilderProvider document={gatedDocument()}>
      {extra}
      <PreviewCanvas />
    </BuilderProvider>,
  );
}

// The EditableCanvas needs a width (jsdom cannot measure) and every placement to
// exist, so the dimming test uses the full fixture with its own pinned context.
const editable = (): React.ReactElement<EditableCanvasProps> => (
  <EditableCanvas mode="light" width={1200} />
);

afterEach(() => cleanup());

describe('visibility — preview canvas', () => {
  it('SHOWS the gated widget when the preview role and time satisfy the rules', () => {
    renderPreview(<AsManager />);
    expect(screen.getByTestId('preview-grid')).toBeInTheDocument();
    expect(screen.getByTestId('canvas-box-w-grid')).toBeInTheDocument();
  });

  it('HIDES the gated widget when the preview role fails the rule', () => {
    renderPreview(<AsCashier />);
    expect(screen.queryByTestId('canvas-box-w-grid')).not.toBeInTheDocument();
    // The rest of the layout is untouched.
    expect(screen.getByTestId('canvas-box-w-header')).toBeInTheDocument();
  });

  it('HIDES the gated widget when the preview time is after the window', () => {
    function AsLateRing() {
      const dispatch = useBuilderDispatch();
      dispatch({ type: 'ui/setPreviewContext', previewContext: { role: 'manager', timeOfDay: 1080 } });
      return null;
    }
    renderPreview(<AsLateRing />);
    expect(screen.queryByTestId('canvas-box-w-grid')).not.toBeInTheDocument();
  });

  it('never dims in preview — an absent widget is removed, not faded', () => {
    renderPreview(<AsCashier />);
    const grid = screen.getByTestId('preview-grid');
    expect(within(grid).queryAllByTestId(/^canvas-box-.*visibility/)).toHaveLength(0);
  });
});

describe('visibility — editable canvas dims with a badge', () => {
  it('dims the gated widget and tags it with the hidden badge', () => {
    render(
      <BuilderProvider document={gatedDocument()}>
        <AsCashier />
        {editable()}
      </BuilderProvider>,
    );
    const handle = screen.getByTestId('canvas-box-w-grid');
    expect(handle).toHaveAttribute('data-pb-visibility', 'hidden');
    const badge = screen.getByTestId('visibility-badge-w-grid');
    expect(badge.textContent).toMatch(/hidden/i);
  });

  it('leaves no badge while the rules pass', () => {
    render(
      <BuilderProvider document={gatedDocument()}>
        <AsManager />
        {editable()}
      </BuilderProvider>,
    );
    expect(screen.getByTestId('canvas-box-w-grid')).not.toHaveAttribute('data-pb-visibility');
    expect(screen.queryByTestId('visibility-badge-w-grid')).not.toBeInTheDocument();
  });
});

describe('visibility — preview-as controls in the floating bar popover', () => {
  function renderTopbar() {
    const view = render(
      <MemoryRouter>
        <BuilderProvider document={docV1()}>
          <BuilderPreviewDemo>
            <BuilderTopbar device="standard" onDeviceChange={() => undefined} onOpenPanel={() => undefined}
              onSave={() => undefined}
              saving={false}
            />
            <BuilderToolbar />
          </BuilderPreviewDemo>
        </BuilderProvider>
      </MemoryRouter>,
    );
    return view;
  }

  /** Enters preview, then opens the "preview as" popover from its top-bar button. */
  function setPreviewMode(view: ReturnType<typeof renderTopbar>) {
    const button = view.getByTestId('topbar-try');
    fireEvent.click(button);
    fireEvent.click(view.getByTestId('preview-as-trigger'));
    return button;
  }

  it('appears only in preview mode, as a floating-bar button that opens the controls', () => {
    const view = renderTopbar();
    expect(view.queryByTestId('preview-as-trigger')).not.toBeInTheDocument();
    expect(view.queryByTestId('preview-as')).not.toBeInTheDocument();
    fireEvent.click(view.getByTestId('topbar-try'));
    // Nothing floats over the POS frame until the operator asks for it.
    expect(view.getByTestId('preview-as-trigger')).toBeInTheDocument();
    expect(view.queryByTestId('preview-as')).not.toBeInTheDocument();
    fireEvent.click(view.getByTestId('preview-as-trigger'));
    expect(view.getByTestId('preview-as')).toBeInTheDocument();
    // It lives in the floating bar under the canvas, next to Try, never inside the POS frame.
    expect(view.getByTestId('builder-toolbar').contains(view.getByTestId('preview-as-trigger'))).toBe(true);
  });

  it('lists the demo POS users ("Voir en tant que") and nothing else', () => {
    const view = renderTopbar();
    setPreviewMode(view);
    const user = view.getByTestId('preview-as-user');
    // The seeded users (demo/rbac.ts): the super admin first, signed in.
    expect(within(user).getAllByRole('option').map((o) => o.getAttribute('value'))).toEqual(['u1', 'u2', 'u3']);
    expect(user).toHaveValue('u1');
    // Order types and hours went with the visibility rules they were for.
    expect(view.queryByTestId('preview-as-order')).toBeNull();
    expect(view.queryByTestId('preview-as-time')).toBeNull();
  });

  it('is not undoable through the history controls', () => {
    const view = renderTopbar();
    fireEvent.click(view.getByTestId('topbar-try'));
    fireEvent.click(view.getByTestId('preview-as-trigger'));
    fireEvent.change(view.getByTestId('preview-as-user'), { target: { value: 'u2' } });
    const undo = view.getByRole('button', { name: /undo/i }) as HTMLButtonElement;
    expect(undo.disabled).toBe(true);
    expect(view.getByTestId('preview-as-user')).toHaveValue('u2');
  });
});