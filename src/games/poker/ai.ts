/**
 * Computer players for app-dealt Hold'em. Deliberately small and synchronous: each decision
 * estimates the chance of winning with a few hundred quick simulations (`score7`, no
 * allocation-heavy subset search) and compares it with the price of calling. A decision
 * costs a few milliseconds even at level 5 with eight players, so there is no worker.
 *
 * The AI sees only what a player at the table sees: its own hole cards, the board, the
 * bets and the number of opponents. It never reads other seats' cards or the shoe.
 */
import { score7 } from './cards';
import { type Action, legalActions, potTotal, type TableState } from './table';

export const AI_LEVELS = [1, 2, 3, 4, 5] as const;
export const DEFAULT_AI_LEVEL = 3;

/**
 * Most popular baby names in Texas: the 2025 top ten for boys and the top five for girls
 * (Social Security Administration, published May 2026), completed with the next girls' names
 * from 2024. Data for 2026 births is not published until 2027.
 */
export const AI_NAMES = [
  'Liam',
  'Emma',
  'Noah',
  'Olivia',
  'Mateo',
  'Isabella',
  'Santiago',
  'Mia',
  'Sebastian',
  'Sophia',
  'Elijah',
  'Camila',
  'Oliver',
  'Amelia',
  'Elias',
  'Charlotte',
  'Levi',
  'Eliana',
  'Julian',
  'Sofia',
] as const;

interface Style {
  /** Simulated deals per decision. */
  samples: number;
  /** Random error added to the win estimate (misjudging hands). */
  noise: number;
  /** How much worse than the pot odds it still calls (looseness). */
  slack: number;
  /** Raise when win chance × players exceeds this (1 = an average hand). */
  raiseAt: number;
  /** Chance of betting or raising with a weak hand. */
  bluff: number;
}

const STYLES: Record<number, Style> = {
  1: { samples: 40, noise: 0.3, slack: 0.25, raiseAt: 2.2, bluff: 0.03 },
  2: { samples: 80, noise: 0.2, slack: 0.15, raiseAt: 1.9, bluff: 0.05 },
  3: { samples: 160, noise: 0.12, slack: 0.08, raiseAt: 1.7, bluff: 0.07 },
  4: { samples: 300, noise: 0.06, slack: 0.04, raiseAt: 1.55, bluff: 0.09 },
  5: { samples: 500, noise: 0.03, slack: 0.02, raiseAt: 1.45, bluff: 0.11 },
};

/**
 * Chance that `hole` wins against `opponents` random hands with the board completed at
 * random (ties count as a share). Unknown cards are drawn independently from a full deck,
 * which is what a 6-deck shoe is very close to.
 */
export function winChance(
  hole: number[],
  board: number[],
  opponents: number,
  samples: number,
  rand: () => number = Math.random,
): number {
  const draw = () => (rand() * 52) | 0;
  const mine = [...hole, ...board];
  const theirs = new Array<number>(7);
  const missing = 5 - board.length;
  let won = 0;
  for (let n = 0; n < samples; n++) {
    mine.length = 2 + board.length;
    for (let k = 0; k < missing; k++) mine.push(draw());
    const me = score7(mine);
    let best = 0;
    let ties = 1;
    for (let o = 0; o < opponents; o++) {
      theirs[0] = draw();
      theirs[1] = draw();
      for (let k = 2; k < 7; k++) theirs[k] = mine[k];
      const them = score7(theirs);
      if (them > best) {
        best = them;
        ties = 1;
      } else if (them === best) ties++;
    }
    if (me > best) won += 1;
    else if (me === best) won += 1 / ties;
  }
  return samples > 0 ? won / samples : 1 / (opponents + 1);
}

/** The computer's action for the seat to act. Always a legal action. */
export function chooseAction(
  s: TableState,
  level: number,
  rand: () => number = Math.random,
): Action {
  const la = legalActions(s);
  if (!la) throw new Error('Nobody is due to act.');
  const hole = s.cards?.hole[la.seat];
  if (!s.cards || !hole) return la.canCheck ? { type: 'check' } : { type: 'fold' };
  const style = STYLES[level] ?? STYLES[DEFAULT_AI_LEVEL];

  const opponents = s.seats.filter((p, i) => i !== la.seat && !p.out && !p.folded).length;
  const players = opponents + 1;
  const raw = winChance(hole, s.cards.board, opponents, style.samples, rand);
  const win = Math.min(1, Math.max(0, raw + (rand() - 0.5) * 2 * style.noise));
  const strength = win * players;

  const pot = potTotal(s);
  const odds = la.toCall / (pot + la.toCall);

  const raise = (fraction: number): Action => {
    const to = Math.round(s.currentBet + fraction * (pot + la.toCall));
    const clamped = Math.max(la.minTo, Math.min(la.maxTo, to));
    // Little left behind: just go all-in.
    if (la.maxTo - clamped < pot / 4) return { type: 'raise', to: la.maxTo };
    return { type: 'raise', to: clamped };
  };

  const bluffing = rand() < style.bluff;
  if (la.canRaise && (strength >= style.raiseAt || bluffing)) {
    // Monsters get bigger bets; bluffs and thin value bets stay around half the pot.
    const size = strength >= style.raiseAt + 0.8 ? 1 : strength >= style.raiseAt + 0.3 ? 0.75 : 0.5;
    if (strength >= players * 0.85 && s.street === 'river') return { type: 'raise', to: la.maxTo };
    return raise(size);
  }
  if (la.canCheck) return { type: 'check' };
  if (win >= odds - style.slack) return { type: 'call' };
  return { type: 'fold' };
}
