import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, test, type Page } from '@playwright/test';

import { applyDesign, openBuilderOnRealRoute, openPageTab, openRail } from './realRoute';

/**
 * Dark mode for all ten designs on the REAL /pos-generator route (backend mocked).
 *
 * For each design: apply it, switch Model & theme to Dark, and render the Dashboard,
 * Sales and Stock pages in the editor, then Sales in Preview with a sale in progress,
 * at 1920x1080 and 1366x768. Screenshots go to e2e-artifacts/dark/.
 *
 * Contrast is MEASURED in the browser (`auditContrast`): every visible text inside the
 * POS frame against its effective background (ancestor backgrounds composited, colours
 * normalised through a canvas so color-mix()/oklab values are read as the browser paints
 * them), and every chart stroke against its card. WCAG 2.1 thresholds: 4.5:1 for text,
 * 3:1 for large text (>= 24px, or >= 18.66px bold), for disabled controls and for
 * graphics (chart lines, 1.4.11). Text on a gradient/image background is reported
 * separately and not judged (its background is not one colour).
 */

const DESIGNS = ['classique', 'tuiles', 'service', 'epure', 'analytique', 'comptoir', 'bistrot', 'express', 'galerie', 'nuit'] as const;
const PAGES = ['dashboard', 'sales', 'stock'] as const;
const SIZES = [
  [1920, 1080],
  [1366, 768],
] as const;

// Resolved from THIS file (frontend/e2e-builder/), never from the current directory:
// screenshots always land in frontend/e2e-artifacts/dark/, outside the source tree.
const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'e2e-artifacts', 'dark');

/**
 * Accepted, with the reason. Dark keeps the CLIENT's own primary colour, and a label ON it
 * (the pay button, the total, a quantity, the avatar) is held to 3:1, not 4.5:1: the rule
 * of `--pb-on-primary` (`widgets/tokens.ts`, pinned in `widgets/darkContrast.test.ts`).
 * Classique's #3B82F6 gives 3.68:1, and the Theme panel reports that pair to the operator.
 */
const ON_PRIMARY_MIN = 3;

/**
 * DISABLED controls exempt from the contrast thresholds — WCAG 2.1 SC 1.4.3 and 1.4.11
 * do not apply to inactive user-interface components. Only a finding INSIDE a disabled
 * control (`button:disabled`, `[aria-disabled="true"]`, `[data-disabled]`) whose
 * selector starts with one of these test ids is exempt; the same element enabled is
 * checked like everything else.
 *
 *   product-card-*  a product tile that cannot be sold (out of stock) in the tiles /
 *                   buttons / list variants (Tuiles, Service, Epure, Analytique); its
 *                   state is ALSO carried by readable text where the variant shows it
 *   order-pay*      Service's payment buttons with an empty order
 *   cart-pay*       Classique's payment buttons with an empty ticket
 *   comptoir-pay-*  the same buttons on the Comptoir ticket and its other dresses
 *
 * (Tuiles' disabled charge button, `ticket-charge`, passes 3:1 and needs no exemption.)
 */
const EXEMPT_DISABLED = ['product-card-', 'order-pay', 'order-send', 'cart-pay', 'comptoir-pay-'];
const isExempt = (f: Finding) =>
  (f.onPrimary === true && f.ratio >= ON_PRIMARY_MIN) || (f.disabled === true && EXEMPT_DISABLED.some((k) => f.where.startsWith(k)));

interface Finding {
  readonly kind: 'text' | 'graphic';
  readonly text: string;
  readonly fg: string;
  readonly bg: string;
  readonly ratio: number;
  readonly need: number;
  readonly where: string;
  /** Inside a disabled control (`:disabled`, `aria-disabled="true"`, `data-disabled`). */
  readonly disabled?: boolean;
  /** Painted straight on the design's primary colour. */
  readonly onPrimary?: boolean;
}

interface Audit {
  readonly checked: number;
  readonly failures: Finding[];
  readonly onGradient: number;
}

