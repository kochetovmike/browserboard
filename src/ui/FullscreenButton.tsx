import { useEffect, useState } from 'preact/hooks';

/**
 * Toggles browser full screen through the standard Fullscreen API. Browsers only allow it
 * from a user gesture, and some (iPhone Safari) do not offer it for pages at all, in which
 * case the button is not rendered.
 */
export function FullscreenButton() {
  const [on, setOn] = useState(() => document.fullscreenElement != null);
  useEffect(() => {
    const sync = () => setOn(document.fullscreenElement != null);
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);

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
      aria-label={on ? 'Exit full screen' : 'Full screen'}
      title={on ? 'Exit full screen' : 'Full screen'}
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
