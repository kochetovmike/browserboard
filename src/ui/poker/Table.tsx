import { useState } from 'preact/hooks';
import {
  type Action,
  act,
  award,
  boardCards,
  isContested,
  legalActions,
  nextHand,
  potTotal,
  type TableState,
} from '../../games/poker/table';
import { type SavedState, savePokerGame } from '../../session/storage';
import { FullscreenButton } from '../FullscreenButton';
import { navigate } from '../router';

const MAX_UNDO = 100;

const STREET_HINT = {
  preflop: 'Deal two cards face down to each player',
  flop: 'Burn one, deal three to the board',
  turn: 'Burn one, deal the turn',
  river: 'Burn one, deal the river',
};

const potName = (s: TableState, k: number) =>
  s.pots.length === 1 ? 'Pot' : k === 0 ? 'Main pot' : `Side pot ${k}`;

/**
 * Seat `i` of `n` on the table's oval, clockwise from the bottom centre. Only the unit
 * direction is set here; the oval's radii are CSS (`--rx`, `--ry`), so narrow screens can
 * pull seats inwards. `r` scales the radius (1 = the rail, smaller = towards the middle).
 */
function seatPos(i: number, n: number, r: number) {
  const a = Math.PI / 2 + (i * 2 * Math.PI) / n;
  return { '--cx': (r * Math.cos(a)).toFixed(4), '--cy': (r * Math.sin(a)).toFixed(4) };
}

