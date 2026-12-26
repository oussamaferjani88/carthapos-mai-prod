import { useState, useEffect, useCallback } from 'react';
import { getLanguage, supported } from '@/lib/i18n';

export function useAppConfig() {
  const [config, setConfig] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadConfig = useCallback(async () => {
    try {
      
      if (window.electronAPI) {
        const appConfig = await window.electronAPI.getAppConfig();
        // The key was just entered: its design may have another language than the one on screen.
        if (appConfig?.theme?.language && window.electronAPI.language && supported(appConfig.theme.language) !== getLanguage()) {
          window.location.reload();
          return;
        }
        setConfig(appConfig);
      } else {
        const response = await fetch('app-config.json');
        if (response.ok) {
          const appConfig = await response.json();
          setConfig(appConfig);
        } else {
          throw new Error('Failed to load configuration');
        }
      }
    } catch (err) {
      console.error('Error loading app config:', err);
      setError(err.message);
      setConfig({
        theme: {
          businessName: 'POS System',
          currency: 'TND',
          language: 'fr'
        },
        modules: [],
        security: {
          requireUSBLicense: false
        }
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  // Listen for settings-changed events to reload config. `loading` is the first load only: the
  // pages stay open, and the switch just touched under the finger.
  useEffect(() => {
    const handler = () => loadConfig();
    window.addEventListener('pos:settings-changed', handler);
    return () => window.removeEventListener('pos:settings-changed', handler);
  }, [loadConfig]);

  return {
    config,
    loading,
    error,
    reload: loadConfig
  };
}

