import type { Side } from '../../core/types';

/**
 * Artwork of the nard board, shared by the board in play and the previews on the setup
 * page. Colours, the strength of the ornament and of the wood grain are the `--nard-*`
 * custom properties, set per design (`data-board`) in styles.css. `uid` keeps gradient ids
 * apart when several boards are on one page.
 */
export const TRAY = 46;
export const PW = 52;
export const BAR = 30;
export const W = TRAY * 2 + PW * 12 + BAR;
export const H = 500;
const EDGE = 26; // room for point numbers
export const TOP = EDGE;
export const BOTTOM = H - EDGE;
const MID = H / 2;
const PH = (BOTTOM - TOP) * 0.42;
export const R = PW / 2 - 3;
/** How far a stack may reach from the edge: not past the middle of the board. */
const REACH = (BOTTOM - TOP) / 2 - 6;

const colX = (c: number) => TRAY + (c < 6 ? c * PW : 6 * PW + BAR + (c - 6) * PW);
export const isTop = (a: number) => a < 12;
export const pointX = (a: number) => colX(isTop(a) ? 11 - a : a - 12);

/** Centre of checker `k` in a stack of `n`; tall stacks overlap so that all checkers show. */
export function checkerY(a: number, k: number, n: number) {
  const step = n > 1 ? Math.min(2 * R, (REACH - 2 * R) / (n - 1)) : 2 * R;
  const d = Math.min(R + 2 + k * step, REACH - R / 2);
  return isTop(a) ? TOP + d : BOTTOM - d;
}

/** An eight-pointed star: two squares, one turned by 45°. */
function star(cx: number, cy: number, r: number) {
  const square = (turn: number) =>
    `M${[0, 1, 2, 3]
      .map((k) => {
        const a = turn + (k * Math.PI) / 2;
        return `${(cx + r * Math.cos(a)).toFixed(1)} ${(cy + r * Math.sin(a)).toFixed(1)}`;
      })
      .join('L')}Z`;
  return square(0) + square(Math.PI / 4);
}

const diamond = (cx: number, cy: number, w: number, h: number) =>
  `M${cx} ${cy - h}L${cx + w} ${cy}L${cx} ${cy + h}L${cx - w} ${cy}Z`;

export function ArtDefs({ uid }: { uid: string }) {
  const stop = (offset: string, color: string) => (
    <stop offset={offset} style={{ stopColor: `var(${color})` }} />
  );
  return (
    <defs>
      <linearGradient id={`${uid}-frame`} x1="0" y1="0" x2="1" y2="1">
        {stop('0', '--nard-frame-2')}
        {stop('0.5', '--nard-frame')}
        {stop('1', '--nard-frame-2')}
      </linearGradient>
      <radialGradient id={`${uid}-light`} cx="0.38" cy="0.32" r="0.8">
        {stop('0', '--light-hi')}
        {stop('0.55', '--light-piece')}
        {stop('1', '--light-ring')}
      </radialGradient>
      <radialGradient id={`${uid}-dark`} cx="0.38" cy="0.32" r="0.8">
        {stop('0', '--dark-ring')}
        {stop('0.55', '--dark-piece')}
        {stop('1', '--dark-edge')}
      </radialGradient>
      <pattern id={`${uid}-grain`} width="160" height="36" patternUnits="userSpaceOnUse">
        <path
          class="ngrain"
          d="M0 5Q40 1 80 5T160 5M0 13Q40 19 80 13T160 13M0 21Q30 17 80 22T160 21M0 30Q50 34 80 30T160 30"
        />
      </pattern>
    </defs>
  );
}

