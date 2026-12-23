import { useState } from 'preact/hooks';
import { CHECKER_OPTIONS, type NardConfig, newGame, TARGET_OPTIONS } from '../../games/nard/nard';
import { saveNardGame } from '../../session/storage';
import { BackButton } from '../BackButton';
import { T } from '../Fixed';
import { FullscreenButton } from '../FullscreenButton';
import type { Msg } from '../i18n';
import { navigate } from '../router';
import { BoardPreview, PiecesPreview } from './NardArt';
import { BOARDS, loadPrefs, type NardPrefs, PIECE_SETS, savePrefs } from './saved';

const RULES: { key: 'headDoubles' | 'block' | 'mars'; label: Msg }[] = [
  {
    key: 'headDoubles',
    label: 'A first roll of 3-3, 4-4 or 6-6 may take two checkers off the head',
  },
  { key: 'block', label: 'No wall of six points unless an enemy checker is already past it' },
  { key: 'mars', label: 'A mars (the loser has borne nothing off) counts 2 points' },
];

/** `#/nard?new=1`: the rules of the next game and the look of the board. */
export function NardSetup() {
  const [prefs, setPrefs] = useState(loadPrefs);
  const { config } = prefs;

  // Saved at once: a new look also applies to a game that is continued instead.
  const update = (patch: Partial<NardPrefs>) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    savePrefs(next);
  };
  const rule = (patch: Partial<NardConfig>) => update({ config: { ...config, ...patch } });

  const start = (e: Event) => {
    e.preventDefault();
    saveNardGame({ state: newGame([0, 0], config), history: [], savedAt: Date.now() });
    navigate('#/nard');
  };

  return (
    <main class="home poker-setup nard-setup">
      <header class="play-header">
        <BackButton />
        <h1>{T('Nard: new game')}</h1>
        <span class="spacer" />
        <FullscreenButton landscape />
      </header>

      <form class="card" onSubmit={start}>
        <fieldset class="segmented">
          <legend>{T('Checkers per side')}</legend>
          {CHECKER_OPTIONS.map((n) => (
            <label key={n}>
              <input
                type="radio"
                name="nard-checkers"
                checked={config.checkers === n}
                onChange={() => rule({ checkers: n })}
              />
              <span>{n}</span>
            </label>
          ))}
        </fieldset>

        <fieldset class="segmented">
          <legend>{T('Match: points needed to win')}</legend>
          {TARGET_OPTIONS.map((n) => (
            <label key={n}>
              <input
                type="radio"
                name="nard-target"
                checked={config.target === n}
                onChange={() => rule({ target: n })}
              />
              <span>{n === 0 ? T('Endless') : n}</span>
            </label>
          ))}
        </fieldset>

        <fieldset class="nard-rules">
          <legend>{T('Rules')}</legend>
          {RULES.map(({ key, label }) => (
            <label key={key} class="check">
              <input
                type="checkbox"
                checked={config[key]}
                onChange={(e) => rule({ [key]: e.currentTarget.checked })}
              />
              {T(label)}
            </label>
          ))}
        </fieldset>

        <fieldset class="looks">
          <legend>{T('Board')}</legend>
          {BOARDS.map((b) => (
            <label key={b.id} data-board={b.id} data-pieces={prefs.pieces}>
              <input
                type="radio"
                name="nard-board"
                checked={prefs.board === b.id}
                onChange={() => update({ board: b.id })}
              />
              <BoardPreview uid={`board-${b.id}`} />
              {T(b.name)}
            </label>
          ))}
        </fieldset>

        <fieldset class="looks pieces">
          <legend>{T('Checker colours')}</legend>
          {PIECE_SETS.map((p) => (
            <label key={p.id} data-pieces={p.id}>
              <input
                type="radio"
                name="nard-pieces"
                checked={prefs.pieces === p.id}
                onChange={() => update({ pieces: p.id })}
              />
              <PiecesPreview uid={`pieces-${p.id}`} />
              {T(p.name)}
            </label>
          ))}
        </fieldset>

        <div class="card-actions">
          <button type="submit" class="primary">
            {T('Start game')}
          </button>
        </div>
      </form>
    </main>
  );
}
