/**
 * Texas Hold'em chip tracker for a table that has a physical deck but no chips.
 * The app runs the betting (blinds, turn order, min-raise, all-ins, side pots) and the
 * players tell it who won each pot at showdown.
 *
 * Optionally (`config.dealCards`) the app also deals the cards from a 6-deck shoe kept in
 * the state, so a table without a deck can play: hole cards are private (the UI reveals
 * them on request), the board is public, and showdown winners are suggested.
 *
 * Pure and DOM-free. Every exported operation returns a new state and never mutates
 * its input, so the UI can keep a history stack for undo.
 */

import {
  bestHand,
  CUT_CARD,
  cardName,
  cryptoRandInt,
  DECKS,
  type HandValue,
  newShoe,
} from './cards';

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 8;
export const CHIP_OPTIONS = [100, 200, 500, 1000, 2000, 5000, 10000];
export const BIG_BLIND_OPTIONS = [2, 4, 10, 20, 40, 50, 100, 200, 500, 1000];
export const DEFAULT_CHIPS = 1000;
export const DEFAULT_BIG_BLIND = 20;

export type Street = 'preflop' | 'flop' | 'turn' | 'river';
export type Phase = 'betting' | 'showdown' | 'handOver' | 'gameOver';

export interface PokerConfig {
  names: string[];
  startingChips: number;
  /** Must be even: the small blind is always half of it. */
  bigBlind: number;
  /** Move the button one seat clockwise after each hand. Player 1 deals the first hand. */
  rotateButton: boolean;
  /** Deal the cards in the app (no physical deck needed). Missing in older saves. */
  dealCards?: boolean;
  /** Per seat: the computer's level (1–5) or null for a human. Missing = all human. */
  ai?: (number | null)[];
}

/** Cards when the app deals them. Hole cards are secret: only the UI's reveal shows them. */
export interface DealtCards {
  /** Undealt cards; the end of the array is the top of the shoe. */
  shoe: number[];
  /** Two cards per seat dealt into this hand, null for busted seats. */
  hole: (number[] | null)[];
  /** Community cards dealt so far (0, 3, 4 or 5). */
  board: number[];
}

export interface Seat {
  name: string;
  /** Chips in front of the player, not yet bet. */
  chips: number;
  /** Chips bet on the current street. */
  bet: number;
  /** Chips put into the pot this hand, current street included. */
  committed: number;
  folded: boolean;
  allIn: boolean;
  /** Busted: no chips left, no longer dealt in. */
  out: boolean;
  /** Acted since the last full raise on this street. */
  acted: boolean;
}

export interface Pot {
  amount: number;
  /** Seats that can win this pot. */
  eligible: number[];
}

export interface Award {
  seat: number;
  amount: number;
  /** Index into `pots`; 0 is the main pot. */
  pot: number;
  /** An uncalled bet handed back, not a win. */
  uncalled: boolean;
}

export interface TableState {
  config: PokerConfig;
  /** 1-based hand number. */
  hand: number;
  dealer: number;
  sb: number;
  bb: number;
  seats: Seat[];
  street: Street;
  phase: Phase;
  /** Seat to act, or -1 outside betting. */
  toAct: number;
  /** Highest bet on this street that must be called. */
  currentBet: number;
  /** Size of the last full raise on this street; the next raise must be at least this. */
  minRaise: number;
  /** Pots to award, filled at showdown. */
  pots: Pot[];
  /** What each seat won, filled when a hand ends. */
  results: Award[];
  /** Human-readable events of the current hand. */
  log: string[];
  /** Present only when `config.dealCards` is on. */
  cards?: DealtCards;
}

/** Source of uniform integers in [0, n): crypto by default, seeded in tests. */
export type RandInt = (n: number) => number;

export type Action =
  | { type: 'fold' }
  | { type: 'check' }
  | { type: 'call' }
  /** Bet or raise so the player's total bet on this street becomes `to`. */
  | { type: 'raise'; to: number }
  | { type: 'allIn' };

export interface LegalActions {
  seat: number;
  /** Chips needed to call (already capped at the player's stack). 0 means check is possible. */
  toCall: number;
  canCheck: boolean;
  canRaise: boolean;
  /** Raise bounds, as a total street bet. `minTo` may be below a full raise when it is all-in. */
  minTo: number;
  maxTo: number;
}

