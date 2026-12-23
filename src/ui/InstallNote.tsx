import { useEffect, useRef } from 'preact/hooks';
import { T } from './Fixed';
import { t } from './i18n';
import { detectPlatform, INSTALL_HINT } from './installHint';
import { installed, installPrompt, promptInstall } from './pwa';

/**
 * Small "Install as app" note for the home page. It opens a popover with the command for
 * this browser and the list for every platform, plus an "Install now" button where the
 * browser offers its own dialog. Hidden when already running as the installed app.
 */
export function InstallNote() {
  const ref = useRef<HTMLDetailsElement>(null);

  // Close on a click elsewhere or Escape.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const d = ref.current;
      if (d?.open && !d.contains(e.target as Node)) d.open = false;
    };
    const onKey = (e: KeyboardEvent) => {
      const d = ref.current;
      if (e.key === 'Escape' && d?.open) {
        d.open = false;
        d.querySelector('summary')?.focus();
      }
    };
    document.addEventListener('click', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  if (installed.value) return null;
  const hint = INSTALL_HINT[detectPlatform(navigator.userAgent, navigator.maxTouchPoints)];

  return (
    <details class="install-note" ref={ref}>
      <summary>
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M8 2.5v7.5M5 7l3 3 3-3M3 12.5h10" />
        </svg>
        {T('Install as app')}
      </summary>
      <div class="install-pop">
        <p>
          {t(
            'browserboard can be installed as an app: it gets its own icon and window, opens full screen and works offline.',
          )}
        </p>
        {installPrompt.value && (
          <button type="button" class="primary" onClick={() => promptInstall()}>
            {t('Install now')}
          </button>
        )}
        <p class="install-hint">{t(hint)}</p>
        <ul>
          <li>
            <b>Android</b>: {t('Chrome menu ⋮ → Install app.')}
          </li>
          <li>
            <b>iPhone, iPad</b>: {t('Safari Share → Add to Home Screen.')}
          </li>
          <li>
            <b>Chrome, Edge</b> {t('on a computer')}:{' '}
            {t('install icon in the address bar, or menu → Install.')}
          </li>
          <li>
            <b>{t('Safari on Mac')}</b>: {t('File → Add to Dock.')}
          </li>
        </ul>
      </div>
    </details>
  );
}
