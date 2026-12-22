import { useEffect, useMemo, useState } from 'react';

/**
 * The modules this POS may show, from the main process: the SIGNED licence's list
 * (`license:enabled-modules`, src/electron/security/enabledModules.cjs). Editing
 * app-config.json cannot widen it. `source` says where it came from:
 * 'signed-license', 'app-config-unsigned-dev' (a dev build without a licence), or —
 * only in the browser preview, where there is no main process —
 * 'app-config-browser-preview' (display fallback, unsigned).
 *
 * @returns {{ loaded: boolean, modules: string[], source: string }}
 */
export function useEnabledModules(config) {
  const api = typeof window === 'undefined' ? undefined : window.electronAPI;
  const fallback = useMemo(
    () => (config?.modules || []).filter((m) => m.isEnabled !== false).map((m) => m.name || m),
    [config],
  );
  const [state, setState] = useState(() =>
    api?.getEnabledModules
      ? { loaded: false, modules: [], source: 'loading' }
      : { loaded: true, modules: fallback, source: 'app-config-browser-preview' },
  );

  useEffect(() => {
    if (!api?.getEnabledModules) {
      setState({ loaded: true, modules: fallback, source: 'app-config-browser-preview' });
      return undefined;
    }
    let cancelled = false;
    api.getEnabledModules()
      .then((result) => {
        if (!cancelled) setState({ loaded: true, modules: Array.isArray(result?.modules) ? result.modules : [], source: result?.source || 'unknown' });
      })
      .catch((error) => {
        console.error('[modules] enabled modules unavailable:', error?.message || error);
        if (!cancelled) setState({ loaded: true, modules: [], source: 'error' });
      });
    return () => { cancelled = true; };
  }, [api, fallback]);

  return state;
}
