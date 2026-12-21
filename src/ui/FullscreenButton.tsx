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
    <button type="button" class="ghost fullscreen" aria-pressed={on} onClick={toggle}>
      {on ? 'Exit full screen' : 'Full screen'}
    </button>
  );
}
