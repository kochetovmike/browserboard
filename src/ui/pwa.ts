/**
 * Registers the generated service worker (production builds only: `vite dev` has no
 * sw.js), which makes the site installable and playable offline. An installed app can
 * stay open for days, so it also checks for a new deploy whenever it comes back to the
 * foreground; the new version is used from the next launch.
 */
export function registerServiceWorker(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js')
      .then((reg) => {
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') reg.update().catch(() => {});
        });
      })
      .catch(() => {
        /* unsupported context (e.g. private mode): the site still works online */
      });
  });
}