const STREETS: Street[] = ['preflop', 'flop', 'turn', 'river'];

const inHand = (p: Seat) => !p.out && !p.folded;
const canAct = (p: Seat) => inHand(p) && !p.allIn;

function nextSeat(s: TableState, from: number, pred: (i: number) => boolean): number {
  const n = s.seats.length;
  for (let k = 1; k <= n; k++) {
    const j = (((from + k) % n) + n) % n;
    if (pred(j)) return j;
  }
  return -1;
}

const othersCanAct = (s: TableState, i: number) => s.seats.some((q, j) => j !== i && canAct(q));

/**
 * The street bet seat `i` has to match. When nobody else can still act, a player only
 * needs to match the all-in amounts in front of them, not a nominal big blind.
 */
function callTarget(s: TableState, i: number): number {
  if (othersCanAct(s, i)) return s.currentBet;
  let max = 0;
  s.seats.forEach((q, j) => {
    if (j !== i && inHand(q)) max = Math.max(max, q.bet);
  });
  return Math.min(s.currentBet, max);
}

function needsToAct(s: TableState, i: number): boolean {
  const p = s.seats[i];
  if (!canAct(p)) return false;
  if (p.bet < callTarget(s, i)) return true;
  return !p.acted && othersCanAct(s, i);
}

export function validateConfig(c: PokerConfig): string | null {
  if (c.names.length < MIN_PLAYERS || c.names.length > MAX_PLAYERS) {
    return `A game needs ${MIN_PLAYERS} to ${MAX_PLAYERS} players.`;
  }
  const names = c.names.map((n) => n.trim().toLowerCase());
  if (names.some((n) => n === '')) return 'Every player needs a nickname.';
  if (new Set(names).size !== names.length) return 'Nicknames must be different.';
  if (!Number.isInteger(c.startingChips) || c.startingChips <= 0) {
    return 'Starting chips must be a positive whole number.';
  }
  if (!Number.isInteger(c.bigBlind) || c.bigBlind < 2 || c.bigBlind % 2 !== 0) {
    return 'The big blind must be an even number of at least 2.';
  }
  if (c.bigBlind > c.startingChips) return 'The big blind cannot exceed the starting chips.';
  if (c.ai?.some((l) => l !== null)) {
    if (c.ai.length !== c.names.length) return 'Every seat needs to be a human or a computer.';
    if (!c.dealCards) return 'Computer players need "Show cards": they cannot see a real deck.';
    if (c.ai.some((l) => l !== null && !(Number.isInteger(l) && l >= 1 && l <= 5))) {
      return 'Computer levels go from 1 to 5.';
    }
    if (c.ai.every((l) => l !== null)) return 'At least one player must be a human.';
  }
  return null;
}

/** Seat everyone, give out the chips and deal hand 1 with player 1 on the button. */
export function newGame(config: PokerConfig, randInt: RandInt = cryptoRandInt): TableState {
  const err = validateConfig(config);
  if (err) throw new Error(err);
  const s: TableState = {
    config: { ...config, names: config.names.map((n) => n.trim()) },
    hand: 0,
    dealer: 0,
    sb: -1,
    bb: -1,
    seats: config.names.map((name) => ({
      name: name.trim(),
      chips: config.startingChips,
      bet: 0,
      committed: 0,
      folded: false,
      allIn: false,
      out: false,
      acted: false,
    })),
    street: 'preflop',
    phase: 'betting',
    toAct: -1,
    currentBet: 0,
    minRaise: config.bigBlind,
    pots: [],
    results: [],
    log: [],
  };
  startHand(s, 0, randInt);
  return s;
}

function post(s: TableState, i: number, amount: number, what: string) {
  const p = s.seats[i];
  const amt = Math.min(amount, p.chips);
  move(p, amt);
  s.log.push(`${p.name} posts the ${what} (${amt})${p.allIn ? ' and is all-in' : ''}`);
}

function move(p: Seat, amt: number) {
  p.chips -= amt;
  p.bet += amt;
  p.committed += amt;
  if (p.chips === 0) p.allIn = true;
}

