import { describe, expect, it } from 'vitest';
import { AI_NAMES, chooseAction, winChance } from './ai';
import { bestHand, newShoe, score7 } from './cards';
import {
  act,
  award,
  legalActions,
  newGame,
  nextHand,
  type PokerConfig,
  suggestWinners,
  type TableState,
  totalChips,
  validateConfig,
} from './table';

const seeded = (seed: number) => () => {
  seed = (seed * 48271) % 2147483647;
  return seed / 2147483647;
};
const seededInt = (seed: number) => {
  const r = seeded(seed);
  return (n: number) => Math.floor(r() * n);
};

const cfg = (ai: (number | null)[], over: Partial<PokerConfig> = {}): PokerConfig => ({
  names: ['Me', ...AI_NAMES].slice(0, ai.length),
  startingChips: 1000,
  bigBlind: 20,
  rotateButton: true,
  dealCards: true,
  ai,
  ...over,
});

describe('score7', () => {
  it('matches the full evaluator on random 5, 6 and 7 card hands', () => {
    const rand = seededInt(5);
    for (let n = 0; n < 4000; n++) {
      const shoe = newShoe(6, rand);
      const cards = shoe.slice(0, 5 + (n % 3));
      expect(score7(cards)).toBe(bestHand(cards).score);
    }
  });
});

describe('winChance', () => {
  it('rates aces far above seven-deuce and falls with more opponents', () => {
    const aces = winChance([12, 25], [], 1, 2000, seeded(1));
    const junk = winChance([5, 13], [], 1, 2000, seeded(1));
    expect(aces).toBeGreaterThan(0.78);
    expect(junk).toBeLessThan(0.4);
    expect(winChance([12, 25], [], 6, 1000, seeded(2))).toBeLessThan(aces);
  });

  it('is near certain with the nuts on the river', () => {
    // Royal flush in spades on the board's help: A♠ K♠ with Q♠ J♠ 10♠.
    expect(winChance([12, 11], [10, 9, 8, 0, 14], 3, 200, seeded(3))).toBeGreaterThan(0.99);
  });
});

describe('config', () => {
  it('needs Show cards and at least one human', () => {
    expect(validateConfig(cfg([null, 3]))).toBeNull();
    expect(validateConfig(cfg([null, 3], { dealCards: false }))).toMatch(/Show cards/);
    expect(validateConfig(cfg([2, 3]))).toMatch(/human/);
    expect(validateConfig(cfg([null, 7]))).toMatch(/1 to 5/);
  });

  it('has twenty different names', () => {
    expect(new Set(AI_NAMES).size).toBe(20);
  });
});

describe('chooseAction', () => {
  it('always returns a legal action and keeps the chips whole over many hands', () => {
    for (const level of [1, 3, 5]) {
      let s: TableState = newGame(cfg([null, level, level, level, level, level]), seededInt(level));
      const rand = seeded(level * 7);
      for (let step = 0; step < 3000 && s.phase !== 'gameOver'; step++) {
        if (s.phase === 'betting') {
          // The "human" seat plays like a level-3 computer too.
          s = act(s, chooseAction(s, s.toAct === 0 ? 3 : level, rand));
        } else if (s.phase === 'showdown') {
          s = award(s, suggestWinners(s) ?? []);
        } else {
          s = nextHand(s, seededInt(step));
        }
        expect(totalChips(s)).toBe(6000);
      }
    }
  });

  it('never folds when it can check, and raises with the nuts', () => {
    let s = newGame(cfg([null, 5]), seededInt(9));
    // Heads-up: the dealer (seat 0) calls; the computer in the big blind can check.
    s = act(s, { type: 'call' });
    const la = legalActions(s);
    expect(la?.canCheck).toBe(true);
    for (let k = 0; k < 20; k++) expect(chooseAction(s, 1, seeded(k)).type).not.toBe('fold');

    const nuts = structuredClone(s);
    if (!nuts.cards) throw new Error('no cards');
    nuts.cards.hole[1] = [12, 25];
    const raises = Array.from({ length: 20 }, (_, k) => chooseAction(nuts, 5, seeded(k + 100)));
    expect(raises.filter((a) => a.type === 'raise').length).toBeGreaterThan(14);
  });

  it('folds junk to a big bet at level 5', () => {
    let s = newGame(cfg([null, 5]), seededInt(4));
    s = act(s, { type: 'raise', to: 600 });
    const st = structuredClone(s);
    if (!st.cards) throw new Error('no cards');
    st.cards.hole[1] = [5, 13]; // 7♠ 2♥
    const folds = Array.from({ length: 20 }, (_, k) => chooseAction(st, 5, seeded(k + 1)));
    expect(folds.filter((a) => a.type === 'fold').length).toBeGreaterThan(15);
  });

  it('decides quickly', () => {
    const s = newGame(cfg([null, 5, 5, 5, 5, 5, 5, 5]), seededInt(2));
    const t0 = performance.now();
    for (let k = 0; k < 20; k++) chooseAction(s, 5);
    expect((performance.now() - t0) / 20).toBeLessThan(25);
  });
});
