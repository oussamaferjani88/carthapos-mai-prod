import { MAX_ZOOM, MIN_ZOOM } from '../store/actions';

export function computeFitZoom(
  viewportW: number,
  viewportH: number,
  frameW: number,
  frameH: number,
  padding = 64,
  /** Vertical padding when it differs from the horizontal one (room for the pill). */
  paddingY = padding,
): number {
  if (frameW <= 0 || frameH <= 0 || viewportW <= 0 || viewportH <= 0) return 100;
  const scale = Math.min((viewportW - padding) / frameW, (viewportH - paddingY) / frameH);
  const zoom = Math.floor(scale * 100);
  if (zoom < MIN_ZOOM) return MIN_ZOOM;
  if (zoom > MAX_ZOOM) return MAX_ZOOM;
  return zoom;
}
