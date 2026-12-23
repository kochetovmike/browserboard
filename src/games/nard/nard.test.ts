import { describe, expect, it } from 'vitest';
import { randomDie } from './dice';
import {
  CHECKER_OPTIONS,
  CHECKERS,
  DEFAULT_CONFIG,
  endTurn,
  legalRoutes,
  legalSteps,
  matchWinner,
  type NardConfig,
  type NardState,
  newGame,
  normalizeConfig,
  OFF,
  openingRoll,
  pipCount,
  play,
  rematch,
  roll,
  type Step,
} from './nard';

/** A game where White has won the opening throw and is about to roll. */
const whiteToRoll = () => openingRoll(newGame(), 5, 2);

/** A position from a board map {point: signed count}, side `turn` to roll. */
function position(cells: Record<number, number>, turn: 0 | 1 = 0, off: [number, number] = [0, 0]) {
  const s: NardState = { ...newGame(), phase: 'roll', turn, off };
  s.board = Array<number>(24).fill(0);
  for (const [p, n] of Object.entries(cells)) s.board[Number(p)] = n;
  return s;
}

const tos = (steps: Step[]) => [...new Set(steps.map((s) => `${s.from}>${s.to}`))].sort();
const total = (s: NardState) => s.board.reduce((n, c) => n + Math.abs(c), 0) + s.off[0] + s.off[1];

describe('dice', () => {
  it('rejects biased bytes and maps the rest uniformly onto 1..6', () => {
    const bytes = [255, 252, 0, 5, 251];
    let k = 0;
    const fake = (b: Uint8Array<ArrayBuffer>) => {
      b[0] = bytes[k++];
    };
    expect([randomDie(fake), randomDie(fake), randomDie(fake)]).toEqual([1, 6, 6]);
    expect(k).toBe(5);
  });

  it('every face comes up about 1/6 of the time', () => {
    const counts = [0, 0, 0, 0, 0, 0];
    const n = 60000;
    for (let i = 0; i < n; i++) counts[randomDie() - 1]++;
    for (const c of counts) expect(Math.abs(c - n / 6)).toBeLessThan(n * 0.01);
  });
});

describe('opening and turns', () => {
  it('re-throws ties and lets the higher die start', () => {
    let s = openingRoll(newGame(), 3, 3);
    expect(s.phase).toBe('opening');
    s = openingRoll(s, 2, 6);
    expect(s.phase).toBe('roll');
    expect(s.turn).toBe(1);
  });

  it('allows only one checker off the head per turn', () => {
    const s = roll(whiteToRoll(), 5, 2);
    expect(tos(legalSteps(s))).toEqual(['0>2', '0>5']);
    const after = play(s, { from: 0, to: 5, die: 5 });
    // The head is used up: only the moved checker can play the 2.
    expect(tos(legalSteps(after))).toEqual(['5>7']);
  });

  it('lets two checkers leave the head on a first-turn 6-6', () => {
    let s = roll(whiteToRoll(), 6, 6);
    // 6+6 from the head would land on Black's head, so only two sixes are playable.
    expect(s.needed).toBe(2);
    s = play(s, { from: 0, to: 6, die: 6 });
    expect(tos(legalSteps(s))).toEqual(['0>6']);
    s = play(s, { from: 0, to: 6, die: 6 });
    expect(s.needed).toBe(0);
    expect(s.board[6]).toBe(2);
  });

  it('keeps the one-checker head rule for other first-turn doubles', () => {
    const s = roll(whiteToRoll(), 5, 5);
    expect(s.headLimit).toBe(1);
  });

  it('cannot land on a point the opponent holds', () => {
    const s = roll(position({ 0: 14, 4: 1, 12: -14, 9: -1 }), 5, 5);
    for (const st of legalSteps(s)) expect(st.to).not.toBe(9);
  });

  it('hands the dice to the other side only after the dice are played', () => {
    let s = roll(whiteToRoll(), 5, 2);
    expect(() => endTurn(s)).toThrow();
    s = play(s, { from: 0, to: 5, die: 5 });
    s = play(s, { from: 5, to: 7, die: 2 });
    s = endTurn(s);
    expect([s.turn, s.phase]).toEqual([1, 'roll']);
    expect(total(s)).toBe(2 * CHECKERS);
  });

  it('passes when no die can be played', () => {
    // White's only checker off the head faces Black on both targets; the head is used up
    // for this turn only after a move, so block the head targets too.
    const s = roll(position({ 0: 15, 5: -1, 3: -1, 12: -13 }), 5, 3);
    expect(s.needed).toBe(0);
    expect(legalSteps(s)).toEqual([]);
    expect(endTurn(s).turn).toBe(1);
  });
});