/** Everything that never moves: frame, field, ornament, bar and the 24 points. */
export function BoardArt({ uid }: { uid: string }) {
  const fieldW = PW * 12 + BAR;
  const barX = TRAY + 6 * PW;
  const halves = [TRAY + 3 * PW, barX + BAR + 3 * PW];
  const bar = Array.from({ length: 13 }, (_, k) =>
    diamond(barX + BAR / 2, TOP + 32 + k * 32, k % 2 ? 4 : 8, k % 2 ? 6 : 13),
  ).join('');
  return (
    <g pointer-events="none">
      <rect width={W} height={H} rx="8" fill={`url(#${uid}-frame)`} />
      <rect x={TRAY} y={TOP} width={fieldW} height={BOTTOM - TOP} class="nfield" />
      <rect width={W} height={H} rx="8" fill={`url(#${uid}-grain)`} class="ngrain-layer" />
      <rect
        x={barX}
        y={TOP}
        width={BAR}
        height={BOTTOM - TOP}
        fill={`url(#${uid}-frame)`}
        class="nbar"
      />
      {Array.from({ length: 24 }, (_, a) => {
        const x = pointX(a);
        const top = isTop(a);
        const dir = top ? 1 : -1;
        const base = top ? TOP : BOTTOM;
        const mid = x + PW / 2;
        return (
          <g key={a}>
            <polygon
              points={`${x + 1},${base} ${x + PW - 1},${base} ${mid},${base + dir * PH}`}
              class={`tri ${(a % 2 === 0) === top ? 'tri-a' : 'tri-b'}`}
            />
            <g class="norn">
              <path
                class="nline"
                d={`M${x + 9} ${base + dir * 5}L${mid} ${base + dir * (PH - 32)}L${x + PW - 9} ${base + dir * 5}`}
              />
              <path class="ninlay" d={diamond(mid, base + dir * (PH + 5), 3.5, 5)} />
            </g>
          </g>
        );
      })}
      <g class="norn">
        <rect x="4" y="4" width={W - 8} height={H - 8} rx="6" class="nline" />
        <rect
          x={TRAY - 2}
          y={TOP - 2}
          width={fieldW + 4}
          height={BOTTOM - TOP + 4}
          class="nline wide"
        />
        <path class="ninlay" d={bar} />
        {halves.map((cx) => (
          <g key={cx} class="nstar">
            <circle cx={cx} cy={MID} r="32" class="nline" />
            <path class="nline wide" d={star(cx, MID, 27)} />
            <path class="ninlay" d={star(cx, MID, 14)} />
            <circle cx={cx} cy={MID} r="4" class="nfield" />
            {[-1, 1].map((s) => (
              <path
                key={s}
                class="ninlay"
                d={diamond(cx + s * 48, MID, 9, 5) + diamond(cx + s * 68, MID, 5, 3)}
              />
            ))}
          </g>
        ))}
      </g>
    </g>
  );
}

export function Checker({
  uid,
  side,
  cx,
  cy,
  movable = false,
}: {
  uid: string;
  side: Side;
  cx: number;
  cy: number;
  movable?: boolean;
}) {
  const tone = side === 0 ? 'white' : 'black';
  return (
    <g pointer-events="none">
      <circle cx={cx + 1.5} cy={cy + 2.5} r={R} class="nshadow" />
      <circle
        cx={cx}
        cy={cy}
        r={R}
        class={`nchecker ${tone}${movable ? ' movable' : ''}`}
        style={{ fill: `url(#${uid}-${side === 0 ? 'light' : 'dark'})` }}
      />
      <circle cx={cx} cy={cy} r={R * 0.7} class={`nring ${tone}`} />
      <circle cx={cx} cy={cy} r={R * 0.52} class={`nring ${tone}`} />
    </g>
  );
}

/** A small board with a few checkers, for choosing a design. */
export function BoardPreview({ uid }: { uid: string }) {
  const stacks: [number, Side, number][] = [
    [0, 0, 6],
    [4, 0, 2],
    [8, 0, 1],
    [12, 1, 6],
    [15, 1, 2],
    [20, 1, 1],
  ];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      <ArtDefs uid={uid} />
      <BoardArt uid={uid} />
      {stacks.map(([a, side, n]) =>
        Array.from({ length: n }, (_, k) => (
          <Checker
            key={`${a}-${k}`}
            uid={uid}
            side={side}
            cx={pointX(a) + PW / 2}
            cy={checkerY(a, k, n)}
          />
        )),
      )}
    </svg>
  );
}

/** One light and one dark checker, for choosing the colours. */
export function PiecesPreview({ uid }: { uid: string }) {
  return (
    <svg viewBox="0 0 104 54" aria-hidden="true">
      <ArtDefs uid={uid} />
      <Checker uid={uid} side={0} cx={26} cy={26} />
      <Checker uid={uid} side={1} cx={77} cy={26} />
    </svg>
  );
}
