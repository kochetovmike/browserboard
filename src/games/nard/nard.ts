import { other, type Side } from '../../core/types';

/**
 * Long Nardy (long backgammon) for two players on one screen.
 *
 * Absolute points 0..23 run counter-clockwise. Both sides move the same way round the
 * board: White (side 0) starts with 15 checkers on its head at point 0 and bears off
 * after point 23; Black (side 1) starts on point 12 and bears off after point 11.
 * A side's *path index* is its distance from its own head (0 = head, 18..23 = home).
 *
 * Rules: no hitting, a single checker holds a point; one checker may leave the head per
 * turn (two on a first-turn 3-3, 4-4 or 6-6); no block of six points unless an enemy
 * checker is already past it; as many dice as possible must be used, and the larger if
 * only one can; bearing off once all 15 are home. Bearing off all 15 before the opponent
 * bears off any is a mars (2 points).
 *
 * Pure and DOM-free: dice come in as arguments, and every operation returns a new state.
 */

export const CHECKERS = 15;
export const CHECKER_OPTIONS = [8, 10, 12, 15, 18, 20];
/** Points that win a match; 0 plays on without end. */
export const TARGET_OPTIONS = [0, 3, 5, 7];

/** What the players may choose. The defaults are the usual rules described above. */
export interface NardConfig {
  /** Checkers per side. */
  checkers: number;
  target: number;
  /** Two checkers may leave the head on a first-turn 3-3, 4-4 or 6-6. */
  headDoubles: boolean;
  /** Forbid a block of six points with no enemy checker past it. */
  block: boolean;
  /** Winning before the opponent bears anything off counts 2 points. */
  mars: boolean;
}

export const DEFAULT_CONFIG: NardConfig = {
  checkers: CHECKERS,
  target: 0,
  headDoubles: true,
  block: true,
  mars: true,
};

/** A valid config from stored data: anything missing or unknown becomes the default. */
export function normalizeConfig(c?: Partial<NardConfig> | null): NardConfig {
  const d = DEFAULT_CONFIG;
  const flag = (v: unknown, or: boolean) => (typeof v === 'boolean' ? v : or);
  return {
    checkers: CHECKER_OPTIONS.find((n) => n === c?.checkers) ?? d.checkers,
    target: TARGET_OPTIONS.find((n) => n === c?.target) ?? d.target,
    headDoubles: flag(c?.headDoubles, d.headDoubles),
    block: flag(c?.block, d.block),
    mars: flag(c?.mars, d.mars),
  };
}
/** `Step.to` for bearing a checker off. */
export const OFF = -1;

export type Phase = 'opening' | 'roll' | 'move' | 'over';

export interface NardState {
  /** Missing in older saves: the default rules. */
  config?: NardConfig;
  /** Per absolute point: > 0 White checkers, < 0 Black checkers. */
  board: number[];
  off: [number, number];
  turn: Side;
  phase: Phase;
  /** Last roll, for display. */
  dice: [number, number] | null;
  /** Dice values still to play this turn (four for doubles). */
  remaining: number[];
  /** Dice that must still be played this turn (the most that can be). */
  needed: number;
  headMoves: number;
  headLimit: number;
  /** The last opening roll: [White's die, Black's die]. */
  opening: [number, number] | null;
  winner: Side | null;
  mars: boolean;
  /** Points won in earlier games of this sitting. */
  score: [number, number];
  /** Human-readable events, newest last. */
  log: string[];
}

/** One die's move, in absolute points. */
export interface Step {
  from: number;
  to: number;
  die: number;
}

export const SIDE_NAMES: [string, string] = ['White', 'Black'];

/** Absolute point of `side`'s path index `i` (the same formula maps back). */
export const absPoint = (side: Side, i: number) => (side === 0 ? i : (i + 12) % 24);
export const pathIndex = absPoint;
export const headPoint = (side: Side) => absPoint(side, 0);

const sign = (side: Side) => (side === 0 ? 1 : -1);
export const countAt = (board: number[], side: Side, a: number) =>
  Math.max(0, sign(side) * board[a]);

export const configOf = (s: NardState): NardConfig => s.config ?? DEFAULT_CONFIG;

export function newGame(
  score: [number, number] = [0, 0],
  config: NardConfig = DEFAULT_CONFIG,
): NardState {
  const board = Array<number>(24).fill(0);
  board[headPoint(0)] = config.checkers;
  board[headPoint(1)] = -config.checkers;
  return {
    config: { ...config },
    board,
    off: [0, 0],
    turn: 0,
    phase: 'opening',
    dice: null,
    remaining: [],
    needed: 0,
    headMoves: 0,
    headLimit: 1,
    opening: null,
    winner: null,
    mars: false,
    score,
    log: [],
  };
}

