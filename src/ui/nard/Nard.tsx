import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { rollTwo } from '../../games/nard/dice';
import {
  configOf,
  endTurn,
  legalRoutes,
  legalSteps,
  matchWinner,
  type NardState,
  OFF,
  openingRoll,
  pipCount,
  play,
  type Route,
  rematch,
  roll,
  SIDE_NAMES,
} from '../../games/nard/nard';
import { type SavedState, saveNardGame } from '../../session/storage';
import { BackButton } from '../BackButton';
import { T, TX } from '../Fixed';
import { FullscreenButton } from '../FullscreenButton';
import { type Msg, t, tx } from '../i18n';
import { navigate } from '../router';
import { Die } from './Dice';
import { NardBoard } from './NardBoard';
import { NardSetup } from './Setup';
import { loadNard, loadPrefs, savePrefs } from './saved';
import { useNardView } from './view';

const ROLL_MS = 650;
const MAIN_LABELS: [Msg][] = [
  ['Throw for first move'],
  ['Roll dice'],
  ['Pass'],
  ['Done'],
  ['Play again'],
];

/** `#/nard` continues the saved game; `#/nard?new=1` (or no save) shows the setup. */
export function Nard({ setup }: { setup: boolean }) {
  const saved = setup ? null : loadNard();
  return saved ? <NardTable initial={saved} /> : <NardSetup />;
}

function NardTable({ initial }: { initial: SavedState<NardState> }) {
  const [game, setGame] = useState(initial);
  const [look, setLook] = useState(loadPrefs);
  const view = useNardView(look.upright);
  const turnPage = () => {
    const next = { ...look, upright: !look.upright };
    setLook(next);
    savePrefs(next);
  };
  const [selected, setSelected] = useState<number | null>(null);
  const [spin, setSpin] = useState(0);
  const [rolling, setRolling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const s = game.state;
  const config = configOf(s);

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
  if (s.phase === 'opening') status = t('Each side throws one die: the higher starts');
  else if (s.phase === 'roll') status = t('{side} to roll', { side });
  else if (s.phase === 'over') {
    const winner = { side: SIDE_NAMES[s.winner ?? 0] };
    if (matchWinner(s) !== null) status = t('{side} wins the match!', winner);
    else if (s.mars) status = t('{side} wins with a mars (2 points)!', winner);
    else status = t('{side} wins!', winner);
  } else if (rolling) status = t('{side} rolls…', { side });
  else if (s.needed > 0)
    status =
      s.needed === 1
        ? t('{side} to move · 1 die to play', { side })
        : t('{side} to move · {n} dice to play', { side, n: s.needed });
  else if (game.history.length) status = t('{side}: turn complete, press Done', { side });
  else status = t('{side} cannot move, press Pass', { side });

  const dice = () => {
    // An empty row keeps its height, so the buttons below never move.
    const empty = <div class="dice-row" />;
    if (s.phase === 'opening' || (s.phase === 'roll' && s.dice === null)) {
      if (!s.opening) return empty;
      return (
        <div class="dice-row">
          <Die
            value={s.opening[0]}
            spin={spin}
            tone="light"
            label={`${t('White')} ${s.opening[0]}`}
          />
          <Die
            value={s.opening[1]}
            spin={spin}
            tone="dark"
            label={`${t('Black')} ${s.opening[1]}`}
          />
        </div>
      );
    }
    if (!s.dice) return empty;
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

  /** The one main button of each phase; it stays in one place and changes its label. */
  const mainButton = (): { label: Msg; run: () => void; disabled?: boolean } => {
    switch (s.phase) {
      case 'opening':
        return { label: 'Throw for first move', run: () => throwDice(true) };
      case 'roll':
        return { label: 'Roll dice', run: () => throwDice(false) };
      case 'move':
        return {
          label: s.needed === 0 && game.history.length === 0 && !rolling ? 'Pass' : 'Done',
          run: () => attempt(() => commit(endTurn(s), false)),
          disabled: s.needed > 0 || rolling,
        };
      case 'over':
        return {
          label: 'Play again',
          run: () => {
            commit(rematch(s), false);
          },
        };
    }
  };
  const main = mainButton();

  const pips = (side: 0 | 1) => (
    <>
      <span class="pips-long">
        {T('{n} pips · {off} off', { n: pipCount(s, side), off: s.off[side] })}
      </span>
      <span class="pips-short">
        {TX(`${pipCount(s, side)} · ${s.off[side]}/${config.checkers}`)}
      </span>
    </>
  );

  return (
    <main
      class={`play nard${view.wide ? ' wide' : ''}${view.compact ? ' compact' : ''}${view.turned ? ' turned' : ''}`}
      data-board={look.board}
      data-pieces={look.pieces}
    >
      <header class="play-header">
        <BackButton />
        <h1>{T('Nard')}</h1>
        <span class="muted poker-meta spaced">
          <span class="score-side">{T('White')}</span>
          {TX(`${s.score[0]} : ${s.score[1]}`)}
          <span class="score-side">{T('Black')}</span>
          {config.target > 0 && T('· to {n}', { n: config.target })}
        </span>
        <span class="spacer" />
        {view.canTurn && (
          <button
            type="button"
            class="ghost fullscreen"
            aria-label={t('Turn the page')}
            title={t('Turn the page')}
            onClick={turnPage}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M3 12h10v9H3zM8 8V3h9v8M13 3h1M14 8l3 3 3-3" />
            </svg>
          </button>
        )}
        <FullscreenButton landscape />
      </header>

      <div class="play-layout nard-layout">
        <section class="board-col nard-col" aria-label={t('Board')}>
          <div
            class={`player${s.turn === 1 && s.phase !== 'opening' && s.phase !== 'over' ? ' active' : ''}`}
          >
            <span class="swatch checkers-0" aria-hidden="true" />
            <span class="player-name">{T('Black')}</span>
            <span class="player-side">{pips(1)}</span>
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
            <span class="player-name">{T('White')}</span>
            <span class="player-side">{pips(0)}</span>
          </div>
        </section>

        <aside class="panel">
          <p class={`status${s.phase === 'over' ? ' win' : ''}`} role="status" aria-live="polite">
            {status}
          </p>
          {dice()}
          <div class="actions nard-actions">
            <button type="button" class="primary" disabled={main.disabled} onClick={main.run}>
              {T(main.label, undefined, MAIN_LABELS)}
            </button>
            <button
              type="button"
              onClick={undo}
              disabled={s.phase !== 'move' || game.history.length === 0}
            >
              {T('Undo')}
            </button>
          </div>
          {error && <p class="error">{tx(error)}</p>}
          <p class="muted small nard-help">
            {T(
              'Click a checker, then where it should go. A ring marks a move by several dice at once. Undo works until you press Done.',
            )}
          </p>
          <ol class="poker-log" aria-label={t('Moves')}>
            {s.log.slice(-14).map((line, k) => (
              <li key={k}>{tx(line)}</li>
            ))}
          </ol>
          {/* Out of the way of the buttons used every turn. */}
          <button type="button" class="ghost nard-new" onClick={() => navigate('#/nard?new=1')}>
            {T('New game')}
          </button>
        </aside>
      </div>
    </main>
  );
}
