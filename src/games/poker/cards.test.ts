import { describe, expect, it } from 'vitest';
import { bestHand, cardName, DECKS, newShoe, rank5 } from './cards';

/** Parse "AS KH 10D 2C" into card numbers. */
const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
const c = (s: string) =>
  s.split(' ').map((x) => RANKS.indexOf(x.slice(0, -1)) + 13 * 'SHDC'.indexOf(x.slice(-1)));

describe('shoe', () => {
  it('holds six full decks, shuffled', () => {
    const shoe = newShoe();
    expect(shoe).toHaveLength(52 * DECKS);
    const counts = new Array(52).fill(0);
    for (const x of shoe) counts[x]++;
    expect(counts.every((n) => n === DECKS)).toBe(true);
    expect(newShoe()).not.toEqual(shoe);
  });

  it('names cards', () => {
    expect(c('AS 10H 2D QC').map(cardName)).toEqual(['A♠', '10♥', '2♦', 'Q♣']);
  });
});

describe('hand ranking', () => {
  const order = [
    ['AS KD 9H 7C 3S', 'Ace high'],
    ['9S 9D AH 7C 3S', 'Pair of Nines'],
    ['9S 9D 3H 3C AS', 'Two pair, Nines and Threes'],
    ['6S 6D 6H KC 3S', 'Three of a kind, Sixes'],
    ['AS 2D 3H 4C 5S', 'Straight, Five high'],
    ['10S JD QH KC AS', 'Straight, Ace high'],
    ['2H 7H 9H JH KH', 'Flush, King high'],
    ['KS KD KH 7C 7S', 'Full house, Kings over Sevens'],
    ['QS QD QH QC 2S', 'Four of a kind, Queens'],
    ['5D 6D 7D 8D 9D', 'Straight flush, Nine high'],
    ['10C JC QC KC AC', 'Royal flush'],
    ['8S 8S 8D 8H 8C', 'Five of a kind, Eights'],
  ] as const;

  it('orders the categories and names them', () => {
    const vals = order.map(([h]) => rank5(c(h)));
    vals.forEach((v, k) => {
      expect(v.name).toBe(order[k][1]);
      if (k > 0) expect(v.score).toBeGreaterThan(vals[k - 1].score);
    });
  });

  it('breaks ties on kickers and treats equal hands as equal', () => {
    expect(rank5(c('AS AD KH 7C 3S')).score).toBeGreaterThan(rank5(c('AH AC QH JC 9S')).score);
    expect(rank5(c('AS AD KH 7C 4S')).score).toBeGreaterThan(rank5(c('AH AC KD 7H 3D')).score);
    expect(rank5(c('KS KD 4H 4C 9S')).score).toBeGreaterThan(rank5(c('KH KC 3H 3D AS')).score);
    expect(rank5(c('AS KD 9H 7C 3S')).score).toBe(rank5(c('AH KC 9D 7S 3H')).score);
  });

  it('finds the best five of seven', () => {
    expect(bestHand(c('AH KH 2H 7H 9C 3H JD')).name).toBe('Flush, Ace high');
    expect(bestHand(c('AS 2D 3H 4C 5S 6D KH')).name).toBe('Straight, Six high');
    expect(bestHand(c('7S 7D 7H 2C 2S 2D AH')).name).toBe('Full house, Sevens over Twos');
  });
});
