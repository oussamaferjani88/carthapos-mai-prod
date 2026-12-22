import type { DemoIntradayPoint } from '../../demo/demoData';
import type { KpiMetric } from '../dashboardLive';

/**
 * Pure maths for the Analytique charts (sparklines and the area chart): the
 * intraday series behind each KPI, and smooth SVG paths in a 0..100 viewBox. No
 * React, no DOM, so it is tested directly.
 */

/**
 * The cumulative intraday series a KPI's sparkline draws, hour by hour: the
 * running total of revenue, orders, clients or profit, or the running average
 * ticket. Its last point IS the KPI's figure. Metrics with no
 * time dimension (stock, covers, tables) have no sparkline: `null`.
 */
export function metricSparkline(metric: KpiMetric | '', points: readonly DemoIntradayPoint[]): readonly number[] | null {
  let revenue = 0;
  let orders = 0;
  let clients = 0;
  let profit = 0;
  const running = points.map((point) => {
    revenue += point.revenueCents;
    orders += point.orders;
    clients += point.clients;
    profit += point.profitCents;
    return { revenue, orders, clients, profit };
  });
  switch (metric) {
    case 'revenue':
      return running.map((entry) => entry.revenue);
    case 'orders':
      return running.map((entry) => entry.orders);
    case 'clients':
      return running.map((entry) => entry.clients);
    case 'averageTicket':
      return running.map((entry) => (entry.orders > 0 ? Math.round(entry.revenue / entry.orders) : 0));
    case 'profit':
      return running.map((entry) => entry.profit);
    default:
      return null;
  }
}

export interface ChartPoint {
  readonly x: number;
  readonly y: number;
}

/**
 * Places `values` across a 0..100 box: x evenly from 0 to 100, y from the bottom
 * (the minimum, or 0 when `fromZero`) to the top, with `inset` units of air
 * above and below so a stroke is never clipped.
 */
export function chartPoints(values: readonly number[], { fromZero = false, inset = 4 } = {}): readonly ChartPoint[] {
  if (values.length === 0) return [];
  const max = Math.max(...values);
  const min = fromZero ? Math.min(0, ...values) : Math.min(...values);
  const span = max - min || 1;
  const step = values.length > 1 ? 100 / (values.length - 1) : 0;
  return values.map((value, index) => ({
    x: values.length > 1 ? index * step : 50,
    y: 100 - inset - ((value - min) / span) * (100 - 2 * inset),
  }));
}

const round = (value: number) => Math.round(value * 100) / 100;

/**
 * A smooth line through `points` (Catmull-Rom turned into cubic Béziers). The
 * control points are clamped to 0..100, so the curve never leaves its box.
 */
export function smoothLine(points: readonly ChartPoint[]): string {
  if (points.length === 0) return '';
  const clamp = (value: number) => Math.max(0, Math.min(100, value));
  let path = `M${round(points[0]!.x)},${round(points[0]!.y)}`;
  for (let index = 0; index < points.length - 1; index += 1) {
    const p0 = points[index - 1] ?? points[index]!;
    const p1 = points[index]!;
    const p2 = points[index + 1]!;
    const p3 = points[index + 2] ?? p2;
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: clamp(p1.y + (p2.y - p0.y) / 6) };
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: clamp(p2.y - (p3.y - p1.y) / 6) };
    path += ` C${round(c1.x)},${round(c1.y)} ${round(c2.x)},${round(c2.y)} ${round(p2.x)},${round(p2.y)}`;
  }
  return path;
}

/** The same line closed down to the bottom edge, for a filled area. */
export function smoothArea(points: readonly ChartPoint[]): string {
  if (points.length === 0) return '';
  const first = points[0]!;
  const last = points[points.length - 1]!;
  return `${smoothLine(points)} L${round(last.x)},100 L${round(first.x)},100 Z`;
}

/** The index of the point nearest to `ratio` (0..1 across the chart). */
export function nearestIndex(ratio: number, count: number): number {
  if (count <= 1) return 0;
  const clamped = Math.max(0, Math.min(1, ratio));
  return Math.round(clamped * (count - 1));
}
