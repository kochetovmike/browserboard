import { useState } from 'preact/hooks';
import { AI_LEVELS, AI_NAMES, DEFAULT_AI_LEVEL } from '../../games/poker/ai';
import {
  BIG_BLIND_OPTIONS,
  CHIP_OPTIONS,
  DEFAULT_BIG_BLIND,
  DEFAULT_CHIPS,
  MAX_PLAYERS,
  MIN_PLAYERS,
  newGame,
  type PokerConfig,
  validateConfig,
} from '../../games/poker/table';
import { loadPokerPrefs, savePokerGame, savePokerPrefs } from '../../session/storage';
import { BackButton } from '../BackButton';
import { T } from '../Fixed';
import { FullscreenButton } from '../FullscreenButton';
import { t, tx } from '../i18n';
import { navigate } from '../router';

const DEAL_ON =
  'On: no deck needed. Cards come from a shuffled 6-deck shoe. Each player double-taps to peek at their own hand; the board is shown to everyone.';
const DEAL_OFF = 'Off: you deal with a real deck and the app only keeps the chips.';

const placeholder = (i: number) => t('Player {n}', { n: i + 1 });

/** A seat at setup: a human nickname, or a computer with a level. */
interface Row {
  name: string;
  ai: number | null;
}

export function PokerSetup() {
  const prefs = loadPokerPrefs();
  const [rows, setRows] = useState<Row[]>(() =>
    (Array.isArray(prefs?.names) && prefs.names.length >= MIN_PLAYERS
      ? prefs.names.slice(0, MAX_PLAYERS)
      : ['', '', '', '']
    ).map((name) => ({ name, ai: null })),
  );
  const [startingChips, setChips] = useState(prefs?.startingChips ?? DEFAULT_CHIPS);
  const [bigBlind, setBigBlind] = useState(prefs?.bigBlind ?? DEFAULT_BIG_BLIND);
  const [rotateButton, setRotate] = useState(prefs?.rotateButton ?? true);
  // Deliberately not remembered: every new game starts with the physical-deck mode.
  const [dealCards, setDealCards] = useState(false);

  const hasAi = rows.some((r) => r.ai !== null);
  const config: PokerConfig = {
    names: rows.map((r, i) => r.name.trim() || placeholder(i)),
    startingChips,
    bigBlind,
    rotateButton,
    dealCards,
    ...(hasAi ? { ai: rows.map((r) => r.ai) } : {}),
  };
  const error = validateConfig(config);

  const setRow = (i: number, patch: Partial<Row>) =>
    setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const taken = (except: number) =>
    new Set(rows.filter((_, j) => j !== except).map((r) => r.name.trim().toLowerCase()));
  /** Names a computer in seat `i` may use: the list minus every other seat's name. */
  const freeNames = (i: number) => AI_NAMES.filter((n) => !taken(i).has(n.toLowerCase()));
  const addAi = () => {
    const free = freeNames(-1);
    const name = free[Math.floor(Math.random() * free.length)];
    if (name) setRows([...rows, { name, ai: DEFAULT_AI_LEVEL }]);
  };

  const start = (e: Event) => {
    e.preventDefault();
    if (error) return;
    // Only human nicknames are remembered; computers are picked again each game.
    const humans = rows.filter((r) => r.ai === null).map((r) => r.name);
    savePokerPrefs({
      names: humans.length >= MIN_PLAYERS ? humans : [...humans, '', ''].slice(0, MIN_PLAYERS),
      startingChips,
      bigBlind,
      rotateButton,
    });
    const state = newGame(config);
    savePokerGame({ state, history: [], savedAt: Date.now() });
    navigate('#/poker');
  };

  return (
    <main class="home poker-setup">
      <header class="play-header">
        <BackButton />
        <h1>{T("Texas Hold'em: new game")}</h1>
        <span class="spacer" />
        <FullscreenButton />
      </header>

      <form class="card" onSubmit={start}>
        <fieldset class="players">
          <legend>
            {T('Players ({n} of {max}), in seating order clockwise', {
              n: rows.length,
              max: MAX_PLAYERS,
            })}
          </legend>
          <ol>
            {rows.map((row, i) => (
              <li key={i} class={row.ai !== null ? 'ai-row' : undefined}>
                <span class="seat-no">{i + 1}</span>
                {row.ai === null ? (
                  <input
                    type="text"
                    value={row.name}
                    placeholder={placeholder(i)}
                    maxLength={16}
                    aria-label={t('Nickname of player {n}', { n: i + 1 })}
                    onInput={(e) => setRow(i, { name: e.currentTarget.value })}
                  />
                ) : (
                  <span class="ai-fields">
                    <span class="ai-tag" title={t('Computer player')}>
                      {T('AI')}
                    </span>
                    <select
                      value={row.name}
                      aria-label={t('Name of computer player {n}', { n: i + 1 })}
                      onChange={(e) => setRow(i, { name: e.currentTarget.value })}
                    >
                      {freeNames(i).map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </select>
                    <select
                      class="ai-level"
                      title={t('Difficulty, 1 (easy) to 5 (strong)')}
                      value={row.ai}
                      aria-label={t('Level of computer player {n}', { n: i + 1 })}
                      onChange={(e) => setRow(i, { ai: Number(e.currentTarget.value) })}
                    >
                      {AI_LEVELS.map((l) => (
                        <option key={l} value={l}>
                          {T('Lv {n}', { n: l })}
                        </option>
                      ))}
                    </select>
                  </span>
                )}
                {i === 0 ? (
                  <span class="badge dealer" title={t('Deals the first hand')}>
                    D
                  </span>
                ) : (
                  <span class="badge-space" />
                )}
                <button
                  type="button"
                  class="ghost"
                  aria-label={t('Remove player {n}', { n: i + 1 })}
                  disabled={rows.length <= MIN_PLAYERS}
                  onClick={() => setRows(rows.filter((_, j) => j !== i))}
                >
                  ✕
                </button>
              </li>
            ))}
          </ol>
          <div class="add-row">
            <button
              type="button"
              class="add-player"
              disabled={rows.length >= MAX_PLAYERS}
              onClick={() => setRows([...rows, { name: '', ai: null }])}
            >
              {T('+ Add player')}
            </button>
            <button
              type="button"
              class="add-player"
              disabled={!dealCards || rows.length >= MAX_PLAYERS}
              title={
                dealCards
                  ? t('Add a computer player')
                  : t('Turn on Show cards to add computer players')
              }
              onClick={addAi}
            >
              {T('+ Add AI player')}
            </button>
          </div>
          <p class={`muted small${dealCards ? ' unseen' : ''}`}>
            {T('Computer players need "Show cards" below.')}
          </p>
        </fieldset>

        <div class="row">
          <label for="poker-chips">
            {T('Starting chips')}
            <select
              id="poker-chips"
              value={startingChips}
              onChange={(e) => {
                const c = Number(e.currentTarget.value);
                setChips(c);
                if (bigBlind > c) setBigBlind(BIG_BLIND_OPTIONS.filter((b) => b <= c).at(-1) ?? 2);
              }}
            >
              {CHIP_OPTIONS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <label for="poker-bb">
            {T('Big blind (small blind)')}
            <select
              id="poker-bb"
              value={bigBlind}
              onChange={(e) => setBigBlind(Number(e.currentTarget.value))}
            >
              {BIG_BLIND_OPTIONS.map((b) => (
                <option key={b} value={b} disabled={b > startingChips}>
                  {b} ({b / 2})
                </option>
              ))}
            </select>
          </label>
        </div>

        <label class={`deal-toggle${dealCards ? ' on' : ''}`}>
          <input
            type="checkbox"
            checked={dealCards}
            onChange={(e) => setDealCards(e.currentTarget.checked)}
          />
          <span class="switch" aria-hidden="true" />
          <span class="deal-text">
            <strong>{T('Show cards: deal the cards in the app')}</strong>
            <span class="small">
              {T(dealCards ? DEAL_ON : DEAL_OFF, undefined, [[DEAL_ON], [DEAL_OFF]])}
            </span>
          </span>
        </label>

        <label class="check">
          <input
            type="checkbox"
            checked={rotateButton}
            onChange={(e) => setRotate(e.currentTarget.checked)}
          />
          {T('Pass the dealer button clockwise after each hand')}
        </label>

        <p class="muted small">
          {T(
            'Player 1 deals the first hand. The next two players post the small and big blind (heads-up, the dealer posts the small blind).',
          )}
        </p>

        <div class="card-actions">
          <button type="submit" class="primary" disabled={error !== null}>
            {T('Start game')}
          </button>
        </div>
        <p class="error error-slot">{error && tx(error)}</p>
      </form>
    </main>
  );
}
