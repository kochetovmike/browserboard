import {
  configOf,
  countAt,
  type NardState,
  OFF,
  type Route,
  type Step,
} from '../../games/nard/nard';
import { t } from '../i18n';
import {
  ArtDefs,
  BOTTOM,
  BoardArt,
  Checker,
  checkerY,
  H,
  isTop,
  PW,
  pointX,
  R,
  TOP,
  TRAY,
  W,
} from './NardArt';

/**
 * Long Nardy board, drawn in SVG. Points 1–12 run right to left along the top (White's
 * head top right), 13–24 left to right along the bottom (Black's head bottom left), so
 * both sides travel counter-clockwise. White bears off on the right, Black on the left.
 */
const UID = 'nard';

export function NardBoard({
  s,
  steps,
  routes,
  selected,
  disabled,
  onPoint,
  onOff,
}: {
  s: NardState;
  steps: Step[];
  /** Where the selected checker may go, by one die or several. */
  routes: Route[];
  selected: number | null;
  disabled: boolean;
  onPoint: (a: number) => void;
  onOff: () => void;
}) {
  const sources = new Set(disabled ? [] : steps.map((st) => st.from));
  const targets = new Map(disabled ? [] : routes.map((r) => [r.to, r.steps.length]));
  const offTarget = targets.has(OFF);
  // White's tray is on the right (bottom), Black's on the left (top).
  const trayX = s.turn === 0 ? W - TRAY : 0;

  const points = [];
  for (let a = 0; a < 24; a++) {
    const x = pointX(a);
    const top = isTop(a);
    const white = countAt(s.board, 0, a);
    const black = countAt(s.board, 1, a);
    const n = white || black;
    const tone = white ? 'white' : 'black';
    const interactive = sources.has(a) || targets.has(a);
    const name = n
      ? t('Point {n}, {count} {side}', { n: a + 1, count: n, side: white ? 'White' : 'Black' })
      : t('Point {n}, empty', { n: a + 1 });
    points.push(
      // Points get role="button" only while they can be clicked; see Board.tsx.
      // biome-ignore lint/a11y/noStaticElementInteractions: role is set when interactive
      <g
        key={a}
        class={`npoint${interactive ? ' interactive' : ''}${selected === a ? ' selected' : ''}`}
        role={interactive ? 'button' : undefined}
        tabIndex={interactive ? 0 : undefined}
        aria-label={
          interactive
            ? selected === a
              ? t('{label}, selected', { label: name })
              : name
            : undefined
        }
        onClick={() => interactive && onPoint(a)}
        onKeyDown={(e) => {
          if (interactive && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            onPoint(a);
          }
        }}
      >
        <rect
          x={x}
          y={top ? TOP : (TOP + BOTTOM) / 2}
          width={PW}
          height={(BOTTOM - TOP) / 2}
          class="hit"
        />
        <text
          x={x + PW / 2}
          y={top ? TOP - 8 : BOTTOM + 18}
          text-anchor="middle"
          class="npoint-num"
        >
          {a + 1}
        </text>
        {Array.from({ length: n }, (_, k) => (
          <Checker
            key={k}
            uid={UID}
            side={white ? 0 : 1}
            cx={x + PW / 2}
            cy={checkerY(a, k, n)}
            movable={sources.has(a) && k === n - 1}
          />
        ))}
        {n > 4 && (
          <text
            x={x + PW / 2}
            y={checkerY(a, n - 1, n) + 6}
            text-anchor="middle"
            class={`nstack ${tone}`}
          >
            {n}
          </text>
        )}
        {targets.has(a) && (
          <circle
            cx={x + PW / 2}
            cy={checkerY(a, n, n)}
            r={R * 0.5}
            class={`ntarget${(targets.get(a) ?? 1) > 1 ? ' sum' : ''}`}
          />
        )}
      </g>,
    );
  }

  const tray = (side: 0 | 1) => {
    const x = side === 0 ? W - TRAY : 0;
    const count = s.off[side];
    // All checkers fit the tray, however many the game is played with.
    const step = Math.min(13, ((BOTTOM - TOP) / 2 - 14) / configOf(s).checkers);
    return (
      <g key={`tray${side}`}>
        <rect
          x={x + 4}
          y={side === 0 ? (TOP + BOTTOM) / 2 + 4 : TOP}
          width={TRAY - 8}
          height={(BOTTOM - TOP) / 2 - 4}
          rx="6"
          class="ntray"
        />
        {Array.from({ length: count }, (_, k) => (
          <rect
            key={k}
            x={x + 9}
            y={side === 0 ? BOTTOM - 5 - (k + 1) * step : TOP + 5 + k * step}
            width={TRAY - 18}
            height={step - 2.5}
            rx="3"
            class={`noff ${side === 0 ? 'white' : 'black'}`}
          />
        ))}
      </g>
    );
  };

  return (
    <svg viewBox={`0 0 ${W} ${H}`} class="nard-board" aria-label={t('Nard board')}>
      <ArtDefs uid={UID} />
      <BoardArt uid={UID} />
      {tray(0)}
      {tray(1)}
      {points}
      {offTarget && (
        // biome-ignore lint/a11y/useSemanticElements: an SVG group cannot be a <button>
        <g
          class="npoint interactive"
          role="button"
          tabIndex={0}
          aria-label={t('Bear off')}
          onClick={onOff}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onOff();
            }
          }}
        >
          <rect
            x={trayX + 2}
            y={s.turn === 0 ? (TOP + BOTTOM) / 2 : TOP}
            width={TRAY - 4}
            height={(BOTTOM - TOP) / 2}
            rx="8"
            class="ntray-target"
          />
        </g>
      )}
    </svg>
  );
}
