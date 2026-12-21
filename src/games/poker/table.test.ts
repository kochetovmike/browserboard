import { describe, expect, it } from 'vitest';
import {
  type Action,
  act,
  award,
  computePots,
  legalActions,
  newGame,
  nextHand,
  type PokerConfig,
  potTotal,
  suggestWinners,
  type TableState,
  totalChips,
  validateConfig,
} from './table';

/** Deterministic shuffle source for card tests (MINSTD generator). */
const seeded = (seed: number) => (n: number) => {
  seed = (seed * 48271) % 2147483647;
  return seed % n;
};

const cfg = (n: number, over: Partial<PokerConfig> = {}): PokerConfig => ({
  names: ['Ann', 'Bob', 'Cat', 'Dan', 'Eve', 'Fay', 'Gus', 'Hal'].slice(0, n),
  startingChips: 1000,
  bigBlind: 20,
  rotateButton: true,
  ...over,
});

const run = (s: TableState, ...actions: Action[]) => actions.reduce(act, s);
const chips = (s: TableState) => s.seats.map((p) => p.chips);

describe('setup', () => {
  it('validates the config', () => {
    expect(validateConfig(cfg(1))).toMatch(/2 to 8/);
    expect(validateConfig(cfg(4, { names: ['a', 'b', 'A', 'c'] }))).toMatch(/different/);
    expect(validateConfig(cfg(4, { bigBlind: 15 }))).toMatch(/even/);
    expect(validateConfig(cfg(8))).toBeNull();
  });

  it('player 1 deals hand 1 and the next two players post the blinds', () => {
    const s = newGame(cfg(4));
    expect([s.dealer, s.sb, s.bb]).toEqual([0, 1, 2]);
    expect(chips(s)).toEqual([1000, 990, 980, 1000]);
    expect(s.toAct).toBe(3); // under the gun
    expect(s.currentBet).toBe(20);
  });

  it('heads-up the dealer posts the small blind and acts first preflop, last after', () => {
    let s = newGame(cfg(2));
    expect([s.dealer, s.sb, s.bb, s.toAct]).toEqual([0, 0, 1, 0]);
    s = run(s, { type: 'call' }, { type: 'check' });
    expect(s.street).toBe('flop');
    expect(s.toAct).toBe(1);
  });
});

describe('betting', () => {
  it('gives the big blind the option when everyone limps', () => {
    let s = newGame(cfg(3)); // D=0 SB=1 BB=2, UTG = dealer
    s = run(s, { type: 'call' }, { type: 'call' });
    expect(s.toAct).toBe(2);
    expect(legalActions(s)?.canCheck).toBe(true);
    expect(legalActions(s)?.canRaise).toBe(true);
    s = act(s, { type: 'check' });
    expect(s.street).toBe('flop');
    expect(s.toAct).toBe(1); // first live seat left of the dealer
  });

  it('enforces the minimum raise and tracks the last raise size', () => {
    let s = newGame(cfg(3));
    expect(legalActions(s)).toMatchObject({ minTo: 40, maxTo: 1000 });
    expect(() => act(s, { type: 'raise', to: 30 })).toThrow();
    s = act(s, { type: 'raise', to: 70 }); // raise by 50
    expect(legalActions(s)).toMatchObject({ toCall: 60, minTo: 120 });
  });

  it('ends the hand when everyone folds to one player', () => {
    let s = newGame(cfg(3));
    s = run(s, { type: 'raise', to: 60 }, { type: 'fold' }, { type: 'fold' });
    expect(s.phase).toBe('handOver');
    expect(chips(s)).toEqual([1030, 990, 980]);
    expect(s.results).toEqual([{ seat: 0, amount: 90, pot: 0, uncalled: false }]);
  });

  it('plays all four streets to a showdown', () => {
    let s = newGame(cfg(2));
    s = run(s, { type: 'call' }, { type: 'check' }); // preflop
    for (const street of ['flop', 'turn', 'river']) {
      expect(s.street).toBe(street);
      s = run(s, { type: 'check' }, { type: 'check' });
    }
    expect(s.phase).toBe('showdown');
    expect(s.pots).toEqual([{ amount: 40, eligible: [0, 1] }]);
    s = award(s, [[1]]);
    expect(chips(s)).toEqual([980, 1020]);
  });

  it('a short all-in does not reopen the raise for players who already acted', () => {
    let s = newGame(cfg(3, { names: ['Ann', 'Bob', 'Cat'] }));
    // Give Cat (BB) a short stack.
    s = { ...s, seats: s.seats.map((p, i) => (i === 2 ? { ...p, chips: 80 - 20 } : p)) };
    s = run(s, { type: 'raise', to: 60 }, { type: 'call' }); // Ann raises, Bob calls
    s = act(s, { type: 'allIn' }); // Cat all-in to 80: a raise of 20, short of 40
    expect(s.toAct).toBe(0);
    expect(legalActions(s)).toMatchObject({ toCall: 20, canRaise: false });
  });

  it('skips betting and goes to showdown once all but one are all-in', () => {
    let s = newGame(cfg(3));
    s = run(s, { type: 'allIn' }, { type: 'fold' }, { type: 'call' });
    expect(s.phase).toBe('showdown');
    expect(s.street).toBe('river');
  });
});

