import { useState } from 'preact/hooks';
import type { GameDefinition, Side } from '../core/types';
import { GAMES } from '../games/registry';
import {
  loadPrefs,
  loadSavedGame,
  type Mode,
  type SetupPrefs,
  savePrefs,
} from '../session/storage';
import { T, TX } from './Fixed';
import { FullscreenButton } from './FullscreenButton';
import { InstallNote } from './InstallNote';
import { LANGS, lang, setLang, t, tx } from './i18n';
import { NardCard } from './nard/NardCard';
import { checkersPiece, chessPiece } from './pieces';
import { PokerCard } from './poker/PokerCard';
import { navigate, playHash } from './router';
import { STYLES, setStyle, style } from './theme';

const ICONS: Record<string, () => preact.JSX.Element> = {
  chess: () => (
    <svg viewBox="-50 -50 100 100" aria-hidden="true">
      {chessPiece(0, 'knight')}
    </svg>
  ),
  checkers: () => (
    <svg viewBox="-50 -50 100 100" aria-hidden="true">
      {checkersPiece(0, 'king')}
    </svg>
  ),
};

function GameCard({ def }: { def: GameDefinition }) {
  const [prefs, setPrefs] = useState<SetupPrefs>(
    () => loadPrefs(def.id) ?? { mode: 'ai', level: 3, side: 0 },
  );
  const saved = loadSavedGame(def.id);
  const canResume = saved !== null && saved.moves.length > 0;

  const update = (patch: Partial<SetupPrefs>) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    savePrefs(def.id, next);
  };

  const start = () => {
    const side: Side = prefs.side === 'random' ? (Math.random() < 0.5 ? 0 : 1) : prefs.side;
    navigate(
      playHash({ gameId: def.id, mode: prefs.mode, level: prefs.level, side, resume: false }),
    );
  };

  const resume = () => {
    if (!saved) return;
    const c = saved.config;
    navigate(
      playHash({ gameId: def.id, mode: c.mode, level: c.level, side: c.humanSide, resume: true }),
    );
  };

  const id = (s: string) => `${def.id}-${s}`;

  return (
    <article class="card">
      <div class="card-head">
        <div class="card-icon">{ICONS[def.id]?.()}</div>
        <div>
          <h2>{TX(def.name)}</h2>
          <p class="muted">{TX(def.tagline)}</p>
        </div>
      </div>

      <fieldset class="segmented">
        <legend>{T('Opponent')}</legend>
        {(['ai', 'hotseat'] as Mode[]).map((m) => (
          <label key={m}>
            <input
              type="radio"
              name={id('mode')}
              checked={prefs.mode === m}
              onChange={() => update({ mode: m })}
            />
            <span>{m === 'ai' ? T('Computer') : T('Two players')}</span>
          </label>
        ))}
      </fieldset>

      {/* Kept in place, but disabled, for two players: hiding it would move the buttons. */}
      <div class={`row setup-row${prefs.mode === 'ai' ? '' : ' off'}`}>
        <label for={id('level')}>
          {T('Difficulty')}
          <select
            id={id('level')}
            disabled={prefs.mode !== 'ai'}
            value={prefs.level}
            onChange={(e) => update({ level: Number(e.currentTarget.value) })}
          >
            {def.aiLevels.map((l) => (
              <option key={l.level} value={l.level}>
                {tx(l.name)}
              </option>
            ))}
          </select>
        </label>
        <label for={id('side')}>
          {T('Play as')}
          <select
            id={id('side')}
            disabled={prefs.mode !== 'ai'}
            value={String(prefs.side)}
            onChange={(e) => {
              const v = e.currentTarget.value;
              update({ side: v === 'random' ? 'random' : (Number(v) as Side) });
            }}
          >
            <option value="0">{t('{side} (first)', { side: def.sideNames[0] })}</option>
            <option value="1">{tx(def.sideNames[1])}</option>
            <option value="random">{t('Random')}</option>
          </select>
        </label>
      </div>

      <div class="card-actions">
        <button type="button" class="primary" onClick={start}>
          {T('New game')}
        </button>
        {canResume && (
          <button type="button" onClick={resume}>
            {T('Continue ({n} moves)', { n: saved.moves.length })}
          </button>
        )}
      </div>
    </article>
  );
}

export function Home() {
  return (
    <main class="home">
      <div class="home-top">
        <div class="home-tools">
          <InstallNote />
          <FullscreenButton />
        </div>
        <fieldset class="segmented lang-switch">
          <legend>{T('Language')}</legend>
          {LANGS.map((l) => (
            <label key={l.id} title={l.label}>
              <input
                type="radio"
                name="site-lang"
                aria-label={l.label}
                checked={lang.value === l.id}
                onChange={() => setLang(l.id)}
              />
              <span lang={l.id}>{l.name}</span>
            </label>
          ))}
        </fieldset>
        <fieldset class="segmented style-switch">
          <legend>{T('Style')}</legend>
          {STYLES.map((st) => (
            <label key={st.id}>
              <input
                type="radio"
                name="site-style"
                checked={style.value === st.id}
                onChange={() => setStyle(st.id)}
              />
              <span>{T(st.name)}</span>
            </label>
          ))}
        </fieldset>
      </div>
      <header class="hero">
        <h1>browserboard</h1>
        <p class="muted">
          {T(
            'Classic games that run entirely in your browser. Play the computer or a friend on the same screen, or run a poker night with real cards. No sign-up, no server.',
          )}
        </p>
      </header>
      <div class="cards">
        {GAMES.map((g) => (
          <GameCard key={g.id} def={g} />
        ))}
        <NardCard />
        <PokerCard />
      </div>
      <footer class="foot muted">
        <p>{T('Your games are saved in this browser only.')}</p>
        <p class="spaced">
          {T('MIT license')} {TX('· © 2026')}{' '}
          <a href="https://kochetovmike.github.io/" target="_blank" rel="noopener">
            {TX('Michael Kochetov')}
          </a>
        </p>
      </footer>
    </main>
  );
}
