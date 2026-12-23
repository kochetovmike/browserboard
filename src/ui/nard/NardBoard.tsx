import { countAt, type NardState, OFF, type Route, type Step } from '../../games/nard/nard';
import { t } from '../i18n';

/**
 * Long Nardy board, drawn in SVG. Points 1–12 run right to left along the top (White's
 * head top right), 13–24 left to right along the bottom (Black's head bottom left), so
 * both sides travel counter-clockwise. White bears off on the right, Black on the left.
 */
const TRAY = 46;
const PW = 52;
const BAR = 30;
const W = TRAY * 2 + PW * 12 + BAR;
const H = 500;
const EDGE = 26; // room for point numbers
const TOP = EDGE;
const BOTTOM = H - EDGE;
const PH = (BOTTOM - TOP) * 0.42;
const R = PW / 2 - 3;
const SHOWN = 5;

const colX = (c: number) => TRAY + (c < 6 ? c * PW : 6 * PW + BAR + (c - 6) * PW);
const isTop = (a: number) => a < 12;
const pointX = (a: number) => colX(isTop(a) ? 11 - a : a - 12);

function checkerY(a: number, k: number) {
  return isTop(a) ? TOP + R + 2 + k * 2 * R : BOTTOM - R - 2 - k * 2 * R;
}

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
    const tip = top ? TOP + PH : BOTTOM - PH;
    const base = top ? TOP : BOTTOM;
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
        <polygon
          points={`${x + 1},${base} ${x + PW - 1},${base} ${x + PW / 2},${tip}`}
          class={`tri ${(a % 2 === 0) === top ? 'tri-a' : 'tri-b'}`}
        />
        <text
          x={x + PW / 2}
          y={top ? TOP - 8 : BOTTOM + 18}
          text-anchor="middle"
          class="npoint-num"
        >
          {a + 1}
        </text>
        {Array.from({ length: Math.min(n, SHOWN) }, (_, k) => (
          <circle
            key={k}
            cx={x + PW / 2}
            cy={checkerY(a, k)}
            r={R}
            class={`nchecker ${tone}${sources.has(a) && k === Math.min(n, SHOWN) - 1 ? ' movable' : ''}`}
          />
        ))}
        {n > SHOWN && (
          <text
            x={x + PW / 2}
            y={checkerY(a, SHOWN - 1) + 6}
            text-anchor="middle"
            class={`nstack ${tone}`}
          >
            {n}
          </text>
        )}
        {targets.has(a) && (
          <circle
            cx={x + PW / 2}
            cy={checkerY(a, Math.min(n, SHOWN))}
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
            y={side === 0 ? BOTTOM - 8 - (k + 1) * 13 : TOP + 4 + k * 13}
            width={TRAY - 18}
            height={10}
            rx="3"
            class={`noff ${side === 0 ? 'white' : 'black'}`}
          />
        ))}
      </g>
    );
  };

  return (
    <svg viewBox={`0 0 ${W} ${H}`} class="nard-board" aria-label={t('Nard board')}>
      <rect x={TRAY} y={TOP} width={PW * 12 + BAR} height={BOTTOM - TOP} class="nfield" />
      <rect x={TRAY + 6 * PW} y={TOP} width={BAR} height={BOTTOM - TOP} class="nbar" />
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