export function PokerTable({ initial }: { initial: SavedState<TableState> }) {
  const [game, setGame] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [showLog, setShowLog] = useState(false);
  const s = game.state;

  const store = (g: SavedState<TableState>) => {
    setGame(g);
    savePokerGame(g);
    setError(null);
  };
  const commit = (fn: (s: TableState) => TableState) => {
    try {
      const next = fn(s);
      store({ state: next, history: [...game.history, s].slice(-MAX_UNDO), savedAt: Date.now() });
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const undo = () => {
    const h = game.history;
    if (h.length) store({ state: h[h.length - 1], history: h.slice(0, -1), savedAt: Date.now() });
  };

  const { bigBlind } = s.config;
  const n = s.seats.length;
  const pot = potTotal(s);
  const dealt = s.phase === 'betting' || s.phase === 'showdown' ? boardCards(s.street) : 0;
  const street =
    s.phase === 'showdown'
      ? 'Showdown'
      : s.phase === 'betting'
        ? s.street[0].toUpperCase() + s.street.slice(1)
        : s.phase === 'handOver'
          ? 'Hand over'
          : 'Game over';
  const hint =
    s.phase === 'betting'
      ? STREET_HINT[s.street]
      : s.phase === 'showdown'
        ? 'Reveal the hands'
        : s.phase === 'handOver'
          ? 'Collect the cards'
          : '';
  const winnings = (i: number) =>
    s.results.filter((r) => r.seat === i && !r.uncalled).reduce((sum, r) => sum + r.amount, 0);
  const panelKey = `${s.hand}-${s.street}-${s.phase}-${s.toAct}-${game.history.length}`;
  const ended = s.phase === 'handOver' || s.phase === 'gameOver';

  return (
    <main class="poker-full">
      <header class="poker-bar">
        <button type="button" class="ghost" onClick={() => navigate('#/')}>
          ← Games
        </button>
        <h1>Texas Hold'em</h1>
        <span class="poker-meta">
          Hand {s.hand} · Blinds {bigBlind / 2}/{bigBlind}
        </span>
        <span class="spacer" />
        <button type="button" class="ghost" onClick={undo} disabled={game.history.length === 0}>
          Undo
        </button>
        <button
          type="button"
          class="ghost"
          aria-expanded={showLog}
          onClick={() => setShowLog(!showLog)}
        >
          History
        </button>
        <button type="button" class="ghost" onClick={() => navigate('#/poker?new=1')}>
          New game
        </button>
        <FullscreenButton />
      </header>

      <section class="poker-stage" aria-label="Table">
        <div class="ptable">
          <div class="ptable-felt" />
          <div class="ptable-center">
            <div class="pstreet">{street}</div>
            <div class="community" role="img" aria-label={`${dealt} community cards dealt`}>
              {[0, 1, 2, 3, 4].map((k) => (
                <span key={k} class={`pcard${k < dealt ? ' dealt' : ''}`} />
              ))}
            </div>
            <div class="ppot">
              <span class="chip-icon" aria-hidden="true" />
              <span>
                Pot <strong>{pot}</strong>
              </span>
            </div>
            {hint && <div class="phint">{hint}</div>}
          </div>

          {s.seats.map((p, i) => {
            const acting = i === s.toAct;
            const wins = winnings(i);
            const status = p.out
              ? 'Out'
              : ended && wins > 0
                ? `Wins ${wins}`
                : p.folded
                  ? 'Folded'
                  : p.allIn
                    ? 'All-in'
                    : acting
                      ? 'Thinking…'
                      : '';
            const cls = [
              'pseat',
              acting && 'acting',
              p.folded && 'folded',
              p.out && 'out',
              ended && wins > 0 && 'winner',
            ]
              .filter(Boolean)
              .join(' ');
            return (
              <div key={p.name}>
                <div
                  class={cls}
                  style={seatPos(i, n, 1)}
                  aria-current={acting ? 'true' : undefined}
                >
                  <div class="pavatar" aria-hidden="true">
                    {p.name.slice(0, 1).toUpperCase()}
                  </div>
                  <div class="pseat-body">
                    <div class="pseat-name">{p.name}</div>
                    <div class="pseat-chips">{p.chips}</div>
                    <div class="pseat-status">{status}</div>
                  </div>
                  {!p.out && (i === s.dealer || i === s.sb || i === s.bb) && (
                    <div class="pbadges">
                      {i === s.dealer && (
                        <span class="badge dealer" title="Dealer">
                          D
                        </span>
                      )}
                      {i === s.sb && (
                        <span class="badge blind" title="Small blind">
                          SB
                        </span>
                      )}
                      {i === s.bb && (
                        <span class="badge blind" title="Big blind">
                          BB
                        </span>
                      )}
                    </div>
                  )}
                </div>
                {p.bet > 0 && (
                  <div class="pbet" style={seatPos(i, n, 0.62)}>
                    <span class="chip-icon" aria-hidden="true" />
                    {p.bet}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <footer class="poker-dock">
        {s.phase === 'betting' && (
          <ActionPanel key={panelKey} s={s} onAct={(a) => commit((t) => act(t, a))} />
        )}
        {s.phase === 'showdown' && (
          <ShowdownPanel key={panelKey} s={s} onAward={(w) => commit((t) => award(t, w))} />
        )}
        {s.phase === 'handOver' && (
          <div class="dock-row">
            <p class="dock-title" role="status">
              {s.results
                .filter((r) => !r.uncalled)
                .map((r) => `${s.seats[r.seat].name} wins ${r.amount}`)
                .join(' · ') || `Hand ${s.hand} is over`}
            </p>
            <button type="button" class="primary big" onClick={() => commit(nextHand)}>
              Next hand
            </button>
          </div>
        )}
        {s.phase === 'gameOver' && (
          <div class="dock-row">
            <p class="dock-title win" role="status">
              🏆 {s.seats.find((p) => !p.out)?.name} wins the game!
            </p>
            <button type="button" class="primary big" onClick={() => navigate('#/poker?new=1')}>
              New game
            </button>
          </div>
        )}
        {error && <p class="error">{error}</p>}
      </footer>

      {showLog && (
        <aside class="poker-drawer" aria-label="Hand history">
          <div class="drawer-head">
            <h2>Hand {s.hand}</h2>
            <button type="button" class="ghost" onClick={() => setShowLog(false)}>
              Close
            </button>
          </div>
          <ol class="poker-log">
            {s.log.map((line, k) => (
              <li key={k}>{line}</li>
            ))}
          </ol>
        </aside>
      )}
    </main>
  );
}

function ActionPanel({ s, onAct }: { s: TableState; onAct: (a: Action) => void }) {
  // biome-ignore lint/style/noNonNullAssertion: rendered only while betting
  const la = legalActions(s)!;
  const p = s.seats[la.seat];
  const [to, setTo] = useState(la.minTo);
  const clamp = (v: number) => Math.max(la.minTo, Math.min(la.maxTo, Math.round(v)));
  const potRaise = (f: number) => clamp(s.currentBet + f * (potTotal(s) + la.toCall));
  const opening = s.currentBet === 0;
  const valid = Number.isInteger(to) && to >= la.minTo && to <= la.maxTo;

  return (
    <div class="dock-action">
      <div class="dock-who">
        <p class="dock-title" role="status" aria-live="polite">
          {p.name}
        </p>
        <p class="dock-sub">
          Stack {p.chips}
          {la.toCall > 0 ? ` · ${la.toCall} to call` : ''}
        </p>
      </div>

      <div class="dock-main">
        <button type="button" class="big fold" onClick={() => onAct({ type: 'fold' })}>
          Fold
        </button>
        {la.canCheck ? (
          <button type="button" class="big primary" onClick={() => onAct({ type: 'check' })}>
            Check
          </button>
        ) : (
          <button type="button" class="big primary" onClick={() => onAct({ type: 'call' })}>
            {la.toCall === p.chips ? `All-in ${la.toCall}` : `Call ${la.toCall}`}
          </button>
        )}
      </div>

      {la.canRaise && (
        <div class="dock-raise">
          <div class="quick">
            <button type="button" onClick={() => setTo(la.minTo)}>
              Min
            </button>
            <button type="button" onClick={() => setTo(potRaise(0.5))}>
              ½ pot
            </button>
            <button type="button" onClick={() => setTo(potRaise(1))}>
              Pot
            </button>
            <button type="button" onClick={() => setTo(la.maxTo)}>
              All-in
            </button>
          </div>
          <div class="raise-row">
            <input
              type="range"
              aria-label="Bet size"
              min={la.minTo}
              max={la.maxTo}
              value={to}
              onInput={(e) => setTo(Number(e.currentTarget.value))}
            />
            <input
              type="number"
              aria-label={opening ? 'Bet amount' : 'Raise to'}
              min={la.minTo}
              max={la.maxTo}
              value={to}
              onInput={(e) => setTo(Number(e.currentTarget.value))}
              onBlur={() => setTo(clamp(to))}
            />
          </div>
          <button
            type="button"
            class="big raise"
            disabled={!valid}
            onClick={() => onAct({ type: 'raise', to })}
          >
            {to === la.maxTo ? `All-in ${to}` : `${opening ? 'Bet' : 'Raise to'} ${to}`}
          </button>
        </div>
      )}
    </div>
  );
}

function ShowdownPanel({ s, onAward }: { s: TableState; onAward: (w: number[][]) => void }) {
  const [picks, setPicks] = useState<number[][]>(() =>
    s.pots.map((pot) => (isContested(pot) ? [] : pot.eligible)),
  );

  const toggle = (k: number, seat: number) => {
    const next = picks.map((w) => [...w]);
    if (next[k].includes(seat)) {
      next[k] = next[k].filter((i) => i !== seat);
    } else {
      next[k].push(seat);
      // The best hand also takes every later side pot it is in, unless already decided.
      s.pots.forEach((pot, j) => {
        if (j > k && isContested(pot) && pot.eligible.includes(seat) && next[j].length === 0) {
          next[j] = [seat];
        }
      });
    }
    setPicks(next);
  };
  const ready = picks.every((w) => w.length > 0);

  return (
    <div class="dock-showdown">
      <div class="dock-who">
        <p class="dock-title" role="status">
          Who won?
        </p>
        <p class="dock-sub">Pick several players to split a pot</p>
      </div>
      <div class="pots">
        {s.pots.map((pot, k) => (
          <fieldset key={k} class="pot">
            <legend>
              {potName(s, k)} · {pot.amount}
            </legend>
            {isContested(pot) ? (
              <div class="pot-players">
                {pot.eligible.map((i) => (
                  <button
                    key={i}
                    type="button"
                    class={picks[k].includes(i) ? 'picked' : ''}
                    aria-pressed={picks[k].includes(i)}
                    onClick={() => toggle(k, i)}
                  >
                    {s.seats[i].name}
                  </button>
                ))}
              </div>
            ) : (
              <p class="dock-sub">Uncalled, back to {s.seats[pot.eligible[0]].name}</p>
            )}
          </fieldset>
        ))}
      </div>
      <button type="button" class="big primary" disabled={!ready} onClick={() => onAward(picks)}>
        Award {s.pots.length > 1 ? 'pots' : 'pot'}
      </button>
    </div>
  );
}
