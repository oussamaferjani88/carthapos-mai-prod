import '@/i18n/config';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { toast } from 'sonner';

import { createEmptyDocument } from '../../contract/emptyDocument';
import { BuilderStateContext } from '../../store/builderContext';
import { createInitialState, type BuilderState } from '../../store/reducer';
import type { BuilderProblem } from '../../store/problems';
import { GuardrailToaster } from './GuardrailToaster';

const error = vi.spyOn(toast, 'error').mockImplementation(() => 'id');

function stateWith(problems: readonly BuilderProblem[]): BuilderState {
  const base = createInitialState({ document: createEmptyDocument() });
  return { ...base, lastProblems: problems };
}

function renderToaster(problems: readonly BuilderProblem[]) {
  render(
    <BuilderStateContext.Provider value={stateWith(problems)}>
      <GuardrailToaster />
    </BuilderStateContext.Provider>,
  );
}

beforeEach(() => error.mockClear());
afterEach(() => cleanup());

describe('GuardrailToaster', () => {
  it('translates a refusal from its code, never from the English diagnostic', () => {
    renderToaster([{ code: 'unresolved-overlap', message: 'RAW ENGLISH FROM THE REDUCER', instanceId: 'a' }]);

    // The problem's own `message` is deliberately something a screen reader would be
    // embarrassed to announce. It exists for the console; the operator sees copy.
    expect(error).toHaveBeenCalledTimes(1);
    const [copy] = error.mock.calls[0]!;
    expect(copy).not.toBe('RAW ENGLISH FROM THE REDUCER');
    expect(copy).toBe('Something is already in that spot.');
  });

  it('reports a refused delete, which previously failed silently', () => {
    renderToaster([{ code: 'delete-required', message: 'required', instanceId: 'header' }]);
    expect(error).toHaveBeenCalledWith('This widget is required and cannot be removed.', { id: 'pb-guardrail' });
  });

  it('reports a refused duplicate', () => {
    renderToaster([{ code: 'duplicate-singleton', message: 'singleton' }]);
    expect(error.mock.calls[0]![0]).toBe('This widget can only be on the page once.');
  });

  it('does not stack one toast per keypress while a widget is held against a wall', () => {
    // Arrow-keying into a wall dispatches a refusal per keypress. Identical
    // consecutive refusals must not bury the canvas under identical toasts.
    const { rerender } = render(
      <BuilderStateContext.Provider value={stateWith([{ code: 'unresolved-overlap', message: 'x', instanceId: 'a' }])}>
        <GuardrailToaster />
      </BuilderStateContext.Provider>,
    );
    expect(error).toHaveBeenCalledTimes(1);

    for (let i = 0; i < 5; i += 1) {
      rerender(
        <BuilderStateContext.Provider value={stateWith([{ code: 'unresolved-overlap', message: 'x', instanceId: 'a' }])}>
          <GuardrailToaster />
        </BuilderStateContext.Provider>,
      );
    }
    expect(error).toHaveBeenCalledTimes(1);
  });

  it('does re-announce when the refusal changes', () => {
    const { rerender } = render(
      <BuilderStateContext.Provider value={stateWith([{ code: 'unresolved-overlap', message: 'x', instanceId: 'a' }])}>
        <GuardrailToaster />
      </BuilderStateContext.Provider>,
    );
    rerender(
      <BuilderStateContext.Provider value={stateWith([{ code: 'out-of-bounds', message: 'y', instanceId: 'a' }])}>
        <GuardrailToaster />
      </BuilderStateContext.Provider>,
    );
    expect(error).toHaveBeenCalledTimes(2);
    expect(error.mock.calls[1]![0]).toBe('That widget does not fit there.');
  });

  it('re-arms after a success, so the same refusal can be reported again later', () => {
    const { rerender } = render(
      <BuilderStateContext.Provider value={stateWith([{ code: 'out-of-bounds', message: 'x', instanceId: 'a' }])}>
        <GuardrailToaster />
      </BuilderStateContext.Provider>,
    );
    // A successful commit clears `lastProblems`.
    rerender(
      <BuilderStateContext.Provider value={stateWith([])}>
        <GuardrailToaster />
      </BuilderStateContext.Provider>,
    );
    rerender(
      <BuilderStateContext.Provider value={stateWith([{ code: 'out-of-bounds', message: 'x', instanceId: 'a' }])}>
        <GuardrailToaster />
      </BuilderStateContext.Provider>,
    );
    expect(error).toHaveBeenCalledTimes(2);
  });

  it('shows one toast for a multi-finding commit, not one per finding', () => {
    renderToaster([
      { code: 'unresolved-overlap', message: 'a', instanceId: 'one' },
      { code: 'out-of-bounds', message: 'b', instanceId: 'two' },
    ]);
    expect(error).toHaveBeenCalledTimes(1);
  });

  it('stays silent for drop refusals, which the canvas already shows as a red ghost', () => {
    // Double-reporting one event — a ghost at the pointer AND a toast — would have
    // the operator looking in two places for a single refusal.
    renderToaster([{ code: 'drop-occupied', message: 'occupied' }]);
    expect(error).not.toHaveBeenCalled();
  });

  it('shows nothing when there are no problems', () => {
    renderToaster([]);
    expect(error).not.toHaveBeenCalled();
  });
});