/** Each side throws one die; the higher starts. A tie is thrown again. */
export function openingRoll(state: NardState, white: number, black: number): NardState {
  if (state.phase !== 'opening') throw new Error('The game has already started.');
  const s = structuredClone(state);
  s.opening = [white, black];
  if (white === black) {
    s.log.push(`Both threw ${white}: throw again`);
    return s;
  }
  s.turn = white > black ? 0 : 1;
  s.phase = 'roll';
  s.log.push(`White threw ${white}, Black ${black}: ${SIDE_NAMES[s.turn]} starts`);
  return s;
}

export function roll(state: NardState, d1: number, d2: number): NardState {
  if (state.phase !== 'roll') throw new Error('Not the time to roll.');
  for (const d of [d1, d2]) {
    if (!Number.isInteger(d) || d < 1 || d > 6) throw new Error(`Bad die ${d}.`);
  }
  const s = structuredClone(state);
  const side = s.turn;
  s.dice = [d1, d2];
  s.remaining = d1 === d2 ? [d1, d1, d1, d1] : [d1, d2];
  s.headMoves = 0;
  const { checkers, headDoubles } = configOf(s);
  // First turn (every checker still on the head) with 3-3, 4-4 or 6-6: two may leave the head.
  const firstTurn = countAt(s.board, side, headPoint(side)) === checkers;
  s.headLimit = headDoubles && firstTurn && d1 === d2 && [3, 4, 6].includes(d1) ? 2 : 1;
  s.phase = 'move';
  s.needed = maxPlayable(s);
  s.log.push(`${SIDE_NAMES[side]} rolls ${d1}-${d2}${s.needed === 0 ? ': no legal move' : ''}`);
  return s;
}

const allHome = (s: NardState, side: Side) => {
  for (let i = 0; i < 18; i++) if (countAt(s.board, side, absPoint(side, i)) > 0) return false;
  return true;
};

/** A run of six or more points of `side` with no enemy checker beyond it is illegal. */
function illegalBlock(board: number[], side: Side): boolean {
  const opp = other(side);
  // Furthest enemy checker along the enemy's own path.
  let lead = -1;
  for (let j = 23; j >= 0; j--) {
    if (countAt(board, opp, absPoint(opp, j)) > 0) {
      lead = j;
      break;
    }
  }
  let run = 0;
  for (let j = 0; j <= 24; j++) {
    if (j < 24 && countAt(board, side, absPoint(opp, j)) > 0) {
      run++;
      continue;
    }
    if (run >= 6 && lead < j - 1) return true;
    run = 0;
  }
  return false;
}

/** Steps playable with one die from here, before the use-most-dice rule. */
function singleSteps(s: NardState): Step[] {
  const side = s.turn;
  const steps: Step[] = [];
  const dice = [...new Set(s.remaining)];
  const home = allHome(s, side);
  const { block } = configOf(s);
  for (let i = 0; i < 24; i++) {
    const from = absPoint(side, i);
    if (countAt(s.board, side, from) === 0) continue;
    if (i === 0 && s.headMoves >= s.headLimit) continue;
    for (const die of dice) {
      const t = i + die;
      if (t <= 23) {
        const to = absPoint(side, t);
        if (countAt(s.board, other(side), to) > 0) continue;
        const board = s.board.slice();
        board[from] -= sign(side);
        board[to] += sign(side);
        if (block && illegalBlock(board, side)) continue;
        steps.push({ from, to, die });
      } else if (home) {
        // Exact roll, or a higher one from the rearmost checker.
        let rearmost = true;
        for (let k = 18; k < i; k++) {
          if (countAt(s.board, side, absPoint(side, k)) > 0) rearmost = false;
        }
        if (t === 24 || rearmost) steps.push({ from, to: OFF, die });
      }
    }
  }
  return steps;
}

function applyStep(s: NardState, st: Step): void {
  const side = s.turn;
  if (pathIndex(side, st.from) === 0) s.headMoves++;
  s.board[st.from] -= sign(side);
  if (st.to === OFF) s.off[side]++;
  else s.board[st.to] += sign(side);
  s.remaining.splice(s.remaining.indexOf(st.die), 1);
}

const keyOf = (s: NardState) =>
  `${s.board.join(',')}|${s.off.join(',')}|${[...s.remaining].sort().join('')}|${s.headMoves}`;

