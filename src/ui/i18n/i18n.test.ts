import { afterEach, describe, expect, it } from 'vitest';
import {
  endTurn,
  legalSteps,
  newGame as newNard,
  openingRoll,
  play,
  roll,
} from '../../games/nard/nard';
import { chooseAction } from '../../games/poker/ai';
import { rank5 } from '../../games/poker/cards';
import {
  act,
  award,
  isContested,
  newGame as newPoker,
  nextHand,
  type PokerConfig,
  suggestWinners,
  validateConfig,
} from '../../games/poker/table';
import { GAMES } from '../../games/registry';
import { de } from './de';
import { findMessage, LANGS, lang, pickLang, t, tPiece, tx } from './index';
import { ru, ruForms } from './ru';

const seeded = (seed: number) => () => {
  seed = (seed * 48271) % 2147483647;
  return seed / 2147483647;
};

/** Every English text an engine produced must have a message, and fill in completely. */
function expectTranslated(texts: Iterable<string>) {
  for (const text of new Set(texts)) {
    expect(findMessage(text), text).not.toBeNull();
    for (const l of LANGS) {
      lang.value = l.id;
      expect(tx(text)).not.toMatch(/[{}]|undefined/);
    }
    lang.value = 'ru';
    // Only the players' names and card ranks (J, Q, K, A) stay Latin in Russian.
    const rest = tx(text).replace(/Ann|Bob|Cid|Dee|\b[JQKA](?=[♠♥♦♣])/g, '');
    expect(rest, text).not.toMatch(/[A-Za-z]/);
  }
}

afterEach(() => {
  lang.value = 'en';
});

describe('dictionaries', () => {
  it.each([
    ['de', de],
    ['ru', ru],
  ])('%s uses exactly the params of each English message', (_, dict) => {
    const params = (s: string) =>
      [...new Set([...s.matchAll(/\{(?:\w+:)?(\w+)\}/g)].map((m) => m[1]))].sort();
    for (const [msg, text] of Object.entries(dict)) {
      expect(text, msg).not.toBe('');
      expect(params(text), msg).toEqual(params(msg));
    }
  });

  it('has every grammatical form a Russian message asks for', () => {
    const words = {
      side: ['White', 'Black'],
      rank: ['Two', 'Ten', 'Jack', 'Queen', 'King', 'Ace'],
    };
    for (const text of Object.values(ru)) {
      for (const [, form, p] of text.matchAll(/\{(\w+):(\w+)\}/g)) {
        for (const w of words[p as keyof typeof words]) {
          expect(ruForms[`${form}:${w}`], `${form}:${w}`).toBeDefined();
        }
      }
    }
  });
});

describe('choosing the language', () => {
  it('prefers the saved one, then the browser, then English', () => {
    expect(pickLang('de', ['ru-RU'])).toBe('de');
    expect(pickLang(null, ['fr-FR', 'ru-RU', 'de'])).toBe('ru');
    expect(pickLang('xx', ['fr'])).toBe('en');
  });
});

