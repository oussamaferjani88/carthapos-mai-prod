/**
 * What the walkthrough tests share on the renderer side: jsdom made good enough for the
 * POS (sizes, observers), a quiet console that keeps the errors, and small helpers to
 * read and click the screen. Import it before the POS's App.
 */
import { act } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
// jsdom has no layout: the sizes the designed pages measure.
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get() { return 1254; } });
Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get() { return 760; } });
Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1366 });
Object.defineProperty(window, 'innerHeight', { configurable: true, value: 900 });
window.matchMedia = window.matchMedia || ((query) => ({ matches: false, media: query, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return false; } }));
window.scrollTo = () => {};
Element.prototype.scrollIntoView = function scrollIntoView() {};
Element.prototype.hasPointerCapture = function hasPointerCapture() { return false; };
Element.prototype.releasePointerCapture = function releasePointerCapture() {};
HTMLCanvasElement.prototype.getContext = () => null;
globalThis.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } };

// The POS logs every IPC call: keep the run readable, keep the errors.
export const errors = [];
console.log = () => {};
console.info = () => {};
console.debug = () => {};
console.warn = () => {};
console.error = (...args) => {
  if (typeof args[0] === 'string' && /^Warning: /.test(args[0])) return;
  errors.push(args.map((a) => (a instanceof Error ? a.message : typeof a === 'string' ? a : (() => { try { return JSON.stringify(a); } catch { return String(a); } })())).join(' ').slice(0, 400));
};

export const PASSWORD = 'Walkthru#2026x';

export async function settle(rounds = 12, ms = 25) {
  for (let i = 0; i < rounds; i += 1) {
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); });
  }
}

export const text = () => document.body.textContent.replace(/\s+/g, ' ').trim();
export const q = (id) => document.querySelector(`[data-testid="${id}"]`);
export const buttons = () => [...document.querySelectorAll('button')].map((b) => (b.textContent || b.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim()).filter(Boolean);

/** Click the first button whose label matches; false when there is none. */
export async function clickText(pattern) {
  const target = [...document.querySelectorAll('button')].find((b) => pattern.test((b.textContent || b.getAttribute('aria-label') || '').trim()));
  if (!target) return false;
  await act(async () => { target.click(); });
  await settle(15);
  return true;
}

/** Click an element by test id; false when it is absent or disabled. */
export async function clickId(id, rounds = 10) {
  const target = q(id);
  if (!target || target.disabled) return false;
  await act(async () => { target.click(); });
  await settle(rounds);
  return true;
}
