import type { DevicePreset } from './devicePreset';

/**
 * Logical sizes for each terminal preset (16:9).
 *
 * It lives here, not in `BuilderDeviceFrame.tsx`, because that file is a React
 * component module: adding a runtime export next to a component makes
 * react-refresh invalidate the module and re-mount the whole frame on every edit,
 * and eslint's `react-refresh/only-export-components` rightly fails the build on it.
 */
export const PRESET_SIZES: Record<DevicePreset, { width: number; height: number }> = {
  compact: { width: 1024, height: 576 },
  standard: { width: 1366, height: 768 },
  wide: { width: 1920, height: 1080 },
};

/** Derived export for backward compatibility (width only). */
export const PRESET_WIDTHS: Record<DevicePreset, number> = {
  compact: PRESET_SIZES.compact.width,
  standard: PRESET_SIZES.standard.width,
  wide: PRESET_SIZES.wide.width,
};