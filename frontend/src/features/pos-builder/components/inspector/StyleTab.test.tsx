import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import '@/i18n/config';

import { createEmptyDocument } from '../../contract/emptyDocument';
import type { WidgetStyleOverride } from '../../contract/layoutDocument';
import { BuilderProvider } from '../../store/BuilderProvider';
import { StyleTab } from './StyleTab';

/**
 * Colours and shape of a card. What must hold: numbers are stored as numbers (the schema
 * refuses the option's text), and a hostile colour code never reaches the document.
 */
function renderPart(part: 'main' | 'more', style?: WidgetStyleOverride, mixed: ReadonlySet<string> = new Set()) {
  const onCommit = vi.fn();
  render(
    <BuilderProvider document={createEmptyDocument()}>
      <StyleTab part={part} style={style} mixed={mixed} onCommit={onCommit} />
    </BuilderProvider>,
  );
  return onCommit;
}
const choose = (testId: string, value: string) => fireEvent.change(screen.getByTestId(testId), { target: { value } });
const checked = (testId: string) => screen.getByTestId(testId).getAttribute('aria-checked') === 'true';

afterEach(cleanup);

describe('the everyday choices', () => {
  it('follow the theme until one is made', () => {
    renderPart('main');
    expect(checked('style-backgroundColor-inherit')).toBe(true);
    expect(checked('style-textColor-inherit')).toBe(true);
    expect(checked('style-shape-theme')).toBe(true);
    expect(screen.getByTestId('style-shadow')).toHaveValue('__inherit__');
  });

  it('keep the theme colour by name, so a new theme still reaches the card', () => {
    const onCommit = renderPart('main', { shadow: 'large' });
    fireEvent.click(screen.getByTestId('style-backgroundColor-primary'));
    expect(onCommit).toHaveBeenCalledWith({ shadow: 'large', backgroundColor: 'primary' }, expect.any(String));
  });

  it('go back to the theme', () => {
    const onCommit = renderPart('main', { textColor: 'muted', shadow: 'large' });
    fireEvent.click(screen.getByTestId('style-textColor-inherit'));
    expect(onCommit.mock.calls[0]![0].textColor).toBeUndefined();
    choose('style-shadow', '__inherit__');
    expect(onCommit.mock.calls[1]![0]).toEqual({ textColor: 'muted', shadow: undefined });
  });

  it('keep one change when a colour is dragged', () => {
    vi.useFakeTimers();
    const onCommit = renderPart('main');
    for (const value of ['#111111', '#222222', '#0f766e']) choose('style-backgroundColor-custom', value);
    vi.advanceTimersByTime(400);
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith({ backgroundColor: '#0F766E' }, expect.any(String));
    vi.useRealTimers();
  });

  it('read an exact radius as a shape, and never round it away', () => {
    const onCommit = renderPart('main', { radius: 8 });
    expect(checked('style-shape-rounded')).toBe(true);
    fireEvent.click(screen.getByTestId('style-shape-rounded'));
    expect(onCommit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('style-shape-square'));
    expect(onCommit).toHaveBeenCalledWith({ radius: 0 }, expect.any(String));
  });

  it('show no choice where the selected cards differ', () => {
    renderPart('main', undefined, new Set(['radius', 'backgroundColor', 'shadow']));
    for (const id of ['theme', 'square', 'rounded', 'veryRounded']) expect(checked(`style-shape-${id}`)).toBe(false);
    expect(checked('style-backgroundColor-inherit')).toBe(false);
    expect(screen.getByTestId('style-shadow')).toHaveValue('__mixed__');
  });
});

describe('the finer choices', () => {
  it('store numbers as numbers', () => {
    const onCommit = renderPart('more', { fontWeight: 400 });
    choose('style-fontWeight', '700');
    expect(onCommit).toHaveBeenLastCalledWith({ fontWeight: 700 }, expect.any(String));
    choose('style-padding', '8');
    expect(onCommit).toHaveBeenLastCalledWith({ fontWeight: 400, padding: 8 }, expect.any(String));
  });

  it('refuse a hostile colour code, say why, and accept a real one', () => {
    const onCommit = renderPart('more');
    const hex = screen.getByTestId('style-textColor-hex');
    fireEvent.blur(hex, { target: { value: 'url(javascript:alert(1))' } });
    expect(onCommit).not.toHaveBeenCalled();
    expect(screen.getByTestId('style-textColor-hex-rejected')).toBeInTheDocument();
    fireEvent.change(hex, { target: { value: '#ff00aa88' } });
    fireEvent.blur(hex);
    expect(onCommit).toHaveBeenCalledWith({ textColor: '#ff00aa88' }, expect.any(String));
  });
});
