import { describe, expect, it } from 'vitest';
import { randomDie } from './dice';
import {
  CHECKERS,
  endTurn,
  legalSteps,
  type NardState,
  newGame,
  OFF,
  openingRoll,
  pipCount,
  play,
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