describe('use-most-dice rules', () => {
  it('rejects a move that would leave the other die unplayable', () => {
    // White: 2 and 10 (the rest stuck on 23, not all home). Black holds 9 and 16.
    // 2→3 with the 1 leaves no 6 (3→9 and 10→16 are held), so it is not allowed.
    const s = roll(position({ 2: 1, 10: 1, 23: 13, 9: -1, 16: -1, 12: -13 }), 6, 1);
    expect(s.needed).toBe(2);
    expect(tos(legalSteps(s))).toEqual(['10>11', '2>8']);
  });

  it('plays the larger die when only one of them can be used', () => {
    // A lone White checker on 10; Black holds 13..15 so 10+3+... combinations are blocked.
    const s = roll(position({ 10: 1, 13: -1, 15: -1, 16: -1, 12: -12, 23: 14 }), 4, 2);
    // 10+2=12 is Black's head; 10+4=14 is open but then 14+2=16 is held.
    expect(s.needed).toBe(1);
    expect(legalSteps(s).map((st) => st.die)).toEqual([4]);
  });
});

describe('moving one checker by several dice', () => {
  const from = (s: NardState, p: number) =>
    legalRoutes(s, p)
      .map((r) => r.to)
      .sort((a, b) => a - b);

  it('offers the sum of two dice next to each single die', () => {
    const s = roll(whiteToRoll(), 3, 4);
    expect(from(s, 0)).toEqual([3, 4, 7]);
    const sum = legalRoutes(s, 0).find((r) => r.to === 7);
    const end = sum?.steps.reduce(play, s);
    expect([end?.board[7], end?.board[0], end?.needed]).toEqual([1, 14, 0]);
  });

  it("offers Black's opening 5-1 as one move of six, from 13 to 19", () => {
    const s = roll(openingRoll(newGame(), 3, 5), 5, 1);
    expect(from(s, 12)).toEqual([13, 17, 18]);
  });

  it('offers one to four steps for a double', () => {
    const s = roll(position({ 1: 1, 23: 14, 12: -15 }), 5, 5);
    expect(from(s, 1)).toEqual([6, 11, 16, 21]);
    expect(legalRoutes(s, 1).find((r) => r.to === 21)?.steps).toHaveLength(4);
  });

  it('goes round a held point if one order is open, and not at all if both are held', () => {
    const one = roll(position({ 1: 1, 23: 14, 4: -1, 12: -14 }), 3, 4);
    expect(
      legalRoutes(one, 1)
        .find((r) => r.to === 8)
        ?.steps.map((st) => st.die),
    ).toEqual([4, 3]);
    const both = roll(position({ 1: 1, 23: 14, 4: -1, 5: -1, 12: -13 }), 3, 4);
    expect(from(both, 1)).toEqual([]);
  });

  it('stops a double at the first held point', () => {
    const s = roll(position({ 1: 1, 23: 14, 16: -1, 12: -14 }), 5, 5);
    expect(from(s, 1)).toEqual([6, 11]);
  });

  it('bears off with the fewest and smallest dice', () => {
    const s = roll(position({ 21: 1, 23: 2, 12: -15 }, 0, [12, 0]), 6, 3);
    const off = legalRoutes(s, 21).find((r) => r.to === OFF);
    expect(off?.steps.map((st) => st.die)).toEqual([3]);
  });

  it.each([7, 8])('only offers routes that can be played (random game %i)', (start) => {
    let seed = start;
    const die = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return 1 + (Math.floor(seed / 65536) % 6);
    };
    let s = whiteToRoll();
    while (s.phase !== 'over') {
      s = roll(s, die(), die());
      while (s.phase === 'move' && s.needed > 0) {
        const sources = [...new Set(legalSteps(s).map((st) => st.from))];
        const routes = sources.flatMap((p) => legalRoutes(s, p));
        const singles = routes.filter((r) => r.steps.length === 1);
        expect(tos(singles.map((r) => r.steps[0]))).toEqual(tos(legalSteps(s)));
        for (const r of routes) r.steps.reduce(play, s);
        s = routes[die() % routes.length].steps.reduce(play, s);
      }
      if (s.phase === 'move') s = endTurn(s);
    }
    expect(total(s)).toBe(2 * CHECKERS);
  });
});

describe('blocks', () => {
  it('forbids six in a row with no enemy checker beyond it', () => {
    // White holds 13..17 (two on 17); filling 18 would trap all of Black on its head.
    const s = roll(position({ 13: 1, 14: 1, 15: 1, 16: 1, 17: 2, 0: 9, 12: -15 }), 1, 1);
    const steps = legalSteps(s);
    expect(steps.some((st) => st.from === 13)).toBe(true);
    for (const st of steps) expect(st.to).not.toBe(18);
  });

  it('allows six in a row once an enemy checker is past it', () => {
    // Black's lead checker is on point 20 (its path index 8), beyond White's 13..18.
    const s = roll(
      position({ 13: 1, 14: 1, 15: 1, 16: 1, 17: 1, 12: 2, 0: 8, 20: -1, 21: -14 }),
      1,
      2,
    );
    expect(legalSteps(s).some((st) => st.to === 18)).toBe(true);
  });
});