function startHand(s: TableState, dealer: number, randInt: RandInt) {
  s.hand += 1;
  s.dealer = dealer;
  for (const p of s.seats) {
    p.bet = 0;
    p.committed = 0;
    p.folded = false;
    p.allIn = false;
    p.acted = false;
  }
  s.street = 'preflop';
  s.phase = 'betting';
  s.pots = [];
  s.results = [];
  s.log = [`Hand ${s.hand}: ${s.seats[dealer].name} deals`];
  if (s.config.dealCards) dealHoleCards(s, randInt);

  const alive = (i: number) => !s.seats[i].out;
  const headsUp = s.seats.filter((p) => !p.out).length === 2;
  // Heads-up, the dealer posts the small blind and acts first before the flop.
  s.sb = headsUp ? dealer : nextSeat(s, dealer, alive);
  s.bb = nextSeat(s, s.sb, alive);
  const big = s.config.bigBlind;
  post(s, s.sb, big / 2, 'small blind');
  post(s, s.bb, big, 'big blind');
  s.currentBet = big;
  s.minRaise = big;

  s.toAct = nextSeat(s, s.bb, (i) => needsToAct(s, i));
  if (s.toAct < 0) closeStreet(s);
}

/** Shuffle a new shoe if it is past the cut card, then deal two cards each, from the left of the dealer. */
function dealHoleCards(s: TableState, randInt: RandInt) {
  let shoe = s.cards?.shoe;
  if (!shoe || shoe.length < CUT_CARD) {
    shoe = newShoe(DECKS, randInt);
    s.log.push(`A fresh ${DECKS}-deck shoe is shuffled`);
  }
  const hole: (number[] | null)[] = s.seats.map(() => null);
  const n = s.seats.length;
  for (let round = 0; round < 2; round++) {
    for (let k = 1; k <= n; k++) {
      const i = (s.dealer + k) % n;
      if (s.seats[i].out) continue;
      const row = hole[i] ?? [];
      row.push(shoe.pop() as number);
      hole[i] = row;
    }
  }
  s.cards = { shoe, hole, board: [] };
}

const STREET_TITLE: Record<Street, string> = {
  preflop: 'Preflop',
  flop: 'Flop',
  turn: 'Turn',
  river: 'River',
};

/** Burn one and deal the board up to the given street, logging each street's cards. */
function dealBoardTo(s: TableState, street: Street) {
  const c = s.cards;
  if (!c) return;
  const target = boardCards(street);
  while (c.board.length < target) {
    c.shoe.pop(); // burn
    const count = c.board.length === 0 ? 3 : 1;
    const dealt: number[] = [];
    for (let k = 0; k < count; k++) dealt.push(c.shoe.pop() as number);
    c.board.push(...dealt);
    const which = STREETS[c.board.length === 3 ? 1 : c.board.length === 4 ? 2 : 3];
    s.log.push(`${STREET_TITLE[which]}: ${dealt.map(cardName).join(' ')}`);
  }
}

export function legalActions(s: TableState): LegalActions | null {
  if (s.phase !== 'betting' || s.toAct < 0) return null;
  const i = s.toAct;
  const p = s.seats[i];
  const toCall = Math.min(Math.max(0, callTarget(s, i) - p.bet), p.chips);
  const maxTo = p.bet + p.chips;
  return {
    seat: i,
    toCall,
    canCheck: toCall === 0,
    canRaise: !p.acted && p.chips > toCall && othersCanAct(s, i),
    minTo: Math.min(maxTo, s.currentBet + s.minRaise),
    maxTo,
  };
}

