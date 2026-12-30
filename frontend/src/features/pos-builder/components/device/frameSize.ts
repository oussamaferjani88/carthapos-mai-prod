import { createContext, useContext } from 'react';

import type { DevicePreset } from './devicePreset';
import { isAcross, type SidebarVariant } from '../../contract/shell';

/**
 * The LOGICAL size of the terminal frame the canvas is painted into, and the
 * preset it came from.
 *
 * Both canvases read this instead of measuring the DOM: the frame is what owns
 * the fixed 16:9 dimensions now, and the canvases must lay out at exactly those
 * logical pixels so the single zoom wrapper can scale them once. Measuring would
 * also mean measuring through the wrapper's `transform`, which is a feedback loop
 * to avoid.
 *
 * `null` means "no device frame is mounted" — the standalone canvas in tests and
 * the hydration mount. Callers then fall back to their own width/row height, which
 * is what keeps the parity and zoom suites rendering the same numbers as before.
 */
export interface FrameSize {
  readonly preset: DevicePreset;
  readonly width: number;
  readonly height: number;
  /** The shell's sidebar style; absent means the rail (today's shell). */
  readonly sidebar?: SidebarVariant;
}

export const FrameSizeContext = createContext<FrameSize | null>(null);
FrameSizeContext.displayName = 'FrameSizeContext';

/** The logical frame size, or `null` when the canvas is rendered on its own. */
export function useFrameSize(): FrameSize | null {
  return useContext(FrameSizeContext);
}

/* -------------------------------------------------------------------------- */
/* Chrome insets                                                               */
/* -------------------------------------------------------------------------- */

/**
 * Fixed chrome dimensions, in logical px.
 *
 * The frame is a terminal: the sidebar, header and footer are FIXED chrome
 * rendered by `BuilderDeviceFrame`, NOT grid cells (FIDELITY_SPEC §B, §E.1,
 * decision G.7). The editable grid occupies only the rectangle that remains, so
 * both canvases must subtract these insets from the frame before working out a
 * column width or a row height. Keeping the numbers here — beside the frame size
 * — is what stops the chrome and the grid from drifting apart.
 *
 * Sources: sidebar `64px` (`POSNavbar.jsx:88`), header `48px`
 * (`POSHeader.jsx:56`), footer `36px` (`POSPreview.tsx:110`).
 */
export const CHROME_SIDEBAR_WIDTH = 64;
/** The `labeled` sidebar: icon + label on every item. */
export const CHROME_SIDEBAR_LABELED_WIDTH = 184;
/** The `top` shell: a horizontal navigation bar under the header, no left sidebar. */
export const CHROME_TOPNAV_HEIGHT = 44;
/** The `bottom` shell: large keys along the bottom; it takes the footer's place. */
export const CHROME_BOTTOMNAV_HEIGHT = 60;
export const CHROME_HEADER_HEIGHT = 48;
export const CHROME_FOOTER_HEIGHT = 36;

/** The rectangle the editable grid is painted into. */
export interface GridAreaSize {
  readonly width: number;
  readonly height: number;
}

/**
 * The grid area inside a frame of the given logical size.
 *
 * Standard preset: `{ width: 1366 - 64 = 1302, height: 768 - 48 - 36 = 684 }`,
 * matching FIDELITY_SPEC §F.1. The height subtracts BOTH horizontal bands; the
 * width subtracts the left rail only (the rail is the only vertical chrome).
 */
/** Width the left sidebar takes for a shell variant (0 for the top navigation). */
export function sidebarWidthFor(sidebar: SidebarVariant = 'rail'): number {
  if (isAcross(sidebar)) return 0;
  return sidebar === 'labeled' ? CHROME_SIDEBAR_LABELED_WIDTH : CHROME_SIDEBAR_WIDTH;
}

/**
 * The editable grid rectangle inside a frame. The frame's OUTER size never
 * depends on the shell (so Fit is unchanged); the shell only moves the chrome
 * inside it: `labeled` takes more width, `top` gives the sidebar width back to
 * the grid and takes the navigation bar's height instead.
 */
export function gridAreaSize(
  frameWidth: number,
  frameHeight: number,
  sidebar: SidebarVariant = 'rail',
): GridAreaSize {
  return {
    width: frameWidth - sidebarWidthFor(sidebar),
    height:
      frameHeight -
      CHROME_HEADER_HEIGHT -
      (sidebar === 'bottom' ? CHROME_BOTTOMNAV_HEIGHT : CHROME_FOOTER_HEIGHT) -
      (sidebar === 'top' ? CHROME_TOPNAV_HEIGHT : 0),
  };
}
