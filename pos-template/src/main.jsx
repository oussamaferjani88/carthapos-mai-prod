import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { DirectionProvider } from '@radix-ui/react-direction'
// The vendored copy: the one the widgets of a designed page read.
import i18n from './vendor/pos-ui/shims/i18next.js'
import { isRtl, setLanguage } from './lib/i18n.js'
// import './lib/notifications/notificationManager.js' // DISABLED to stop error alerts
// import './lib/system/errorRecovery.js' // DISABLED to stop error alerts

// Disable all notifications globally and clear existing ones
if (typeof window !== 'undefined') {
  // Function to clear notifications
  const clearAllNotifications = () => {
    // Clear any existing notification containers
    const existingContainer = document.getElementById('notification-container');
    if (existingContainer) {
      existingContainer.remove();
    }
    
    // Remove any notification elements
    const notificationElements = document.querySelectorAll('[id^="notification-"], .notification-item, .notification, .alert, .error-overlay, .error-notification');
    notificationElements.forEach(el => el.remove());
  };
  
  // Clear notifications immediately
  clearAllNotifications();
  
  // Clear notifications when DOM is ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', clearAllNotifications);
  }
  
  // Use MutationObserver instead of polling every second
  const observer = new MutationObserver((mutations) => {
    for (const m of mutations) {
      for (const node of m.addedNodes) {
        if (node.nodeType === 1 && !node.closest?.('#root') && (
          node.id?.startsWith('notification-') ||
          node.matches?.('.notification-item, .notification, .alert, .error-overlay, .error-notification')
        )) {
          node.remove();
        }
      }
    }
  });
  if (document.body) {
    observer.observe(document.body, { childList: true, subtree: true });
  }
  
  // Override notification functions to prevent any alerts
  window.showNotification = () => {}; // No-op function
  window.notificationManager = { 
    remove: () => {},
    show: () => {},
    clear: () => {},
    init: () => {}
  }; // Mock manager
  
  // Also disable console methods in production to reduce noise and improve performance
  if (import.meta.env.PROD) {
    console.log = () => {};    // ⚡ Disable console.log (biggest performance drain)
    console.error = () => {};
    console.warn = () => {};
    console.debug = () => {};  // Also disable debug
  }
}

/** The language first, the App after it: texts at the top of its files are read once, on load. */
async function start() {
  i18n.changeLanguage(setLanguage(await Promise.resolve(window.electronAPI?.language?.()).catch(() => 'fr')));
  const [{ default: App }] = await Promise.all([
    import('./App.jsx'),
    import('./lib/hardware/cashDrawer.js'),
    import('./lib/hardware/thermalPrinter.js'),
    import('./lib/keyboard/shortcuts.js'),
    import('./lib/system/kioskMode.js'),
  ]);
  const app = <DirectionProvider dir={isRtl() ? 'rtl' : 'ltr'}><App /></DirectionProvider>;
  // StrictMode renders everything twice: development only.
  createRoot(document.getElementById('root')).render(import.meta.env.DEV ? <StrictMode>{app}</StrictMode> : app);
}

start();