describe('pots', () => {
  it('builds side pots from different all-in amounts', () => {
    const seat = (committed: number, folded = false) => ({
      name: '',
      chips: 0,
      bet: 0,
      committed,
      folded,
      allIn: false,
      out: false,
      acted: false,
    });
    expect(computePots([seat(100), seat(300), seat(300), seat(50, true)])).toEqual([
      { amount: 350, eligible: [0, 1, 2] },
      { amount: 400, eligible: [1, 2] },
    ]);
  });

  it('awards main and side pots and returns an uncalled excess', () => {
    let s = newGame(cfg(3, { startingChips: 1000 }));
    s = {
      ...s,
      seats: s.seats.map((p, i) => (i === 0 ? { ...p, chips: 200 } : p)),
    };
    const before = totalChips(s);
    // Ann (D, 200) all-in, Bob (SB) shoves 1000, Cat (BB) calls with 1000.
    s = run(s, { type: 'allIn' }, { type: 'allIn' }, { type: 'allIn' });
    expect(s.phase).toBe('showdown');
    expect(s.pots).toEqual([
      { amount: 600, eligible: [0, 1, 2] },
      { amount: 1600, eligible: [1, 2] },
    ]);
    s = award(s, [[0], [2]]);
    expect(chips(s)).toEqual([600, 0, 1600]);
    expect(totalChips(s)).toBe(before);
    expect(s.seats[1].out).toBe(true);
  });

  it('splits an even pot equally', () => {
    let s = newGame(cfg(3, { bigBlind: 2 })); // blinds 1/2
    s = run(s, { type: 'fold' }, { type: 'call' }, { type: 'check' }); // pot 4
    s = run(s, { type: 'raise', to: 3 }, { type: 'call' }); // pot 10
    s = run(s, ...Array<Action>(4).fill({ type: 'check' }));
    expect(s.pots[0].amount).toBe(10);
    const split = award(s, [[1, 2]]);
    expect(split.results.map((r) => r.amount)).toEqual([5, 5]);
  });

  it('gives an odd split chip to the first winner left of the dealer', () => {
    let s = newGame(cfg(3, { bigBlind: 2 }));
    // Ann calls 2, Bob (SB) folds after posting 1, Cat checks: pot 5.
    s = run(s, { type: 'call' }, { type: 'fold' }, { type: 'check' });
    s = run(s, ...Array<Action>(6).fill({ type: 'check' }));
    expect(s.pots).toEqual([{ amount: 5, eligible: [0, 2] }]);
    s = award(s, [[0, 2]]);
    // Left of dealer (seat 0) comes seat 1, then 2, then 0: Cat gets the odd chip.
    expect(s.results).toEqual([
      { seat: 2, amount: 3, pot: 0, uncalled: false },
      { seat: 0, amount: 2, pot: 0, uncalled: false },
    ]);
  });

  it('rejects a winner who is not in the pot', () => {
    let s = newGame(cfg(3));
    s = run(s, { type: 'fold' }, { type: 'call' }, { type: 'check' });
    s = run(s, ...Array<Action>(6).fill({ type: 'check' }));
    expect(() => award(s, [[0]])).toThrow();
    expect(() => award(s, [[]])).toThrow();
  });
});

