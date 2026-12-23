import { useEffect, useRef, useState } from 'preact/hooks';
import { T } from './Fixed';
import { t } from './i18n';
import { detectPlatform, INSTALL_HINT } from './installHint';
import { installed, installPrompt, promptInstall } from './pwa';

/**
 * "Install as app" button for the home page. It opens the browser's own install dialog
 * where there is one. Otherwise (Safari, Firefox, or Chrome before it is ready) it opens a
 * popover with the command for this browser and the list for every platform; "Install now"
 * appears in it should the dialog become available meanwhile. Hidden in the installed app.
 */
export function InstallNote() {
  const ref = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  // Close on a click elsewhere or Escape.
  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      ref.current?.querySelector('button')?.focus();
    };
    document.addEventListener('click', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (installed.value) return null;
  const hint = INSTALL_HINT[detectPlatform(navigator.userAgent, navigator.maxTouchPoints)];

  const install = () => {
    setOpen(false);
    promptInstall();
  };

  return (
    <div class="install-note" ref={ref}>
      <button
        type="button"
        class="install-button"
        aria-expanded={open}
        onClick={() => (installPrompt.value && !open ? install() : setOpen(!open))}
      >
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M8 2.5v7.5M5 7l3 3 3-3M3 12.5h10" />
        </svg>
        {T('Install as app')}
      </button>
      {open && (
        <div class="install-pop">
          <p>
            {t(
              'browserboard can be installed as an app: it gets its own icon and window, opens full screen and works offline.',
            )}
          </p>
          {installPrompt.value && (
            <button type="button" class="primary" onClick={install}>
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
      )}
    </div>
  );
}
