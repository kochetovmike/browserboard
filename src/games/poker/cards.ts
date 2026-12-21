/**
 * Playing cards for the "deal cards in the app" mode: a multi-deck shoe, a fair shuffle and
 * a Texas Hold'em hand evaluator. Pure and DOM-free (randomness is passed in).
 *
 * A card is a number 0..51: rank = card % 13 (0 = 2 … 12 = Ace), suit = floor(card / 13).
 * With several decks in the shoe the same card can appear more than once.
 */

export const DECKS = 6;
/** Reshuffle before a hand once fewer than this many cards are left (the cut card). */
export const CUT_CARD = 78;

const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
const SUITS = ['♠', '♥', '♦', '♣'];
const RANK_ONE = [
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Jack',
  'Queen',
  'King',
  'Ace',
];

export const rankOf = (c: number) => c % 13;
export const suitOf = (c: number) => Math.floor(c / 13);
export const rankLabel = (c: number) => RANKS[rankOf(c)];
export const suitLabel = (c: number) => SUITS[suitOf(c)];
/** Hearts and diamonds. */
export const isRed = (c: number) => suitOf(c) === 1 || suitOf(c) === 2;
export const cardName = (c: number) => `${rankLabel(c)}${suitLabel(c)}`;

/** Uniform integer in [0, n), from the platform CSPRNG with rejection (no modulo bias). */
export function cryptoRandInt(n: number): number {
  const buf = new Uint32Array(1);
  const limit = Math.floor(0x1_0000_0000 / n) * n;
  for (;;) {
    crypto.getRandomValues(buf);
    if (buf[0] < limit) return buf[0] % n;
  }
}

/**
 * A freshly shuffled shoe of `decks` decks (Fisher–Yates). Cards are dealt with `pop()`,
 * so the end of the array is the top of the shoe.
 */
export function newShoe(decks = DECKS, randInt: (n: number) => number = cryptoRandInt): number[] {
  const shoe: number[] = [];
  for (let d = 0; d < decks; d++) for (let c = 0; c < 52; c++) shoe.push(c);
  for (let i = shoe.length - 1; i > 0; i--) {
    const j = randInt(i + 1);
    [shoe[i], shoe[j]] = [shoe[j], shoe[i]];
  }
  return shoe;
}

/**
 * Hand categories, weakest first. Five of a kind can only happen with several decks; it
 * ranks above a straight flush, as in games with wild cards.
 */
export const CATEGORIES = [
  'High card',
  'Pair',
  'Two pair',
  'Three of a kind',
  'Straight',
  'Flush',
  'Full house',
  'Four of a kind',
  'Straight flush',
  'Five of a kind',
] as const;

export interface HandValue {
  /** Comparable: higher is better, equal is a tie. */
  score: number;
  category: number;
  /** e.g. "Full house, Kings over Sevens". */
  name: string;
  /** The five cards that make the hand. */
  cards: number[];
}

const B = 15;

/** Value of exactly five cards. */
export function rank5(cards: number[]): HandValue {
  const ranks = cards.map(rankOf);
  const counts = new Map<number, number>();
  for (const r of ranks) counts.set(r, (counts.get(r) ?? 0) + 1);
  // Ranks ordered by how many there are, then by rank: the tie-break order.
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const flush = cards.every((c) => suitOf(c) === suitOf(cards[0]));
  const uniq = [...counts.keys()].sort((a, b) => b - a);
  let straightHigh = -1;
  if (uniq.length === 5) {
    if (uniq[0] - uniq[4] === 4) straightHigh = uniq[0];
    else if (uniq.join() === '12,3,2,1,0') straightHigh = 3; // A-2-3-4-5, the wheel
  }

  let category: number;
  let tie: number[];
  if (groups[0][1] >= 5) {
    category = 9;
    tie = [groups[0][0]];
  } else if (straightHigh >= 0 && flush) {
    category = 8;
    tie = [straightHigh];
  } else if (groups[0][1] === 4) {
    category = 7;
    tie = groups.map((g) => g[0]);
  } else if (groups[0][1] === 3 && groups[1]?.[1] === 2) {
    category = 6;
    tie = groups.map((g) => g[0]);
  } else if (flush) {
    category = 5;
    tie = [...ranks].sort((a, b) => b - a);
  } else if (straightHigh >= 0) {
    category = 4;
    tie = [straightHigh];
  } else if (groups[0][1] === 3) {
    category = 3;
    tie = groups.map((g) => g[0]);
  } else if (groups[0][1] === 2 && groups[1][1] === 2) {
    category = 2;
    tie = groups.map((g) => g[0]);
  } else if (groups[0][1] === 2) {
    category = 1;
    tie = groups.map((g) => g[0]);
  } else {
    category = 0;
    tie = [...ranks].sort((a, b) => b - a);
  }

  let score = category;
  for (let k = 0; k < 5; k++) score = score * B + (tie[k] ?? 0);
  return { score, category, name: describe(category, tie), cards: [...cards] };
}

function describe(category: number, tie: number[]): string {
  const one = (r: number) => RANK_ONE[r];
  const w = (r: number) => (r === 4 ? 'Sixes' : `${RANK_ONE[r]}s`);
  switch (category) {
    case 9:
      return `Five of a kind, ${w(tie[0])}`;
    case 8:
      return tie[0] === 12 ? 'Royal flush' : `Straight flush, ${one(tie[0])} high`;
    case 7:
      return `Four of a kind, ${w(tie[0])}`;
    case 6:
      return `Full house, ${w(tie[0])} over ${w(tie[1])}`;
    case 5:
      return `Flush, ${one(tie[0])} high`;
    case 4:
      return `Straight, ${one(tie[0])} high`;
    case 3:
      return `Three of a kind, ${w(tie[0])}`;
    case 2:
      return `Two pair, ${w(tie[0])} and ${w(tie[1])}`;
    case 1:
      return `Pair of ${w(tie[0])}`;
    default:
      return `${one(tie[0])} high`;
  }
}

/** Best five-card hand out of any number (5 to 7) of cards. */
export function bestHand(cards: number[]): HandValue {
  if (cards.length < 5) throw new Error('A hand needs at least five cards.');
  let best: HandValue | null = null;
  const n = cards.length;
  for (let a = 0; a < n; a++)
    for (let b = a + 1; b < n; b++)
      for (let c = b + 1; c < n; c++)
        for (let d = c + 1; d < n; d++)
          for (let e = d + 1; e < n; e++) {
            const v = rank5([cards[a], cards[b], cards[c], cards[d], cards[e]]);
            if (!best || v.score > best.score) best = v;
          }
  return best as HandValue;
}