describe('texts from the engines', () => {
  it('translates params, inflected where the language needs it', () => {
    lang.value = 'ru';
    expect(t('{side} to move', { side: 'White' })).toBe('Ходят белые');
    expect(tx('Bob shows K♠ K♥: Full house, Kings over Sevens')).toBe(
      'Bob показывает K♠ K♥: Фулл-хаус: короли и семёрки',
    );
    expect(tx('Straight, Five high')).toBe('Стрит до пятёрки');
    expect(tx('White 1→off (6)')).toBe('Белые 1→снята (6)');
    lang.value = 'de';
    expect(tx('Bob raises to 40 and is all-in')).toBe('Bob erhöht auf 40 und ist all-in');
    expect(tx('something new')).toBe('something new');
  });

  it('tells a chess king from a checkers king', () => {
    lang.value = 'ru';
    expect([tPiece('chess', 'king'), tPiece('checkers', 'king')]).toEqual(['король', 'дамка']);
    expect(tPiece('chess', 'Queen')).toBe('Ферзь');
    expect(tPiece('checkers', '9x18')).toBe('9x18');
  });

  it('covers the board games', () => {
    expectTranslated(
      GAMES.flatMap((g) => [
        g.name,
        g.tagline,
        ...g.sideNames,
        ...g.aiLevels.flatMap((l) => [l.name, `Computer · ${l.name}`]),
      ]),
    );
    expectTranslated([
      'checkmate',
      'stalemate',
      '50-move rule',
      'insufficient material',
      'threefold repetition',
      'all pieces captured',
      'no legal moves',
      '40-move rule',
    ]);
  });

  it('covers the log of a whole nard game', () => {
    const rand = seeded(11);
    const die = () => 1 + Math.floor(rand() * 6);
    let s = openingRoll(openingRoll(newNard(), 3, 3), 5, 2);
    while (s.phase !== 'over') {
      s = roll(s, die(), die());
      while (s.phase === 'move' && s.needed > 0) {
        const steps = legalSteps(s);
        s = play(s, steps[Math.floor(rand() * steps.length)]);
      }
      if (s.phase === 'move') s = endTurn(s);
    }
    expectTranslated([...s.log, 'White wins', 'Black wins with a mars']);
  });

  it.each([true, false])('covers the logs of poker games (cards dealt: %s)', (dealCards) => {
    const rand = seeded(5);
    const randInt = (n: number) => Math.floor(rand() * n);
    const lines: string[] = [];
    for (let g = 0; g < 4; g++) {
      let s = newPoker(
        {
          names: ['Ann', 'Bob', 'Cid', 'Dee'],
          startingChips: 200,
          bigBlind: 20,
          rotateButton: true,
          dealCards,
        },
        randInt,
      );
      for (let n = 0; n < 400 && s.phase !== 'gameOver'; n++) {
        if (s.phase === 'betting') {
          // Without cards the computer only checks and folds, so mix in calls and all-ins.
          const wild = rand() < 0.4;
          s = act(s, dealCards && !wild ? chooseAction(s, 1, rand) : { type: 'allIn' });
        } else if (s.phase === 'showdown') {
          s = award(
            s,
            suggestWinners(s) ?? s.pots.map((p) => (isContested(p) ? [p.eligible[0]] : [])),
          );
        } else s = nextHand(s, randInt);
        lines.push(...s.log);
      }
    }
    expectTranslated(lines);
  });

  it('covers every hand name', () => {
    const cards = (s: string) =>
      s.split(' ').map((x) => '23456789TJQKA'.indexOf(x[0]) + 13 * 'SHDC'.indexOf(x[1]));
    expectTranslated(
      [
        'AS KD 9H 7C 3S',
        '9S 9D AH 7C 3S',
        '9S 9D 3H 3C AS',
        '6S 6D 6H KC 3S',
        'TS JD QH KC AS',
        '2H 7H 9H JH KH',
        'KS KD KH 7C 7S',
        'QS QD QH QC 2S',
        '5D 6D 7D 8D 9D',
        'TC JC QC KC AC',
        '8S 8S 8D 8H 8C',
      ].map((h) => rank5(cards(h)).name),
    );
  });

  it('covers the setup errors', () => {
    const ok: PokerConfig = {
      names: ['Ann', 'Bob'],
      startingChips: 100,
      bigBlind: 20,
      rotateButton: true,
    };
    const errors = [
      { names: ['Ann'] },
      { names: ['Ann', ''] },
      { names: ['Ann', 'ann'] },
      { startingChips: 0 },
      { bigBlind: 3 },
      { bigBlind: 200 },
      { ai: [1] },
      { ai: [null, 1] },
      { ai: [null, 9], dealCards: true },
      { ai: [1, 1], dealCards: true },
    ].map((over) => validateConfig({ ...ok, ...over }) as string);
    expect(errors).not.toContain(null);
    // "All-in"-style loan words aside, the button name in the message is translated too.
    expectTranslated(errors);
  });
});
