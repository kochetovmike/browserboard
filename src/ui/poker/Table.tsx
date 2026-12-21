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
  preflop: 'Deal two cards face down to each player.',
  flop: 'Burn one card, then deal three to the board.',
  turn: 'Burn one card, then deal the fourth.',
  river: 'Burn one card, then deal the fifth.',
};

const potName = (s: TableState, k: number) =>
  s.pots.length === 1 ? 'Pot' : k === 0 ? 'Main pot' : `Side pot ${k}`;

export function PokerTable({ initial }: { initial: SavedState<TableState> }) {
  const [game, setGame] = useState(initial);
  const [error, setError] = useState<string | null>(null);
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
  const pot = potTotal(s);
  const dealt = s.phase === 'betting' || s.phase === 'showdown' ? boardCards(s.street) : 0;
  const hint =
    s.phase === 'betting'
      ? STREET_HINT[s.street]
      : s.phase === 'showdown'
        ? 'Showdown: reveal the hands and pick who won.'
        : s.phase === 'handOver'
          ? 'Collect the cards for the next hand.'
          : 'Game over.';
  const won = (i: number) => s.results.filter((r) => r.seat === i && !r.uncalled);
  const panelKey = `${s.hand}-${s.street}-${s.phase}-${s.toAct}-${game.history.length}`;

  return (
    <main class="play poker">
      <header class="play-header">
        <button type="button" class="ghost" onClick={() => navigate('#/')}>
          ← Games
        </button>
        <h1>Texas Hold'em</h1>
        <span class="muted poker-meta">
          Hand {s.hand} · Blinds {bigBlind / 2}/{bigBlind}
        </span>
        <span class="spacer" />
        <FullscreenButton />
      </header>

      <div class="play-layout poker-layout">
        <section class="poker-main" aria-label="Table">
          <div class="felt">
            <div class="felt-street">
              {s.phase === 'showdown' ? 'Showdown' : s.phase === 'betting' ? s.street : ''}
            </div>
            <div class="community" role="img" aria-label={`${dealt} community cards dealt`}>
              {[0, 1, 2, 3, 4].map((k) => (
                <span key={k} class={`pcard${k < dealt ? ' dealt' : ''}`} />
              ))}
            </div>
            <div class="felt-pot">
              Pot <strong>{pot}</strong>
            </div>
            <p class="felt-hint">{hint}</p>
          </div>

          <ol class="seats" aria-label="Players">
            {s.seats.map((p, i) => {
              const acting = i === s.toAct;
              const wins = won(i).reduce((sum, r) => sum + r.amount, 0);
              const status = p.out
                ? 'Out'
                : wins > 0 && (s.phase === 'handOver' || s.phase === 'gameOver')
                  ? `Won ${wins}`
                  : p.folded
                    ? 'Folded'
                    : p.allIn
                      ? 'All-in'
                      : acting
                        ? 'To act'
                        : '';
              const cls = [
                'seat',
                acting && 'acting',
                p.folded && 'folded',
                p.out && 'out',
                wins > 0 && 'winner',
              ]
                .filter(Boolean)
                .join(' ');
              return (
                <li key={p.name} class={cls} aria-current={acting ? 'true' : undefined}>
                  <div class="seat-top">
                    <span class="seat-name">{p.name}</span>
                    <span class="badges">
                      {!p.out && i === s.dealer && (
                        <span class="badge dealer" title="Dealer">
                          D
                        </span>
                      )}
                      {!p.out && i === s.sb && (
                        <span class="badge blind" title="Small blind">
                          SB
                        </span>
                      )}
                      {!p.out && i === s.bb && (
                        <span class="badge blind" title="Big blind">
                          BB
                        </span>
                      )}
                    </span>
                  </div>
                  <div class="seat-chips">{p.chips}</div>
                  <div class="seat-foot">
                    <span class="seat-status">{status}</span>
                    {p.bet > 0 && <span class="seat-bet">bet {p.bet}</span>}
                  </div>
                </li>
              );
            })}
          </ol>
        </section>

        <aside class="panel">
          {s.phase === 'betting' && (
            <ActionPanel key={panelKey} s={s} onAct={(a) => commit((t) => act(t, a))} />
          )}
          {s.phase === 'showdown' && (
            <ShowdownPanel key={panelKey} s={s} onAward={(w) => commit((t) => award(t, w))} />
          )}
          {s.phase === 'handOver' && (
            <>
              <p class="status" role="status">
                Hand {s.hand} is over
              </p>
              <button type="button" class="primary" onClick={() => commit(nextHand)}>
                Next hand
              </button>
            </>
          )}
          {s.phase === 'gameOver' && (
            <>
              <p class="status win" role="status">
                {s.seats.find((p) => !p.out)?.name} wins the game!
              </p>
              <button type="button" class="primary" onClick={() => navigate('#/poker?new=1')}>
                New game
              </button>
            </>
          )}
          {error && <p class="error">{error}</p>}

          <div class="actions">
            <button type="button" onClick={undo} disabled={game.history.length === 0}>
              Undo
            </button>
            {s.phase !== 'gameOver' && (
              <button type="button" onClick={() => navigate('#/poker?new=1')}>
                New game
              </button>
            )}
          </div>

          <ol class="poker-log" aria-label="Hand history">
            {s.log.map((line, k) => (
              <li key={k}>{line}</li>
            ))}
          </ol>
        </aside>
      </div>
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
  const allIn = (n: number) => (n === la.maxTo ? ' (all-in)' : '');

  return (
    <div class="action-panel">
      <p class="status" role="status" aria-live="polite">
        {p.name} to act
      </p>
      <p class="muted small">
        Stack {p.chips}
        {la.toCall > 0 ? ` · ${la.toCall} to call` : ''}
      </p>
      <div class="actions">
        <button type="button" onClick={() => onAct({ type: 'fold' })}>
          Fold
        </button>
        {la.canCheck ? (
          <button type="button" class="primary" onClick={() => onAct({ type: 'check' })}>
            Check
          </button>
        ) : (
          <button type="button" class="primary" onClick={() => onAct({ type: 'call' })}>
            Call {la.toCall}
            {la.toCall === p.chips ? ' (all-in)' : ''}
          </button>
        )}
      </div>

      {la.canRaise && (
        <div class="raise">
          <label for="raise-to">{opening ? 'Bet' : 'Raise to'}</label>
          <div class="raise-row">
            <input
              id="raise-to"
              type="number"
              min={la.minTo}
              max={la.maxTo}
              value={to}
              onInput={(e) => setTo(Number(e.currentTarget.value))}
              onBlur={() => setTo(clamp(to))}
            />
            <input
              type="range"
              aria-label="Bet size"
              min={la.minTo}
              max={la.maxTo}
              value={to}
              onInput={(e) => setTo(Number(e.currentTarget.value))}
            />
          </div>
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
          <button
            type="button"
            class="primary"
            disabled={!Number.isInteger(to) || to < la.minTo || to > la.maxTo}
            onClick={() => onAct({ type: 'raise', to })}
          >
            {opening ? 'Bet' : 'Raise to'} {to}
            {allIn(to)}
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
    <div class="showdown">
      <p class="status" role="status">
        Who won?
      </p>
      <p class="muted small">Select several players to split a pot.</p>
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
            <p class="muted small">Uncalled, returned to {s.seats[pot.eligible[0]].name}.</p>
          )}
        </fieldset>
      ))}
      <button type="button" class="primary" disabled={!ready} onClick={() => onAward(picks)}>
        Award {s.pots.length > 1 ? 'pots' : 'pot'}
      </button>
    </div>
  );
}
