/**
 * Registers the versioned local service worker for offline PWA support.
 * Gracefully skips registration on file:// or preview environments where
 * service workers are unavailable or blocked.
 */
export function registerServiceWorker(): void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }

  const protocol = window.location.protocol;
  const isSecureContext =
    protocol === 'https:' ||
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1';

  if (!isSecureContext || protocol === 'file:') {
    return;
  }

  window.addEventListener('load', () => {
    const swUrl = new URL('./sw.js', window.location.href).href;
    navigator.serviceWorker.register(swUrl, { scope: './' }).catch(() => {
      // Preview iframes or restricted browsers may disallow SW registration;
      // app remains fully functional with local SQLite and IndexedDB.
    });
  });
}