describe('bearing off', () => {
  it('needs every checker home first', () => {
    const s = roll(position({ 20: 14, 17: 1, 12: -15 }), 4, 3);
    expect(legalSteps(s).some((st) => st.to === OFF)).toBe(false);
  });

  it('bears off with an exact die, or a larger one from the rearmost point only', () => {
    const s = roll(position({ 20: 2, 22: 13, 12: -15 }), 6, 2);
    // The 6 bears off only the rearmost checker (point 20); point 22 needs exactly the 2.
    expect(tos(legalSteps(s))).toEqual([`20>${OFF}`, '20>22', `22>${OFF}`]);
  });

  it('ends the game and scores a mars when the loser has borne off none', () => {
    let s = roll(position({ 23: 1, 12: -15 }, 0, [14, 0]), 1, 3);
    s = play(s, { from: 23, to: OFF, die: 3 });
    expect([s.phase, s.winner, s.mars, s.score]).toEqual(['over', 0, true, [2, 0]]);
    s = roll(position({ 23: 1, 11: -1 }, 0, [14, 14]), 1, 3);
    s = play(s, { from: 23, to: OFF, die: 3 });
    expect([s.mars, s.score]).toEqual([false, [1, 0]]);
  });
});

it('counts pips', () => {
  expect(pipCount(newGame(), 0)).toBe(15 * 24);
  expect(pipCount(newGame(), 1)).toBe(15 * 24);
});

it('never mutates the state it is given', () => {
  const s = roll(whiteToRoll(), 5, 2);
  const snap = JSON.stringify(s);
  play(s, { from: 0, to: 5, die: 5 });
  legalSteps(s);
  expect(JSON.stringify(s)).toBe(snap);
});

describe('options', () => {
  const withRules = (s: NardState, over: Partial<NardConfig>): NardState => ({
    ...s,
    config: { ...DEFAULT_CONFIG, ...over },
  });

  it.each(CHECKER_OPTIONS)('plays a whole game with %i checkers a side', (checkers) => {
    let seed = 40 + checkers;
    const next = () => {
      seed = (seed * 48271) % 2147483647;
      return seed;
    };
    const die = () => 1 + (next() % 6);
    let s = openingRoll(newGame([0, 0], { ...DEFAULT_CONFIG, checkers }), 5, 2);
    while (s.phase !== 'over') {
      s = roll(s, die(), die());
      while (s.phase === 'move' && s.needed > 0) {
        const steps = legalSteps(s);
        s = play(s, steps[next() % steps.length]);
      }
      if (s.phase === 'move') s = endTurn(s);
      expect(total(s)).toBe(2 * checkers);
    }
    expect(s.off[s.winner as 0 | 1]).toBe(checkers);
  });

  it('can switch off the first-roll exception', () => {
    const s = openingRoll(newGame([0, 0], { ...DEFAULT_CONFIG, headDoubles: false }), 5, 2);
    expect([roll(s, 6, 6).headLimit, roll(s, 6, 6).needed]).toEqual([1, 1]);
  });

  it('can allow a wall of six', () => {
    const wall = position({ 13: 1, 14: 1, 15: 1, 16: 1, 17: 2, 0: 9, 12: -15 });
    const reaches = (s: NardState) => legalSteps(roll(s, 1, 1)).some((st) => st.to === 18);
    expect(reaches(wall)).toBe(false);
    expect(reaches(withRules(wall, { block: false }))).toBe(true);
  });

  it('can count a mars as an ordinary win', () => {
    const s = roll(withRules(position({ 23: 1, 12: -15 }, 0, [14, 0]), { mars: false }), 1, 3);
    const end = play(s, { from: 23, to: OFF, die: 3 });
    expect([end.mars, end.score]).toEqual([false, [1, 0]]);
  });

  it('carries the score over until the match is won', () => {
    const before = withRules(position({ 23: 1, 12: -15 }, 0, [14, 0]), { target: 3 });
    const win = (score: [number, number]) =>
      play(roll({ ...before, score }, 1, 3), { from: 23, to: OFF, die: 3 });
    const first = win([0, 1]);
    expect(matchWinner(first)).toBeNull();
    expect([rematch(first).score, rematch(first).config?.target]).toEqual([[2, 1], 3]);
    const last = win([1, 2]);
    expect(matchWinner(last)).toBe(0);
    expect(rematch(last).score).toEqual([0, 0]);
  });

  it('reads old saves and damaged options as the default rules', () => {
    const { config: _, ...old } = whiteToRoll();
    expect(roll(old, 6, 6).headLimit).toBe(2);
    expect(normalizeConfig(null)).toEqual(DEFAULT_CONFIG);
    expect(normalizeConfig({ checkers: 99, target: 5, block: false })).toEqual({
      ...DEFAULT_CONFIG,
      target: 5,
      block: false,
    });
  });
});
