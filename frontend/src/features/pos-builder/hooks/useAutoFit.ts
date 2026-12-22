import { useEffect, useRef } from 'react';
import { useBuilderDispatch } from '../store/builderContext';
import { useZoom } from '../store/selectors';
import { computeFitZoom } from './fitCalc';
import type { DevicePreset } from '../components/topbar/BuilderTopbar';
import { PRESET_SIZES } from '../components/device/presets';

/**
 * Fit is computed from the LOGICAL size of the active preset and the viewport's
 * `clientWidth`/`clientHeight` — never from the frame's `getBoundingClientRect`,
 * which is the SCALED size once the zoom wrapper is in play. Reading the rect would
 * make Fit depend on the current zoom and chase its own tail.
 */
const FIT_PADDING = 48;

/**
 * Vertical room: 24px above and below the frame (the page tabs have their own bar under
 * the canvas). Must match the frame wrapper's padding in `BuilderDeviceFrame`.
 */
export const FIT_PADDING_Y = 24 + 24;

function fitZoomFromDom(device: DevicePreset): number | null {
  const el = document.querySelector('[data-testid="builder-canvas-viewport"]') as HTMLElement | null;
  if (!el) return null;
  const size = PRESET_SIZES[device];
  if (!size) return null;
  const vw = el.clientWidth;
  const vh = el.clientHeight;
  if (vw <= 0 || vh <= 0) return null;
  return computeFitZoom(vw, vh, size.width, size.height, FIT_PADDING, FIT_PADDING_Y);
}

/**
 * Auto-fit the canvas zoom.
 *
 * Runs on mount, whenever the DEVICE PRESET changes, and whenever the viewport
 * resizes — unless the user changed the zoom by hand since the last preset change.
 * The `pb:fit` event (the toolbar's Fit button) clears the manual override and
 * fits again.
 */
export function useAutoFit(device: DevicePreset): void {
  const dispatch = useBuilderDispatch();
  const zoom = useZoom();
  const manualRef = useRef(false);
  const autoRef = useRef(false);

  // Any zoom change that we did not cause ourselves is the user: remember it so a
  // later viewport resize does not undo their choice.
  useEffect(() => {
    if (autoRef.current) {
      autoRef.current = false;
      return;
    }
    manualRef.current = true;
  }, [zoom]);

  // Preset change (and mount): the old zoom was fitted to a different aspect, so
  // the manual override is dropped and Fit runs again.
  useEffect(() => {
    manualRef.current = false;
    const z = fitZoomFromDom(device);
    if (z === null) return;
    autoRef.current = true;
    dispatch({ type: 'ui/setZoom', zoom: z });
  }, [device, dispatch]);

  // Viewport resize: re-fit only while the user has not taken manual control.
  useEffect(() => {
    const el = document.querySelector('[data-testid="builder-canvas-viewport"]');
    if (!el) return;

    const apply = () => {
      if (manualRef.current) return;
      const z = fitZoomFromDom(device);
      if (z === null) return;
      autoRef.current = true;
      dispatch({ type: 'ui/setZoom', zoom: z });
    };

    apply();
    if (typeof ResizeObserver !== 'undefined') {
      const obs = new ResizeObserver(apply);
      obs.observe(el);
      return () => obs.disconnect();
    }
    return;
  }, [device, dispatch]);

  useEffect(() => {
    const onFit = () => {
      manualRef.current = false;
      const z = fitZoomFromDom(device);
      if (z === null) return;
      autoRef.current = true;
      dispatch({ type: 'ui/setZoom', zoom: z });
    };
    window.addEventListener('pb:fit', onFit);
    return () => window.removeEventListener('pb:fit', onFit);
  }, [device, dispatch]);
}
