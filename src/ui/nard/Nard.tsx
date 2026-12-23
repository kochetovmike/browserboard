import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { rollTwo } from '../../games/nard/dice';
import {
  endTurn,
  legalRoutes,
  legalSteps,
  type NardState,
  newGame,
  OFF,
  openingRoll,
  pipCount,
  play,
  type Route,
  roll,
  SIDE_NAMES,
} from '../../games/nard/nard';
import { loadNardGame, type SavedState, saveNardGame } from '../../session/storage';
import { FullscreenButton } from '../FullscreenButton';
import { navigate, replaceHash } from '../router';
import { Die } from './Dice';
import { NardBoard } from './NardBoard';

const ROLL_MS = 650;

export function loadNard(): SavedState<NardState> | null {
  const g = loadNardGame<NardState>();
  if (!Array.isArray(g?.state?.board) || g.state.board.length !== 24) return null;
  if (!Array.isArray(g.history)) return null;
  return g;
}

function fresh(score?: [number, number]): SavedState<NardState> {
  const g = { state: newGame(score), history: [], savedAt: Date.now() };
  saveNardGame(g);
  return g;
}

/** `#/nard` continues the saved game (or starts one); `#/nard?new=1` starts a new one. */
export function Nard({ fresh: startNew }: { fresh: boolean }) {
  const [game, setGame] = useState(() => (!startNew && loadNard()) || fresh());
  const [selected, setSelected] = useState<number | null>(null);
  const [spin, setSpin] = useState(0);
  const [rolling, setRolling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const s = game.state;

  // A reload should continue this game, never start another.
  useEffect(() => replaceHash('#/nard'), []);
  useEffect(() => () => clearTimeout(timer.current), []);

  const steps = useMemo(() => legalSteps(s), [s]);
  const routes = useMemo(() => (selected === null ? [] : legalRoutes(s, selected)), [s, selected]);

  /** `undoable` keeps the previous state on the in-turn undo stack. */
  const commit = (next: NardState, undoable: boolean) => {
    const g = { state: next, history: undoable ? [...game.history, s] : [], savedAt: Date.now() };
    setGame(g);
    saveNardGame(g);
    setSelected(null);
    setError(null);
  };
  const attempt = (fn: () => void) => {
    try {
      fn();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const throwDice = (opening: boolean) =>
    attempt(() => {
      const [a, b] = rollTwo();
      commit(opening ? openingRoll(s, a, b) : roll(s, a, b), false);
      setSpin((n) => n + 1);
      setRolling(true);
      clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setRolling(false), ROLL_MS);
    });

  // A move by the sum of the dice is one commit, so one Undo takes all of it back.
  const doRoute = (r: Route) => attempt(() => commit(r.steps.reduce(play, s), true));
  const pick = (to: number) => {
    const route = routes.find((r) => r.to === to);
    if (route) doRoute(route);
  };
  const onPoint = (a: number) => {
    if (routes.some((r) => r.to === a)) pick(a);
    else setSelected(selected === a || !steps.some((st) => st.from === a) ? null : a);
  };
  const undo = () => {
    const h = game.history;
    if (!h.length) return;
    const g = { state: h[h.length - 1], history: h.slice(0, -1), savedAt: Date.now() };
    setGame(g);
    saveNardGame(g);
    setSelected(null);
  };

  const side = SIDE_NAMES[s.turn];
  let status: string;
  if (s.phase === 'opening') status = 'Each side throws one die: the higher starts';
  else if (s.phase === 'roll') status = `${side} to roll`;
  else if (s.phase === 'over') {
    status = `${SIDE_NAMES[s.winner ?? 0]} wins${s.mars ? ' with a mars (2 points)' : ''}!`;
  } else if (rolling) status = `${side} rolls…`;
  else if (s.needed > 0)
    status = `${side} to move · ${s.needed} ${s.needed === 1 ? 'die' : 'dice'} to play`;
  else if (game.history.length) status = `${side}: turn complete, press Done`;
  else status = `${side} cannot move, press Pass`;

  const dice = () => {
    if (s.phase === 'opening' || (s.phase === 'roll' && s.dice === null)) {
      if (!s.opening) return null;
      return (
        <div class="dice-row">
          <Die value={s.opening[0]} spin={spin} tone="light" label={`White ${s.opening[0]}`} />
          <Die value={s.opening[1]} spin={spin} tone="dark" label={`Black ${s.opening[1]}`} />
        </div>
      );
    }
    if (!s.dice) return null;
    const [a, b] = s.dice;
    const tone = s.turn === 0 ? 'light' : 'dark';
    const live = s.phase === 'move';
    const doubles = a === b;
    const usedA = live && !doubles && !s.remaining.includes(a);
    const usedB = live && !doubles && !s.remaining.includes(b);
    const allUsed = live && s.remaining.length === 0;
    return (
      <div class="dice-row">
        <Die value={a} spin={spin} tone={tone} used={usedA || allUsed} />
        <Die value={b} spin={spin} tone={tone} used={usedB || allUsed} />
        {live && doubles && s.remaining.length > 0 && (
          <span class="dice-left">×{s.remaining.length}</span>
        )}
      </div>
    );
  };

  return (
    <main class="play nard">
      <header class="play-header">
        <button type="button" class="ghost" onClick={() => navigate('#/')}>
          ← Games
        </button>
        <h1>Nard</h1>
        <span class="muted poker-meta">
          White {s.score[0]} : {s.score[1]} Black
        </span>
        <span class="spacer" />
        <FullscreenButton landscape />
      </header>

      <div class="play-layout nard-layout">
        <section class="board-col nard-col" aria-label="Board">
          <div
            class={`player${s.turn === 1 && s.phase !== 'opening' && s.phase !== 'over' ? ' active' : ''}`}
          >
            <span class="swatch checkers-0" aria-hidden="true" />
            <span class="player-name">Black</span>
            <span class="player-side">
              {pipCount(s, 1)} pips · {s.off[1]} off
            </span>
          </div>
          <NardBoard
            s={s}
            steps={steps}
            routes={routes}
            selected={selected}
            disabled={rolling || s.phase !== 'move'}
            onPoint={onPoint}
            onOff={() => pick(OFF)}
          />
          <div
            class={`player${s.turn === 0 && s.phase !== 'opening' && s.phase !== 'over' ? ' active' : ''}`}
          >
            <span class="swatch checkers-1" aria-hidden="true" />
            <span class="player-name">White</span>
            <span class="player-side">
              {pipCount(s, 0)} pips · {s.off[0]} off
            </span>
          </div>
        </section>

        <aside class="panel">
          <p class={`status${s.phase === 'over' ? ' win' : ''}`} role="status" aria-live="polite">
            {status}
          </p>
          {dice()}
          {error && <p class="error">{error}</p>}
          <div class="actions">
            {s.phase === 'opening' && (
              <button type="button" class="primary" onClick={() => throwDice(true)}>
                Throw for first move
              </button>
            )}
            {s.phase === 'roll' && (
              <button type="button" class="primary" onClick={() => throwDice(false)}>
                Roll dice
              </button>
            )}
            {s.phase === 'move' && (
              <>
                <button type="button" onClick={undo} disabled={game.history.length === 0}>
                  Undo
                </button>
                <button
                  type="button"
                  class="primary"
                  disabled={s.needed > 0 || rolling}
                  onClick={() => attempt(() => commit(endTurn(s), false))}
                >
                  {s.needed === 0 && game.history.length === 0 && !rolling ? 'Pass' : 'Done'}
                </button>
              </>
            )}
            {s.phase === 'over' && (
              <button
                type="button"
                class="primary"
                onClick={() => {
                  setGame(fresh(s.score));
                  setSelected(null);
                }}
              >
                Play again
              </button>
            )}
            <button type="button" onClick={() => navigate('#/nard?new=1')}>
              New game
            </button>
          </div>
          <p class="muted small nard-rotate">Turn your phone sideways for a bigger board.</p>
          <p class="muted small nard-help">
            Click a checker, then where it should go. A ring marks a move by several dice at once.
            Undo works until you press Done.
          </p>
          <ol class="poker-log" aria-label="Moves">
            {s.log.slice(-14).map((line, k) => (
              <li key={k}>{line}</li>
            ))}
          </ol>
        </aside>
      </div>
    </main>
  );
}