export function act(state: TableState, action: Action): TableState {
  const la = legalActions(state);
  if (!la) throw new Error('Nobody is due to act.');
  const s = structuredClone(state);
  const p = s.seats[la.seat];

  let a = action;
  if (a.type === 'allIn') a = la.canRaise ? { type: 'raise', to: la.maxTo } : { type: 'call' };

  switch (a.type) {
    case 'fold':
      p.folded = true;
      s.log.push(`${p.name} folds`);
      break;
    case 'check':
      if (!la.canCheck) throw new Error(`${p.name} cannot check: ${la.toCall} to call.`);
      s.log.push(`${p.name} checks`);
      break;
    case 'call':
      if (la.canCheck) throw new Error('Nothing to call.');
      move(p, la.toCall);
      s.log.push(`${p.name} calls ${la.toCall}${p.allIn ? ' and is all-in' : ''}`);
      break;
    case 'raise': {
      if (!la.canRaise) throw new Error(`${p.name} cannot raise.`);
      const to = a.to;
      if (!Number.isInteger(to) || to < la.minTo || to > la.maxTo) {
        throw new Error(`Raise must be to between ${la.minTo} and ${la.maxTo}.`);
      }
      const opening = s.currentBet === 0;
      move(p, to - p.bet);
      const raiseBy = to - s.currentBet;
      // A full raise reopens the betting; a short all-in does not.
      if (raiseBy >= s.minRaise) {
        s.minRaise = raiseBy;
        for (const q of s.seats) q.acted = false;
      }
      s.currentBet = to;
      s.log.push(
        `${p.name} ${opening ? 'bets' : 'raises to'} ${to}${p.allIn ? ' and is all-in' : ''}`,
      );
      break;
    }
  }
  p.acted = true;
  advance(s);
  return s;
}

function advance(s: TableState) {
  const live = s.seats.flatMap((p, i) => (inHand(p) ? [i] : []));
  if (live.length === 1) {
    winUncontested(s, live[0]);
    return;
  }
  const next = nextSeat(s, s.toAct, (j) => needsToAct(s, j));
  if (next >= 0) s.toAct = next;
  else closeStreet(s);
}

function closeStreet(s: TableState) {
  for (const p of s.seats) {
    p.bet = 0;
    p.acted = false;
  }
  s.currentBet = 0;
  s.minRaise = s.config.bigBlind;
  s.toAct = -1;

  const able = s.seats.filter(canAct).length;
  if (s.street === 'river' || able <= 1) {
    if (s.street !== 'river') {
      s.log.push(
        s.cards
          ? 'No more betting: the board runs out'
          : 'No more betting: deal the remaining cards',
      );
    }
    s.street = 'river';
    dealBoardTo(s, 'river');
    s.phase = 'showdown';
    s.pots = computePots(s.seats);
    s.log.push('Showdown');
    if (s.cards) {
      s.seats.forEach((p, i) => {
        const h = handOf(s, i);
        const hole = s.cards?.hole[i];
        if (inHand(p) && h && hole) {
          s.log.push(`${p.name} shows ${hole.map(cardName).join(' ')}: ${h.name}`);
        }
      });
    }
    return;
  }
  s.street = STREETS[STREETS.indexOf(s.street) + 1];
  if (s.cards) dealBoardTo(s, s.street);
  else s.log.push(STREET_TITLE[s.street]);
  s.toAct = nextSeat(s, s.dealer, (i) => needsToAct(s, i));
}

/**
 * Split everything committed this hand into a main pot and side pots. A pot only one
 * player can win (an uncalled bet) is still listed; `award` hands it back automatically.
 */
export function computePots(seats: Seat[]): Pot[] {
  const live = seats.flatMap((p, i) => (inHand(p) && p.committed > 0 ? [i] : []));
  const levels = [...new Set(live.map((i) => seats[i].committed))].sort((a, b) => a - b);
  const pots: Pot[] = [];
  let prev = 0;
  for (const level of levels) {
    let amount = 0;
    for (const p of seats) amount += Math.min(p.committed, level) - Math.min(p.committed, prev);
    const eligible = live.filter((i) => seats[i].committed >= level);
    pots.push({ amount, eligible });
    prev = level;
  }
  // Chips a folded player put in above every live player's total go to the last pot.
  let leftover = 0;
  for (const p of seats) leftover += Math.max(0, p.committed - prev);
  if (leftover > 0 && pots.length > 0) pots[pots.length - 1].amount += leftover;
  return pots;
}

/** Contested pots need a winner choice; the others are returned automatically. */
export const isContested = (pot: Pot) => pot.eligible.length > 1;

/**
 * Award the showdown pots. `winners[k]` lists the seats that won pot `k` (several for a
 * split pot); it is ignored for a pot only one player is eligible for. Odd chips of a
 * split go one at a time to the winners closest to the left of the dealer.
 */
