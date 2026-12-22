/**
 * The scale plugged into the till (module `weight-scale`), read with Web Serial. Scales talk in
 * two ways: some repeat the weight without being asked, others answer a character. `findScale`
 * tries the usual speeds and questions until something that reads as a weight comes back, so
 * the owner never has to know. The setting is kept by electron/scale/scaleLabels.cjs.
 */
import { useEffect, useState } from 'react';

const LINES = [[9600, 8, 'none'], [9600, 7, 'even'], [4800, 8, 'none'], [4800, 7, 'even'], [2400, 8, 'none'], [2400, 7, 'even'], [19200, 8, 'none'], [1200, 7, 'even']];
const QUESTIONS = ['\x05', 'W\r', 'S\r\n', 'P\r\n', '$', 'Q\r\n'];
const POLL_MS = 250;
/** A weight older than this says nothing about what is on the scale now. */
const FRESH_MS = 1500;
const SILENCE_MS = 120;
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** « ST,GS,+ 0.350kg » -> { kg: 0.35, moving: false }; null when there is no weight in it. */
export function readWeight(frame) {
  // eslint-disable-next-line no-control-regex -- scales wrap their figures in control characters
  const text = String(frame).replace(/[\x00-\x1f\x7f]/g, ' ').trim();
  if (text === '' || /[^\x20-\x7e]/.test(text) || /\b(OL|ERR)/i.test(text)) return null;
  const figures = [...text.matchAll(/(-?)\s*(\d{1,6}(?:[.,]\d{1,4})?)\s*(kg|g)?(?![a-z\d])/gi)]
    .map(([, minus, figure, unit]) => ({ value: Number(figure.replace(',', '.')) * (minus ? -1 : 1), unit: unit?.toLowerCase(), decimal: /[.,]/.test(figure), length: figure.length }));
  const found = figures.find((one) => one.unit) ?? figures.find((one) => one.decimal) ?? figures.find((one) => one.length >= 4);
  if (!found) return null;
  const grams = found.unit === 'g' || (!found.unit && !found.decimal);
  return { kg: Math.round(found.value * (grams ? 1 : 1000)) / 1000, moving: /\b(US|SD)\b|\?/.test(text) };
}

/** Cuts what arrives into frames; `onFrame(text)`. A scale that ends with nothing is cut by its silence. */
function framesTo(onFrame) {
  let text = '';
  let timer;
  const flush = () => { clearTimeout(timer); const frame = text; text = ''; if (frame.trim()) onFrame(frame); };
  return (bytes) => {
    for (const byte of bytes) {
      if (byte === 13 || byte === 10 || byte === 2 || byte === 3 || text.length > 200) flush();
      else text += String.fromCharCode(byte);
    }
    clearTimeout(timer);
    timer = setTimeout(flush, SILENCE_MS);
  };
}

/** Opens a port and gives its frames; returns { write, close }. */
async function openLine(port, { baud, bits, parity }, onFrame, onLost) {
  await port.open({ baudRate: baud, dataBits: bits, parity });
  const reader = port.readable.getReader();
  const take = framesTo(onFrame);
  let closing = false;
  const reading = (async () => {
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        take(value);
      }
    } catch {
      // Unplugged, or a wrong speed: nothing to read any more.
    }
    if (!closing) onLost?.();
  })();
  return {
    write: async (text) => {
      const writer = port.writable.getWriter();
      try { await writer.write(Uint8Array.from(text, (letter) => letter.charCodeAt(0))); } finally { writer.releaseLock(); }
    },
    close: async () => {
      closing = true;
      await reader.cancel().catch(() => {});
      await reading;
      reader.releaseLock();
      await port.close().catch(() => {});
    },
  };
}

/** The plug named `name`; it must follow a touch or a key (the browser's rule). */
async function takePort(api, name) {
  await api.scaleWant(name);
  return navigator.serial.requestPort();
}

/** The plugs of this PC: [{ port, label }]. */
export async function listPorts(api) {
  await api.scaleWant(null);
  // Nothing is chosen on purpose: the main process only notes what there is.
  await navigator.serial.requestPort().catch(() => {});
  return (await api.scalePorts()).ports;
}

/** How the scale on this plug talks, as `scale:device-save` wants it; null when it says nothing. */
export async function findScale(api, { port: name, label }, onTry = () => {}) {
  const port = await takePort(api, name);
  for (const [index, [baud, bits, parity]] of LINES.entries()) {
    onTry(index + 1, LINES.length);
    let heard = null;
    const line = await openLine(port, { baud, bits, parity }, (frame) => { heard ??= readWeight(frame); });
    try {
      for (const ask of ['', ...QUESTIONS]) {
        if (ask) await line.write(ask);
        await pause(ask ? 250 : 700);
        if (heard) return { port: name, label, baud, bits, parity, ask };
      }
    } finally {
      await line.close();
    }
  }
  return null;
}

/** One connection for the whole till, opened when a screen first needs a weight. */
export function createScaleLink() {
  const listeners = new Set();
  let state = { status: 'off', kg: null, stable: false };
  let device = null;
  let port = null;
  let line = null;
  let opening = null;
  let poll;
  let last = null; // { kg, at }
  const tell = (next) => {
    if (next.status === state.status && next.kg === state.kg && next.stable === state.stable) return;
    state = next;
    for (const listener of listeners) listener(state);
  };
  const lost = () => { line = null; last = null; tell({ status: 'missing', kg: null, stable: false }); };
  const heard = (frame) => {
    const weight = readWeight(frame);
    if (!weight) return;
    // Steady when it says so and repeats itself.
    const stable = !weight.moving && last?.kg === weight.kg;
    last = { kg: weight.kg, at: Date.now() };
    tell({ status: 'on', kg: weight.kg, stable });
  };
  const open = async (api) => {
    try {
      port ??= await takePort(api, device.port);
      line = await openLine(port, device, heard, lost);
      tell({ status: 'on', kg: null, stable: false });
    } catch {
      port = null;
      lost();
    }
  };
  const tick = () => {
    if (last && Date.now() - last.at > FRESH_MS) { last = null; if (line) tell({ status: 'on', kg: null, stable: false }); }
    if (line && device?.ask) line.write(device.ask).catch(lost);
  };
  const close = async () => { const open_ = line; line = null; port = null; last = null; await open_?.close(); tell({ status: 'off', kg: null, stable: false }); };
  return {
    /** `device` null: no scale. Closes the former one. */
    use: async (next) => {
      if (JSON.stringify(next) === JSON.stringify(device)) return;
      await close();
      device = next;
    },
    close,
    /** Follows the weight; returns how to stop. */
    follow: (api, listener) => {
      listeners.add(listener);
      listener(state);
      if (device && !line && !opening) opening = open(api).finally(() => { opening = null; });
      poll ??= setInterval(tick, POLL_MS);
      return () => { listeners.delete(listener); if (listeners.size === 0) { clearInterval(poll); poll = undefined; } };
    },
  };
}

export const scaleLink = createScaleLink();

/** What is on the scale while `on`: { status: 'off'|'on'|'missing', kg, stable }. */
export function useScaleWeight(on, device, api = window.electronAPI) {
  const [state, setState] = useState({ status: 'off', kg: null, stable: false });
  useEffect(() => {
    if (!on || !device) return undefined;
    let stop = () => {};
    let gone = false;
    scaleLink.use(device).then(() => { if (!gone) stop = scaleLink.follow(api, setState); });
    return () => { gone = true; stop(); };
  }, [on, device, api]);
  return on && device ? state : { status: 'off', kg: null, stable: false };
}
