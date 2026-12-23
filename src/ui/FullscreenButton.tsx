import { useEffect, useState } from 'preact/hooks';
import { t } from './i18n';

/**
 * Toggles browser full screen through the standard Fullscreen API. Browsers only allow it
 * from a user gesture, and some (iPhone Safari) do not offer it for pages at all, in which
 * case the button is not rendered.
 *
 * `landscape` also turns a phone sideways while in full screen, even with auto-rotate off.
 * Only some browsers can (Android Chrome); elsewhere the request is refused and ignored.
 */
export function FullscreenButton({ landscape = false }: { landscape?: boolean }) {
  const [on, setOn] = useState(() => document.fullscreenElement != null);
  useEffect(() => {
    // `lock` is missing from TypeScript's DOM library and from some browsers.
    const orientation = screen.orientation as
      | (ScreenOrientation & { lock?: (o: string) => Promise<void> })
      | undefined;
    const sync = () => {
      const full = document.fullscreenElement != null;
      setOn(full);
      if (landscape && full) orientation?.lock?.('landscape').catch(() => {});
    };
    sync();
    document.addEventListener('fullscreenchange', sync);
    return () => {
      document.removeEventListener('fullscreenchange', sync);
      if (landscape && document.fullscreenElement != null) orientation?.unlock?.();
    };
  }, [landscape]);

  if (!document.fullscreenEnabled) return null;

  const toggle = () => {
    const p = on ? document.exitFullscreen() : document.documentElement.requestFullscreen();
    p.catch(() => {
      /* refused (e.g. not allowed in an iframe): nothing to do */
    });
  };

  return (
    <button
      type="button"
      class="ghost fullscreen"
      aria-label={on ? t('Exit full screen') : t('Full screen')}
      title={on ? t('Exit full screen') : t('Full screen')}
      onClick={toggle}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          d={
            on ? 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5' : 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'
          }
        />
      </svg>
    </button>
  );
}