async function auditContrast(page: Page): Promise<Audit> {
  return page.evaluate(() => {
    const frame = document.querySelector('[data-testid="builder-canvas-viewport"] [data-testid="device-frame"]');
    if (!frame) throw new Error('no device frame');
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    const colourCache = new Map<string, [number, number, number, number]>();
    const rgba = (css: string): [number, number, number, number] => {
      const hit = colourCache.get(css);
      if (hit) return hit;
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = '#000';
      ctx.fillStyle = css;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
      const value: [number, number, number, number] = [r!, g!, b!, a! / 255];
      colourCache.set(css, value);
      return value;
    };
    const over = (top: [number, number, number, number], under: [number, number, number]): [number, number, number] => [
      top[0] * top[3] + under[0] * (1 - top[3]),
      top[1] * top[3] + under[1] * (1 - top[3]),
      top[2] * top[3] + under[2] * (1 - top[3]),
    ];
    const lum = ([r, g, b]: [number, number, number]) => {
      const f = (v: number) => {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const ratio = (a: [number, number, number], b: [number, number, number]) => {
      const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number];
      return (hi + 0.05) / (lo + 0.05);
    };
    // Effective background, memoised: an element's own background-color composited over
    // its parent's effective background (the page is white under everything).
    const styleCache = new Map<Element, CSSStyleDeclaration>();
    const styleOf = (el: Element) => {
      let s = styleCache.get(el);
      if (!s) { s = getComputedStyle(el); styleCache.set(el, s); }
      return s;
    };
    const bgCache = new Map<Element, { color: [number, number, number]; gradient: boolean }>();
    const backgroundOf = (el: Element | null): { color: [number, number, number]; gradient: boolean } => {
      if (!el) return { color: [255, 255, 255], gradient: false };
      const hit = bgCache.get(el);
      if (hit) return hit;
      const parent = backgroundOf(el.parentElement);
      const style = styleOf(el);
      const bg = rgba(style.backgroundColor);
      const image = style.backgroundImage && style.backgroundImage !== 'none';
      const value = bg[3] >= 0.99
        ? { color: over(bg, parent.color), gradient: Boolean(image) }
        : { color: bg[3] > 0 ? over(bg, parent.color) : parent.color, gradient: parent.gradient || Boolean(image) };
      bgCache.set(el, value);
      return value;
    };
    const opacityCache = new Map<Element, number>();
    const opacityOf = (el: Element | null): number => {
      if (!el) return 1;
      const hit = opacityCache.get(el);
      if (hit !== undefined) return hit;
      const value = Number(styleOf(el).opacity) * opacityOf(el.parentElement);
      opacityCache.set(el, value);
      return value;
    };
    const visible = (el: Element) => {
      const r = el.getBoundingClientRect();
      const s = styleOf(el);
      return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && opacityOf(el) > 0.05;
    };
    const where = (el: Element) => {
      const parts: string[] = [];
      for (let node: Element | null = el; node && parts.length < 3; node = node.parentElement) {
        const id = node.getAttribute('data-testid');
        if (id) parts.push(id);
      }
      return parts.join(' < ') || el.tagName.toLowerCase();
    };
    const hex = (c: [number, number, number]) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
    // `--pb-primary` as the page really has it, resolved where the token variables live.
    const primary = (el: Element) => hex(over(rgba(styleOf(el).getPropertyValue('--pb-primary').trim() || 'transparent'), [0, 0, 0]));
    const failures: Finding[] = [];
    let checked = 0;
    let onGradient = 0;
    for (const el of Array.from(frame.querySelectorAll('*'))) {
      const own = Array.from(el.childNodes).filter((n) => n.nodeType === 3 && n.textContent!.trim()).map((n) => n.textContent!.trim()).join(' ');
      if (!own || !visible(el) || el.closest('[aria-hidden="true"]') || el.closest('.sr-only')) continue;
      const style = styleOf(el);
      const { color: bg, gradient } = backgroundOf(el);
      if (gradient) { onGradient += 1; continue; }
      const fgRaw = rgba(style.color);
      const fg = over([fgRaw[0], fgRaw[1], fgRaw[2], fgRaw[3] * opacityOf(el)], bg);
      const size = parseFloat(style.fontSize);
      const bold = Number(style.fontWeight) >= 700;
      const disabled = !!el.closest('button:disabled, [aria-disabled="true"], [data-disabled]');
      const need = disabled || size >= 24 || (size >= 18.66 && bold) ? 3 : 4.5;
      const r = ratio(fg, bg);
      checked += 1;
      if (r < need) failures.push({ kind: 'text', text: own.slice(0, 40), fg: hex(fg), bg: hex(bg), ratio: Math.round(r * 100) / 100, need, where: where(el), disabled, onPrimary: hex(bg) === primary(el) });
    }
    for (const el of Array.from(frame.querySelectorAll('svg path, svg polyline, svg line, svg circle'))) {
      // Icons beside a text label are decoration (WCAG 1.4.11 exempts them); the rail's
      // icons are the only identifier of a page, so they are checked.
      if (el.closest('svg.lucide') && !el.closest('[data-testid="pos-sidebar"]')) continue;
      const style = styleOf(el);
      if (!style.stroke || style.stroke === 'none' || !visible(el)) continue;
      const strokeWidth = parseFloat(style.strokeWidth);
      if (!(strokeWidth >= 1.5)) continue; // grid hairlines and outlines are decoration
      const { color: bg, gradient } = backgroundOf(el);
      if (gradient) continue;
      const s = rgba(style.stroke);
      const fg = over([s[0], s[1], s[2], s[3] * Number(style.strokeOpacity || 1) * opacityOf(el)], bg);
      const r = ratio(fg, bg);
      checked += 1;
      if (r < 3) failures.push({ kind: 'graphic', text: `stroke ${strokeWidth}px`, fg: hex(fg), bg: hex(bg), ratio: Math.round(r * 100) / 100, need: 3, where: where(el) });
    }
    return { checked, failures, onGradient };
  });
}

async function setDark(page: Page) {
  await openRail(page, 'templates');
  const theme = page.getByTestId('model-theme-theme-toggle');
  if ((await theme.getAttribute('aria-expanded')) !== 'true') await theme.click();
  const dark = page.getByTestId('appearance-dark');
  // Nuit is dark already: its switch is set and cannot be changed.
  if (await dark.isEnabled()) await dark.click();
  await expect(dark).toHaveAttribute('aria-checked', 'true');
}

async function startSale(page: Page) {
  for (const id of ['product-add-p1', 'product-card-p1', 'product-card-p2']) {
    const target = page.locator(`[data-testid="builder-canvas-viewport"] [data-testid="${id}"]`).first();
    if (await target.count()) {
      await target.click();
      await target.click().catch(() => undefined);
      return;
    }
  }
  throw new Error('no product to add');
}

const results: Record<string, Audit> = {};

for (const [width, height] of SIZES) {
  test(`dark mode, ten designs, ${width}x${height}`, async ({ page }) => {
    test.setTimeout(600_000);
    fs.mkdirSync(OUT, { recursive: true });
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.setViewportSize({ width, height });
    await openBuilderOnRealRoute(page);
    for (const design of DESIGNS) {
      await applyDesign(page, design);
      await setDark(page);
      for (const pageId of PAGES) {
        console.log(`[dark] ${design} ${pageId} open`);
        await openPageTab(page, pageId);
        await page.waitForTimeout(250);
        await page.getByTestId('topbar-fit').click({ timeout: 10_000 });
        await page.waitForTimeout(250);
        await page.screenshot({ path: path.join(OUT, `${design}-${pageId}-${width}x${height}.png`) });
        console.log(`[dark] ${design} ${pageId} audit`);
        results[`${design}/${pageId}/${width}`] = await auditContrast(page);
        console.log(`[dark] ${design} ${pageId} done ${results[`${design}/${pageId}/${width}`]!.checked}`);
      }
      // Preview: the empty ticket (disabled charge / pay buttons), then a sale in progress.
      await page.getByTestId('topbar-try').click();
      await page.getByTestId('pos-sidebar-nav-sales').click();
      await page.waitForTimeout(250);
      results[`${design}/preview-empty/${width}`] = await auditContrast(page);
      await startSale(page);
      await page.waitForTimeout(250);
      await page.screenshot({ path: path.join(OUT, `${design}-preview-sale-${width}x${height}.png`) });
      results[`${design}/preview-sale/${width}`] = await auditContrast(page);
      await page.getByTestId('topbar-try').click();
    }
    fs.writeFileSync(path.join(OUT, `contrast-${width}x${height}.json`), JSON.stringify(
      Object.fromEntries(Object.entries(results).filter(([key]) => key.endsWith(`/${width}`))), null, 1));
    expect(errors).toEqual([]);
    const failing = Object.entries(results)
      .filter(([key]) => key.endsWith(`/${width}`))
      .flatMap(([key, audit]) => audit.failures.filter((f) => !isExempt(f)).map((f) => `${key}: ${f.kind} "${f.text}" ${f.fg} on ${f.bg} = ${f.ratio} < ${f.need} (${f.where})`));
    for (const [key, audit] of Object.entries(results)) if (key.endsWith(`/${width}`)) expect(audit.checked, key).toBeGreaterThan(10);
    expect(failing).toEqual([]);
  });
}
