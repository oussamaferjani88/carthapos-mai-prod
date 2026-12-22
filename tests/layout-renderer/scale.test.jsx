/** @vitest-environment jsdom */
/**
 * The scale plugged into the till (pos-template/src/lib/scaleLink.js), with a port that is only
 * JavaScript: what a weight looks like, finding how a scale talks, and the weighing dialog.
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

import WeightDialog from '../../pos-template/src/components/WeightDialog.jsx';
import { findScale, listPorts, readWeight, scaleLink } from '../../pos-template/src/lib/scaleLink.js';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** A scale: right speed, and either a question it answers or `repeats` (it talks by itself). */
function fakeScale({ baud = 9600, bits = 8, answers, repeats = false }) {
  const scale = { frame: '', opens: 0, pull: null, options: null };
  const say = (text) => scale.pull?.enqueue(Uint8Array.from(text, (letter) => letter.charCodeAt(0)));
  const right = () => scale.options.baudRate === baud && scale.options.dataBits === bits;
  let timer;
  scale.port = {
    open: async (options) => {
      scale.opens += 1;
      scale.options = options;
      scale.port.readable = new ReadableStream({ start(controller) { scale.pull = controller; } });
      scale.port.writable = new WritableStream({ write(bytes) { if (right() && String.fromCharCode(...bytes) === answers) say(scale.frame); } });
      if (repeats) timer = setInterval(() => say(right() ? scale.frame : '\xfe\x91\x8d'), 60);
    },
    close: async () => { clearInterval(timer); scale.pull = null; },
  };
  scale.unplug = () => { clearInterval(timer); scale.pull.error(new Error('gone')); };
  return scale;
}
const fakeApi = () => ({ scaleWant: vi.fn(async () => {}), scalePorts: vi.fn(async () => ({ ports: [{ port: 'COM4', label: 'USB Serial' }] })) });
const plug = (scale) => { Object.defineProperty(navigator, 'serial', { configurable: true, value: { requestPort: vi.fn(async () => { if (!scale) throw new Error('No port selected'); return scale.port; }) } }); };

let root;
afterEach(async () => {
  if (root) await act(async () => root.unmount());
  root = null;
  await scaleLink.use(null);
  document.body.innerHTML = '';
});

it('reads the weight the way the usual scales write it', () => {
  const of = (frame) => { const read = readWeight(frame); return read && [read.kg, read.moving]; };
  expect([of('ST,GS,+  0.350kg'), of('US,GS,+  0.412kg'), of('  1,250 kg'), of('\x02 0350 g'), of('00350'), of('-0.020 kg'), of('N   12.5 KG'), of('0.000')])
    .toEqual([[0.35, false], [0.412, true], [1.25, false], [0.35, false], [0.35, false], [-0.02, false], [12.5, false], [0, false]]);
  expect([of(''), of('OL'), of('12'), of('\xfe\x91'), of('Hello')]).toEqual([null, null, null, null, null]);
});

describe('plugging it in', () => {
  it('lists the plugs without taking one', async () => {
    plug(null);
    const api = fakeApi();
    expect(await listPorts(api)).toEqual([{ port: 'COM4', label: 'USB Serial' }]);
    expect(api.scaleWant).toHaveBeenCalledWith(null);
  });

  it('finds the one that repeats itself, and the one that waits to be asked', async () => {
    const talker = fakeScale({ repeats: true });
    talker.frame = 'ST,GS,+ 0.350kg\r\n';
    plug(talker);
    expect(await findScale(fakeApi(), { port: 'COM4', label: 'USB' })).toEqual({ port: 'COM4', label: 'USB', baud: 9600, bits: 8, parity: 'none', ask: '' });
    const quiet = fakeScale({ bits: 7, answers: 'W\r' });
    quiet.frame = '\x020.350\x03';
    plug(quiet);
    expect(await findScale(fakeApi(), { port: 'COM4', label: '' })).toMatchObject({ baud: 9600, bits: 7, parity: 'even', ask: 'W\r' });
  }, 15000);
});

it('the weighing dialog fills itself, waits for the scale to settle, and typing wins', async () => {
  const scale = fakeScale({ repeats: true });
  scale.frame = 'US,GS,+ 0.400kg\r\n';
  plug(scale);
  window.electronAPI = fakeApi();
  const onConfirm = vi.fn();
  const device = { port: 'COM4', label: '', baud: 9600, bits: 8, parity: 'none', ask: '' };
  const asked = { line: { productId: '1', name: 'Tomates', unit: 'kg', unitPriceCents: 285 } };
  const host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  await act(async () => { root.render(<WeightDialog asked={asked} stock={5} money={(cents) => (cents / 100).toFixed(2)} scale={device} onConfirm={onConfirm} onClose={() => {}} />); });
  const q = (id) => document.querySelector(`[data-testid="${id}"]`);
  await act(() => pause(300));
  expect([q('weight-input').value, q('weight-confirm').disabled]).toEqual(['0.400', true]);
  scale.frame = 'ST,GS,+ 0.412kg\r\n';
  await act(() => pause(300));
  expect([q('weight-input').value, q('weight-confirm').disabled, q('weight-confirm').textContent]).toEqual(['0.412', false, 'Ajouter, 1.17']);
  await act(async () => { q('weight-confirm').click(); });
  expect(onConfirm).toHaveBeenCalledWith(0.412);
  await act(async () => { [...document.querySelectorAll('button')].find((one) => one.textContent === '2').click(); });
  expect([q('weight-input').value, q('weight-scale').textContent]).toEqual(['2', 'Poids tapé à la main']);
  await act(async () => { document.querySelector('[aria-label="Effacer"]').click(); });
  await act(async () => { scale.unplug(); await pause(50); });
  expect(q('weight-scale').textContent).toContain('ne répond pas');
  expect(q('weight-input').value).toBe('');
  expect(scale.opens).toBe(1);
});