describe('hands and the button', () => {
  it('rotates the button clockwise and skips busted players', () => {
    let s = newGame(cfg(4));
    s = run(s, { type: 'fold' }, { type: 'fold' }, { type: 'fold' });
    s = nextHand(s);
    expect([s.dealer, s.sb, s.bb]).toEqual([1, 2, 3]);
    s = run(s, { type: 'fold' }, { type: 'fold' }, { type: 'fold' });
    s = { ...s, seats: s.seats.map((p, i) => (i === 3 ? { ...p, out: true } : p)) };
    s = nextHand(s);
    expect([s.dealer, s.sb, s.bb]).toEqual([2, 0, 1]);
  });

  it('keeps player 1 on the button when rotation is off', () => {
    let s = newGame(cfg(3, { rotateButton: false }));
    s = run(s, { type: 'fold' }, { type: 'fold' });
    s = nextHand(s);
    expect([s.dealer, s.sb, s.bb]).toEqual([0, 1, 2]);
  });

  it('ends the game when one player has every chip', () => {
    let s = newGame(cfg(2, { startingChips: 100 }));
    s = run(s, { type: 'allIn' }, { type: 'call' });
    expect(s.phase).toBe('showdown');
    s = award(s, [[0]]);
    expect(s.phase).toBe('gameOver');
    expect(chips(s)).toEqual([200, 0]);
  });

  it('never mutates the state it is given', () => {
    const s = newGame(cfg(3));
    const snapshot = JSON.stringify(s);
    act(s, { type: 'raise', to: 100 });
    expect(JSON.stringify(s)).toBe(snapshot);
  });
});

