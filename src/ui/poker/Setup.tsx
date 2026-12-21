import { useState } from 'preact/hooks';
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
import { FullscreenButton } from '../FullscreenButton';
import { navigate } from '../router';

const placeholder = (i: number) => `Player ${i + 1}`;

export function PokerSetup() {
  const prefs = loadPokerPrefs();
  const [names, setNames] = useState<string[]>(() =>
    Array.isArray(prefs?.names) && prefs.names.length >= MIN_PLAYERS
      ? prefs.names.slice(0, MAX_PLAYERS)
      : ['', '', '', ''],
  );
  const [startingChips, setChips] = useState(prefs?.startingChips ?? DEFAULT_CHIPS);
  const [bigBlind, setBigBlind] = useState(prefs?.bigBlind ?? DEFAULT_BIG_BLIND);
  const [rotateButton, setRotate] = useState(prefs?.rotateButton ?? true);
  // Deliberately not remembered: every new game starts with the physical-deck mode.
  const [dealCards, setDealCards] = useState(false);

  const config: PokerConfig = {
    names: names.map((n, i) => n.trim() || placeholder(i)),
    startingChips,
    bigBlind,
    rotateButton,
    dealCards,
  };
  const error = validateConfig(config);

  const setName = (i: number, v: string) => setNames(names.map((n, j) => (j === i ? v : n)));

  const start = (e: Event) => {
    e.preventDefault();
    if (error) return;
    savePokerPrefs({ names, startingChips, bigBlind, rotateButton });
    const state = newGame(config);
    savePokerGame({ state, history: [], savedAt: Date.now() });
    navigate('#/poker');
  };

  return (
    <main class="home poker-setup">
      <header class="play-header">
        <button type="button" class="ghost" onClick={() => navigate('#/')}>
          ← Games
        </button>
        <h1>Texas Hold'em: new game</h1>
        <span class="spacer" />
        <FullscreenButton />
      </header>

      <form class="card" onSubmit={start}>
        <fieldset class="players">
          <legend>
            Players ({names.length} of {MAX_PLAYERS}), in seating order clockwise
          </legend>
          <ol>
            {names.map((n, i) => (
              <li key={i}>
                <span class="seat-no">{i + 1}</span>
                <input
                  type="text"
                  value={n}
                  placeholder={placeholder(i)}
                  maxLength={16}
                  aria-label={`Nickname of player ${i + 1}`}
                  onInput={(e) => setName(i, e.currentTarget.value)}
                />
                {i === 0 ? (
                  <span class="badge dealer" title="Deals the first hand">
                    D
                  </span>
                ) : (
                  <span class="badge-space" />
                )}
                <button
                  type="button"
                  class="ghost"
                  aria-label={`Remove player ${i + 1}`}
                  disabled={names.length <= MIN_PLAYERS}
                  onClick={() => setNames(names.filter((_, j) => j !== i))}
                >
                  ✕
                </button>
              </li>
            ))}
          </ol>
          <button
            type="button"
            class="add-player"
            disabled={names.length >= MAX_PLAYERS}
            onClick={() => setNames([...names, ''])}
          >
            + Add player
          </button>
        </fieldset>

        <div class="row">
          <label for="poker-chips">
            Starting chips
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
            Big blind (small blind)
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
            <strong>Show cards: deal the cards in the app</strong>
            <span class="small">
              {dealCards
                ? 'On: no deck needed. Cards come from a shuffled 6-deck shoe. Each player double-taps to peek at their own hand; the board is shown to everyone.'
                : 'Off: you deal with a real deck and the app only keeps the chips.'}
            </span>
          </span>
        </label>

        <label class="check">
          <input
            type="checkbox"
            checked={rotateButton}
            onChange={(e) => setRotate(e.currentTarget.checked)}
          />
          Pass the dealer button clockwise after each hand
        </label>

        <p class="muted small">
          Player 1 deals the first hand. The next two players post the small and big blind
          (heads-up, the dealer posts the small blind).
        </p>

        {error && <p class="error">{error}</p>}
        <div class="card-actions">
          <button type="submit" class="primary" disabled={error !== null}>
            Start game
          </button>
        </div>
      </form>
    </main>
  );
}
