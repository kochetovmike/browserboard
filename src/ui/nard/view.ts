import { useEffect, useState } from 'preact/hooks';

export interface NardView {
  /** An upright phone: the page can be drawn sideways across the screen. */
  canTurn: boolean;
  /** Drawn sideways by CSS, so it works with auto-rotate off (a phone lying on a table). */
  turned: boolean;
  /** Board over the full height, everything else in a side column. */
  wide: boolean;
  /** `wide` on a phone: only what is needed to play. */
  compact: boolean;
}

/** Which layout fits a `w` × `h` window. `upright` is the players' choice not to turn. */
export function nardView(w: number, h: number, touch: boolean, upright: boolean): NardView {
  const canTurn = touch && h > w && w <= 760 && h >= 480;
  const turned = canTurn && !upright;
  const [width, height] = turned ? [h, w] : [w, h];
  const wide = width > height && width >= 480;
  return { canTurn, turned, wide, compact: wide && height <= 560 };
}

export function useNardView(upright: boolean): NardView {
  const [, redraw] = useState(0);
  useEffect(() => {
    const onResize = () => redraw((n) => n + 1);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  const touch = window.matchMedia('(pointer: coarse)').matches;
  return nardView(window.innerWidth, window.innerHeight, touch, upright);
}
