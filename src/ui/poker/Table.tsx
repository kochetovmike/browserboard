import { useEffect, useRef, useState } from 'preact/hooks';
import { chooseAction } from '../../games/poker/ai';
import {
  type Action,
  act,
  aiLevel,
  award,
  boardCards,
  handOf,
  isContested,
  legalActions,
  nextHand,
  potTotal,
  suggestWinners,
  type TableState,
} from '../../games/poker/table';
import { type SavedState, savePokerGame } from '../../session/storage';
import { FullscreenButton } from '../FullscreenButton';
import { navigate } from '../router';
import { PlayingCard } from './PlayingCard';

const MAX_UNDO = 100;

const STREET_HINT = {
  preflop: 'Deal two cards face down to each player',
  flop: 'Burn one, deal three to the board',
  turn: 'Burn one, deal the turn',
  river: 'Burn one, deal the river',
};

const DOUBLE_TAP_MS = 450;
/** Pause before a computer acts, so people can follow the table. */
const AI_DELAY_MS = 750;

/**
 * Portrait only: vertical shift of the table centre (board, pot), in units of the oval's
 * vertical radius, so it sits between rows of seats. Indexed by player count.
 */
const PORTRAIT_CENTER_DY = [0, 0, 0, 0, -0.4, -0.25, 0, 0.2, -0.35];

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
  /** Seat whose hole cards are on screen, or null. */
  const [peek, setPeek] = useState<number | null>(null);
  const lastTap = useRef({ seat: -1, at: 0 });
  const s = game.state;
  const cards = s.cards;

  /** Reveal a seat's cards on the second tap within DOUBLE_TAP_MS (dblclick is unreliable on touch). */
  const tapCards = (seat: number) => {
    const now = Date.now();
    const t = lastTap.current;
    if (t.seat === seat && now - t.at < DOUBLE_TAP_MS) {
      lastTap.current = { seat: -1, at: 0 };
      setPeek(seat);
    } else {
      lastTap.current = { seat, at: now };
    }
  };

  const store = (g: SavedState<TableState>) => {
    setGame(g);
    if (g.state.hand !== s.hand) setPeek(null);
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
  const aiTurn = (t: TableState) => t.phase === 'betting' && aiLevel(t, t.toAct) !== null;
  /** Step back to the last decision a human made, skipping the computers' moves after it. */
  const undo = () => {
    const h = [...game.history];
    let prev = h.pop();
    while (prev && aiTurn(prev) && h.length) prev = h.pop();
    if (prev && !aiTurn(prev)) store({ state: prev, history: h, savedAt: Date.now() });
  };
  const canUndo = game.history.some((t) => !aiTurn(t));

  useEffect(() => {
    if (!aiTurn(s)) return;
    const level = aiLevel(s, s.toAct) ?? 3;
    const id = setTimeout(() => commit((t) => act(t, chooseAction(t, level))), AI_DELAY_MS);
    return () => clearTimeout(id);
  });

  const { bigBlind } = s.config;
  const n = s.seats.length;
  const pot = potTotal(s);
  const dealt = cards
    ? cards.board.length
    : s.phase === 'betting' || s.phase === 'showdown'
      ? boardCards(s.street)
      : 0;
  // After a showdown, live hands stay face up until the next deal.
  const shown = cards !== undefined && s.log.includes('Showdown');
  const street =
    s.phase === 'showdown'
      ? 'Showdown'
      : s.phase === 'betting'
        ? s.street[0].toUpperCase() + s.street.slice(1)
        : s.phase === 'handOver'
          ? 'Hand over'
          : 'Game over';
  const hint = cards
    ? s.phase === 'betting'
      ? 'Double-tap your cards to look at them'
      : s.phase === 'showdown'
        ? 'Best hand pre-selected below'
        : ''
    : s.phase === 'betting'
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
          {cards && ` · Shoe ${cards.shoe.length}`}
        </span>
        <span class="spacer" />
        <button type="button" class="ghost" onClick={undo} disabled={!canUndo}>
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
        <div class="ptable" style={{ '--center-dy': PORTRAIT_CENTER_DY[n] ?? 0 }}>
          <div class="ptable-felt" />
          <div class="ptable-center">
            <div class="pstreet">{street}</div>
            <div class="community" role="img" aria-label={`${dealt} community cards dealt`}>
              {[0, 1, 2, 3, 4].map((k) =>
                cards && k < dealt ? (
                  <PlayingCard key={k} card={cards.board[k]} />
                ) : (
                  <span key={k} class={`pcard${k < dealt ? ' dealt' : ''}`} />
                ),
              )}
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
            const hole = cards?.hole[i];
            const holding = hole && !p.out && !p.folded;
            const level = aiLevel(s, i);
            const faceUp = holding && shown;
            const made = faceUp ? handOf(s, i) : null;
            // Cards sit on the table side of the seat: below seats at the top, above the rest.
            const holeSide = Math.sin(Math.PI / 2 + (i * 2 * Math.PI) / n) < -0.3 ? ' below' : '';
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
                    <div class="pseat-name">
                      {level !== null && (
                        <span class="ai-tag" title={`Computer, level ${level}`}>
                          AI {level}
                        </span>
                      )}{' '}
                      {p.name}
                    </div>
                    <div class="pseat-chips">{p.chips}</div>
                    <div class="pseat-status">{made ? made.name : status}</div>
                  </div>
                  {holding &&
                    (faceUp ? (
                      <div class={`phole up${holeSide}`}>
                        <PlayingCard card={hole[0]} class="small" />
                        <PlayingCard card={hole[1]} class="small" />
                      </div>
                    ) : level !== null ? (
                      <div class={`phole${holeSide}`} aria-hidden="true">
                        <PlayingCard class="small" />
                        <PlayingCard class="small tilt" />
                      </div>
                    ) : (
                      <button
                        type="button"
                        class={`phole${holeSide}`}
                        title={`Double-tap to show ${p.name}'s cards`}
                        aria-label={`${p.name}'s cards: double-tap to show`}
                        onClick={() => tapCards(i)}
                      >
                        <PlayingCard class="small" />
                        <PlayingCard class="small tilt" />
                      </button>
                    ))}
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
        {aiTurn(s) && (
          <div class="dock-row">
            <p class="dock-title" role="status" aria-live="polite">
              {s.seats[s.toAct].name} is thinking…
            </p>
          </div>
        )}
        {s.phase === 'betting' && !aiTurn(s) && (
          <ActionPanel
            key={panelKey}
            s={s}
            onAct={(a) => commit((t) => act(t, a))}
            onTapCards={cards ? tapCards : undefined}
          />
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

      {peek !== null && cards?.hole[peek] && (
        <Peek s={s} seat={peek} onClose={() => setPeek(null)} />
      )}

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

/** Full-screen private view of one player's hole cards. */
function Peek({ s, seat, onClose }: { s: TableState; seat: number; onClose: () => void }) {
  const hole = s.cards?.hole[seat] ?? [];
  const made = handOf(s, seat);
  const hide = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    hide.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape is handled on the document and Hide has focus
    <div
      class="peek-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Your cards"
      onClick={onClose}
    >
      <div class="peek-box">
        <p class="peek-name">{s.seats[seat].name}</p>
        <div class="peek-cards">
          {hole.map((c, k) => (
            <PlayingCard key={k} card={c} class="big" />
          ))}
        </div>
        {made && <p class="peek-hand">{made.name}</p>}
        <p class="muted small">
          Only {s.seats[seat].name} should be looking. Tap anywhere to hide.
        </p>
        <button type="button" class="big primary" ref={hide} onClick={onClose}>
          Hide
        </button>
      </div>
    </div>
  );
}

function ActionPanel({
  s,
  onAct,
  onTapCards,
}: {
  s: TableState;
  onAct: (a: Action) => void;
  onTapCards?: (seat: number) => void;
}) {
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
        {onTapCards && (
          <button type="button" class="peek-btn" onClick={() => onTapCards(la.seat)}>
            <span class="mini-backs" aria-hidden="true">
              <PlayingCard class="mini" />
              <PlayingCard class="mini" />
            </span>
            Double-tap: my cards
          </button>
        )}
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
  const suggested = suggestWinners(s);
  const [picks, setPicks] = useState<number[][]>(() =>
    s.pots.map((pot, k) => (isContested(pot) ? (suggested?.[k] ?? []) : pot.eligible)),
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
        <p class="dock-sub">
          {suggested
            ? 'Best hand pre-selected; tap to change'
            : 'Pick several players to split a pot'}
        </p>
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
                    {suggested && <span class="pot-hand">{handOf(s, i)?.name}</span>}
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
