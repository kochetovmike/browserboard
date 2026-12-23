import type { Msg } from './i18n';

/** Which platform's install instructions to show first. Pure, so it is unit-tested. */
export type InstallPlatform = 'ios' | 'android' | 'mac-safari' | 'firefox' | 'desktop';

export function detectPlatform(ua: string, maxTouchPoints = 0): InstallPlatform {
  // iPadOS reports a Mac user agent; touch support gives it away.
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && maxTouchPoints > 1)) return 'ios';
  if (/Android/.test(ua)) return 'android';
  if (/Firefox\/|FxiOS\//.test(ua)) return 'firefox';
  if (/Safari\//.test(ua) && !/Chrome\/|Chromium\/|Edg\/|CriOS\/|FxiOS\/|EdgiOS\//.test(ua)) {
    return 'mac-safari';
  }
  return 'desktop';
}

export const INSTALL_HINT: Record<InstallPlatform, Msg> = {
  ios: 'In Safari, tap Share → Add to Home Screen.',
  android: 'Open the Chrome menu ⋮ and choose Install app (or Add to Home screen).',
  'mac-safari': 'In Safari, choose File → Add to Dock.',
  firefox: 'Firefox on desktop can’t install web apps: open this page in Chrome, Edge or Safari.',
  desktop:
    'Click the install icon at the right end of the address bar, or open the browser menu and choose Install.',
};
