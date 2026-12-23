import { signal } from '@preact/signals';

/** Chromium's install prompt event (not in the TypeScript DOM library). */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
}

/** The browser's own install dialog, when it offers one (Chrome, Edge, Samsung Internet). */
export const installPrompt = signal<BeforeInstallPromptEvent | null>(null);

/** True when running as the installed app, or right after installing it. */
export const installed = signal(
  typeof window !== 'undefined' &&
    (window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true),
);

/**
 * Registers the generated service worker (production builds only: `vite dev` has no
 * sw.js), which makes the site installable and playable offline. An installed app can
 * stay open for days, so it also checks for a new deploy whenever it comes back to the
 * foreground, and `reloadWhenUpdated` switches to it.
 *
 * It also keeps the browser's install prompt event for the "Install as app" button on the
 * home page. The browser decides when to send it, if at all.
 */
export function registerServiceWorker(): void {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installPrompt.value = e as BeforeInstallPromptEvent;
  });
  window.addEventListener('appinstalled', () => {
    installPrompt.value = null;
    installed.value = true;
  });

  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  reloadWhenUpdated();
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

/**
 * A new deploy takes over the page's service worker while the page still runs the old code.
 * Reload to use it, but never under the player's hands: right after the start, when the app
 * is in the background, or at the next change of page. Every page resumes after a reload.
 */
function reloadWhenUpdated(): void {
  // Without a controller this is the first visit: already the newest code.
  if (!navigator.serviceWorker.controller) return;
  let updated = false;
  let reloading = false;
  const reload = () => {
    if (!updated || reloading) return;
    reloading = true;
    location.reload();
  };
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    updated = true;
    if (performance.now() < 8000 || document.visibilityState === 'hidden') reload();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') reload();
  });
  window.addEventListener('hashchange', reload);
}

/** Opens the browser's install dialog. */
export async function promptInstall(): Promise<void> {
  const e = installPrompt.value;
  if (!e) return;
  installPrompt.value = null; // each event can open the dialog only once
  await e.prompt().catch(() => {
    /* refused by the browser: the button shows the instructions next time */
  });
}