/** The most dice that can be played from here this turn. */
function maxPlayable(s: NardState, memo = new Map<string, number>()): number {
  if (s.remaining.length === 0 || s.off[s.turn] === configOf(s).checkers) return 0;
  const key = keyOf(s);
  const hit = memo.get(key);
  if (hit !== undefined) return hit;
  let best = 0;
  for (const st of singleSteps(s)) {
    const next = { ...s, board: s.board.slice(), off: [...s.off] as [number, number] };
    next.remaining = s.remaining.slice();
    applyStep(next, st);
    best = Math.max(best, 1 + maxPlayable(next, memo));
    if (best === s.remaining.length) break;
  }
  memo.set(key, best);
  return best;
}

/** Steps the side to move may play now, with every rule applied. */
export function legalSteps(s: NardState): Step[] {
  return stepsFrom(s, new Map());
}

/** `memo` may be shared between positions of the same turn. */
function stepsFrom(s: NardState, memo: Map<string, number>): Step[] {
  if (s.phase !== 'move' || s.needed === 0) return [];
  let steps = singleSteps(s).filter((st) => {
    const next = structuredClone(s);
    applyStep(next, st);
    return 1 + maxPlayable(next, memo) >= s.needed;
  });
  // Only one of two different dice can be played: it must be the larger, if possible.
  const [a, b] = s.remaining;
  if (s.needed === 1 && s.remaining.length === 2 && a !== b) {
    const hi = Math.max(a, b);
    if (steps.some((st) => st.die === hi)) steps = steps.filter((st) => st.die === hi);
  }
  return steps;
}

/** One checker's move with one or more dice, played as consecutive legal steps. */
export interface Route {
  from: number;
  to: number;
  steps: Step[];
}

/**
 * Everywhere the checker on `from` can go now, including by the sum of several dice (3 + 4, or up
 * to four times a double). Every stop on the way must be a legal step itself. When several
 * routes reach the same place, only the one with the fewest, then smallest, dice is kept.
 */
export function legalRoutes(s: NardState, from: number): Route[] {
  const memo = new Map<string, number>();
  const found = new Map<number, Route>();
  let layer = stepsFrom(s, memo)
    .filter((st) => st.from === from)
    .map((st) => ({ state: s, before: [] as Step[], st }));
  // Breadth first: routes with fewer dice are found first.
  while (layer.length) {
    layer.sort((a, b) => a.st.die - b.st.die);
    const next: typeof layer = [];
    for (const { state, before, st } of layer) {
      const steps = [...before, st];
      if (found.has(st.to)) continue;
      found.set(st.to, { from, to: st.to, steps });
      if (st.to === OFF) continue;
      const after = structuredClone(state);
      applyStep(after, st);
      after.needed--;
      for (const n of stepsFrom(after, memo)) {
        if (n.from === st.to) next.push({ state: after, before: steps, st: n });
      }
    }
    layer = next;
  }
  return [...found.values()];
}

const pointName = (a: number) => (a === OFF ? 'off' : String(a + 1));

export function play(state: NardState, st: Step): NardState {
  const legal = legalSteps(state).some(
    (l) => l.from === st.from && l.to === st.to && l.die === st.die,
  );
  if (!legal) throw new Error('That move is not allowed.');
  const s = structuredClone(state);
  applyStep(s, st);
  s.needed--;
  const side = s.turn;
  s.log.push(`${SIDE_NAMES[side]} ${pointName(st.from)}→${pointName(st.to)} (${st.die})`);
  if (s.off[side] === configOf(s).checkers) {
    s.phase = 'over';
    s.winner = side;
    s.mars = configOf(s).mars && s.off[other(side)] === 0;
    s.score[side] += s.mars ? 2 : 1;
    s.needed = 0;
    s.log.push(`${SIDE_NAMES[side]} wins${s.mars ? ' with a mars' : ''}`);
  }
  return s;
}

/** The side that has reached the match's target, or null (always null in an endless match). */
export function matchWinner(s: NardState): Side | null {
  const { target } = configOf(s);
  if (target === 0) return null;
  return s.score[0] >= target ? 0 : s.score[1] >= target ? 1 : null;
}

/** The next game with the same rules: the score carries over until the match is decided. */
export const rematch = (s: NardState): NardState =>
  newGame(matchWinner(s) === null ? s.score : [0, 0], configOf(s));

/** Hand the dice over once the turn's moves are played (or none were possible). */
export function endTurn(state: NardState): NardState {
  if (state.phase !== 'move' || state.needed > 0) throw new Error('Play your dice first.');
  const s = structuredClone(state);
  s.turn = other(s.turn);
  s.phase = 'roll';
  s.remaining = [];
  return s;
}

/** Pips each side still has to travel to bear everything off. */
export function pipCount(s: NardState, side: Side): number {
  let pips = 0;
  for (let i = 0; i < 24; i++) pips += countAt(s.board, side, absPoint(side, i)) * (24 - i);
  return pips;
}