describe('app-dealt cards', () => {
  const dealt = (n: number, seed = 1) => newGame(cfg(n, { dealCards: true }), seeded(seed));

  it('deals no cards unless asked', () => {
    expect(newGame(cfg(3)).cards).toBeUndefined();
  });

  it('deals two hole cards to each player from a 6-deck shoe', () => {
    const s = dealt(4);
    const c = s.cards;
    expect(c?.hole.every((h) => h?.length === 2)).toBe(true);
    expect(c?.board).toEqual([]);
    expect(c?.shoe).toHaveLength(312 - 8);
    expect(s.log).toContain('A fresh 6-deck shoe is shuffled');
  });

  it('keeps every card accounted for through a run-out', () => {
    let s = dealt(3);
    // Ann (dealer) folds, Bob (SB) shoves, Cat calls: someone may bust.
    s = run(s, { type: 'fold' }, { type: 'allIn' }, { type: 'call' });
    expect(s.phase).toBe('showdown');
    const c = s.cards;
    // 6 hole + 3 burns + 5 board.
    expect(c?.board).toHaveLength(5);
    expect(c?.shoe).toHaveLength(312 - 6 - 3 - 5);
  });

  it('burns and deals the flop, turn and river as the betting closes', () => {
    let s = dealt(2);
    s = run(s, { type: 'call' }, { type: 'check' });
    expect(s.street).toBe('flop');
    expect(s.cards?.board).toHaveLength(3);
    expect(s.cards?.shoe).toHaveLength(312 - 4 - 4);
    expect(s.log.at(-1)).toMatch(/^Flop: \S+ \S+ \S+$/);
    s = run(s, { type: 'check' }, { type: 'check' });
    expect(s.cards?.board).toHaveLength(4);
    s = run(s, { type: 'check' }, { type: 'check' });
    expect(s.cards?.board).toHaveLength(5);
    s = run(s, { type: 'check' }, { type: 'check' });
    expect(s.phase).toBe('showdown');
    expect(s.log.filter((l) => / shows /.test(l))).toHaveLength(2);
  });

  it('runs out the whole board when everyone is all-in preflop', () => {
    const s = run(dealt(2), { type: 'allIn' }, { type: 'call' });
    expect(s.phase).toBe('showdown');
    expect(s.cards?.board).toHaveLength(5);
    expect(s.log).toContain('No more betting: the board runs out');
  });

  it('suggests the best hand per pot, splitting ties', () => {
    let s = run(dealt(2), { type: 'allIn' }, { type: 'call' });
    const st = structuredClone(s);
    if (!st.cards) throw new Error('no cards');
    // Rig the cards: Ann (seat 0) holds aces, Bob kings; board of rags.
    st.cards.hole = [
      [12, 25],
      [11, 24],
    ];
    st.cards.board = [0, 15, 30, 39, 8]; // 2♠ 4♥ 6♦ 2♣ 10♠
    expect(suggestWinners(st)).toEqual([[0]]);
    // Both play the board: a royal flush on the table.
    st.cards.board = [8, 9, 10, 11, 12];
    expect(suggestWinners(st)).toEqual([[0, 1]]);
    s = award(st, suggestWinners(st) ?? []);
    expect(totalChips(s)).toBe(2000);
    expect(potTotal(s)).toBe(0);
  });

  it('gives each side pot to the best hand still eligible for it', () => {
    let s = newGame(cfg(3, { dealCards: true }), seeded(3));
    s = { ...s, seats: s.seats.map((p, i) => (i === 0 ? { ...p, chips: 100 } : p)) };
    // Ann shoves 100, Bob and Cat call; on the flop Bob bets 100 more and Cat calls.
    s = run(s, { type: 'allIn' }, { type: 'call' }, { type: 'call' });
    s = run(s, { type: 'raise', to: 100 }, { type: 'call' });
    while (s.phase === 'betting') s = act(s, { type: 'check' });
    expect(s.pots.map((p) => p.eligible)).toEqual([
      [0, 1, 2],
      [1, 2],
    ]);
    const st = structuredClone(s);
    if (!st.cards) throw new Error('no cards');
    st.cards.board = [0, 15, 30, 45, 8]; // 2♠ 4♥ 6♦ 8♣ 10♠
    st.cards.hole = [
      [12, 25], // Ann: aces, best overall
      [11, 24], // Bob: kings, best of the side pot
      [3, 16], // Cat: fives
    ];
    expect(suggestWinners(st)).toEqual([[0], [1]]);
  });

  it('draws the same cards again after an undo (no re-shuffle on replay)', () => {
    const s = run(dealt(2), { type: 'call' });
    const a = act(s, { type: 'check' });
    const b = act(s, { type: 'check' });
    expect(a.cards?.board).toEqual(b.cards?.board);
  });

  it('reshuffles once the shoe passes the cut card', () => {
    let s = dealt(8, 7);
    let shuffles = 0;
    for (let hand = 0; hand < 30 && s.phase !== 'gameOver'; hand++) {
      if (s.log.includes('A fresh 6-deck shoe is shuffled')) shuffles++;
      while (s.phase === 'betting') {
        const la = legalActions(s);
        s = act(s, la?.canCheck ? { type: 'check' } : { type: 'call' });
      }
      if (s.phase === 'showdown') s = award(s, suggestWinners(s) ?? []);
      expect(totalChips(s)).toBe(8000);
      if (s.phase === 'handOver') s = nextHand(s, seeded(hand + 11));
      expect(s.cards?.shoe.length ?? 0).toBeGreaterThan(0);
    }
    expect(shuffles).toBeGreaterThan(1);
  });
});