export function award(state: TableState, winners: number[][]): TableState {
  if (state.phase !== 'showdown') throw new Error('Not at showdown.');
  const s = structuredClone(state);
  s.pots.forEach((pot, k) => {
    const w = isContested(pot) ? [...new Set(winners[k] ?? [])] : pot.eligible;
    if (w.length === 0) throw new Error(`Pick a winner for pot ${k + 1}.`);
    if (w.some((i) => !pot.eligible.includes(i))) {
      throw new Error(`Only players still in pot ${k + 1} can win it.`);
    }
    const n = s.seats.length;
    const order = [...w].sort(
      (a, b) => ((a - s.dealer - 1 + n) % n) - ((b - s.dealer - 1 + n) % n),
    );
    const share = Math.floor(pot.amount / w.length);
    let odd = pot.amount - share * w.length;
    for (const i of order) {
      const amount = share + (odd > 0 ? 1 : 0);
      if (odd > 0) odd--;
      s.seats[i].chips += amount;
      s.results.push({ seat: i, amount, pot: k, uncalled: !isContested(pot) });
      const label = k === 0 ? 'the main pot' : `side pot ${k}`;
      s.log.push(
        isContested(pot)
          ? `${s.seats[i].name} wins ${amount} from ${label}`
          : `${amount} uncalled returned to ${s.seats[i].name}`,
      );
    }
  });
  finishHand(s);
  return s;
}

function winUncontested(s: TableState, i: number) {
  const total = s.seats.reduce((sum, p) => sum + p.committed, 0);
  s.seats[i].chips += total;
  s.results = [{ seat: i, amount: total, pot: 0, uncalled: false }];
  s.pots = [{ amount: total, eligible: [i] }];
  s.log.push(`${s.seats[i].name} wins ${total}; everyone else folded`);
  finishHand(s);
}

function finishHand(s: TableState) {
  for (const p of s.seats) {
    p.bet = 0;
    p.committed = 0;
    p.acted = false;
    if (!p.out && p.chips === 0) {
      p.out = true;
      s.log.push(`${p.name} is out of chips`);
    }
  }
  s.toAct = -1;
  s.currentBet = 0;
  s.phase = s.seats.filter((p) => !p.out).length <= 1 ? 'gameOver' : 'handOver';
}

export function nextHand(state: TableState, randInt: RandInt = cryptoRandInt): TableState {
  if (state.phase !== 'handOver') throw new Error('The hand is not over yet.');
  const s = structuredClone(state);
  const alive = (i: number) => !s.seats[i].out;
  let dealer = s.dealer;
  if (s.config.rotateButton || !alive(dealer)) dealer = nextSeat(s, dealer, alive);
  startHand(s, dealer, randInt);
  return s;
}

/** The computer level of seat `i`, or null for a human. */
export const aiLevel = (s: TableState, i: number): number | null => s.config.ai?.[i] ?? null;

/** Seat `i`'s best hand with the board so far, once the flop is out (app-dealt cards only). */
export function handOf(s: TableState, i: number): HandValue | null {
  const hole = s.cards?.hole[i];
  if (!s.cards || !hole || s.cards.board.length < 3) return null;
  return bestHand([...hole, ...s.cards.board]);
}

/**
 * At showdown with app-dealt cards: the best hand(s) among each pot's eligible players,
 * in the shape `award` takes. Null when the app does not know the cards.
 */
export function suggestWinners(s: TableState): number[][] | null {
  if (s.phase !== 'showdown' || !s.cards || s.cards.board.length < 5) return null;
  return s.pots.map((pot) => {
    let best = -1;
    let winners: number[] = [];
    for (const i of pot.eligible) {
      const score = handOf(s, i)?.score ?? -1;
      if (score > best) {
        best = score;
        winners = [i];
      } else if (score === best) winners.push(i);
    }
    return winners;
  });
}

/** All chips at the table; constant for the whole game. */
export const totalChips = (s: TableState) =>
  s.seats.reduce((sum, p) => sum + p.chips + p.committed, 0);

/** Chips in the middle this hand, current-street bets included. */
export const potTotal = (s: TableState) => s.seats.reduce((sum, p) => sum + p.committed, 0);

/** Community cards on the table for the current street. */
export const boardCards = (street: Street) => ({ preflop: 0, flop: 3, turn: 4, river: 5 })[street];
