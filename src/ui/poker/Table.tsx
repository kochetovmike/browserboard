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
  type LegalActions,
  legalActions,
  nextHand,
  potTotal,
  suggestWinners,
  type TableState,
  totalChips,
} from '../../games/poker/table';
import { type SavedState, savePokerGame } from '../../session/storage';
import { BackButton } from '../BackButton';
import { slot, T, TX } from '../Fixed';
import { FullscreenButton } from '../FullscreenButton';
import { type Msg, t, tx } from '../i18n';
import { navigate } from '../router';
import { PlayingCard } from './PlayingCard';

const MAX_UNDO = 100;

const STREET_HINT = {
  preflop: 'Deal two cards face down to each player',
  flop: 'Burn one, deal three to the board',
  turn: 'Burn one, deal the turn',
  river: 'Burn one, deal the river',
} as const;

/** Every hint a mode can show: the hint's place is kept so the pot and board never move. */
const CARD_HINTS: [Msg][] = [
  ['Double-tap your cards to look at them'],
  ['Best hand pre-selected below'],
];
const DECK_HINTS: [Msg][] = [
  ...Object.values(STREET_HINT).map((h): [Msg] => [h]),
  ['Reveal the hands'],
  ['Collect the cards'],
];

const STREET_TITLES: [Msg][] = [
  ['Preflop'],
  ['Flop'],
  ['Turn'],
  ['River'],
  ['Showdown'],
  ['Hand over'],
  ['Game over'],
];

const DOUBLE_TAP_MS = 450;
/** Pause before a computer acts, so people can follow the table. */
const AI_DELAY_MS = 750;

/**
 * Portrait only: vertical shift of the table centre (board, pot), in units of the oval's
 * vertical radius, so it sits between rows of seats. Indexed by player count.
 */
const PORTRAIT_CENTER_DY = [0, 0, 0, 0, -0.4, -0.25, 0, 0.2, -0.35];

const potName = (s: TableState, k: number) =>
  s.pots.length === 1 ? t('Pot') : k === 0 ? t('Main pot') : t('Side pot {n}', { n: k });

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
    const last = lastTap.current;
    if (last.seat === seat && now - last.at < DOUBLE_TAP_MS) {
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
  const aiTurn = (g: TableState) => g.phase === 'betting' && aiLevel(g, g.toAct) !== null;
  /** Step back to the last decision a human made, skipping the computers' moves after it. */
  const undo = () => {
    const h = [...game.history];
    let prev = h.pop();
    while (prev && aiTurn(prev) && h.length) prev = h.pop();
    if (prev && !aiTurn(prev)) store({ state: prev, history: h, savedAt: Date.now() });
  };
  const canUndo = game.history.some((g) => !aiTurn(g));

  useEffect(() => {
    if (!aiTurn(s)) return;
    const level = aiLevel(s, s.toAct) ?? 3;
    const id = setTimeout(() => commit((g) => act(g, chooseAction(g, level))), AI_DELAY_MS);
    return () => clearTimeout(id);
  });

  const la = legalActions(s);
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
      ? t('Showdown')
      : s.phase === 'betting'
        ? tx(s.street[0].toUpperCase() + s.street.slice(1))
        : s.phase === 'handOver'
          ? t('Hand over')
          : t('Game over');
  const hint = cards
    ? s.phase === 'betting'
      ? t('Double-tap your cards to look at them')
      : s.phase === 'showdown'
        ? t('Best hand pre-selected below')
        : ''
    : s.phase === 'betting'
      ? t(STREET_HINT[s.street])
      : s.phase === 'showdown'
        ? t('Reveal the hands')
        : s.phase === 'handOver'
          ? t('Collect the cards')
          : '';
  const winnings = (i: number) =>
    s.results.filter((r) => r.seat === i && !r.uncalled).reduce((sum, r) => sum + r.amount, 0);
  const panelKey = `${s.hand}-${s.street}-${s.phase}-${s.toAct}-${game.history.length}`;
  const ended = s.phase === 'handOver' || s.phase === 'gameOver';

  return (
    <main class="poker-full">
      <header class="poker-bar">
        <BackButton />
        <h1>{T("Texas Hold'em")}</h1>
        <span class="poker-meta spaced">
          {T('Hand {n}', { n: s.hand })}
          {TX('·')}
          {T('Blinds {a}/{b}', { a: bigBlind / 2, b: bigBlind })}
          {cards && TX('·')}
          {cards && T('Shoe {n}', { n: cards.shoe.length }, [['Shoe {n}', { n: 312 }]])}
        </span>
        <span class="spacer" />
        <button type="button" class="ghost" onClick={undo} disabled={!canUndo}>
          {T('Undo')}
        </button>
        <button
          type="button"
          class="ghost"
          aria-expanded={showLog}
          onClick={() => setShowLog(!showLog)}
        >
          {T('History')}
        </button>
        <button type="button" class="ghost" onClick={() => navigate('#/poker?new=1')}>
          {T('New game')}
        </button>
        <FullscreenButton />
      </header>

      <section class="poker-stage" aria-label={t('Table')}>
        <div class="ptable" style={{ '--center-dy': PORTRAIT_CENTER_DY[n] ?? 0 }}>
          <div class="ptable-felt" />
          <div class="ptable-center">
            <div class="pstreet">{slot(street, STREET_TITLES)}</div>
            <div
              class="community"
              role="img"
              aria-label={t('{n} community cards dealt', { n: dealt })}
            >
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
              <span class="spaced">
                {T('Pot')} <strong>{TX(String(pot))}</strong>
              </span>
            </div>
            <div class="phint">{slot(hint, cards ? CARD_HINTS : DECK_HINTS)}</div>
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
              ? t('Out')
              : ended && wins > 0
                ? t('Wins {n}', { n: wins })
                : p.folded
                  ? t('Folded')
                  : p.allIn
                    ? t('All-in')
                    : acting
                      ? t('Thinking…')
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
                        <span class="ai-tag" title={t('Computer, level {n}', { n: level })}>
                          {T('AI')} {level}
                        </span>
                      )}{' '}
                      {p.name}
                    </div>
                    <div class="pseat-chips">{p.chips}</div>
                    <div class={`pseat-status${made ? ' made' : ''}`}>
                      {made ? tx(made.name) : status}
                    </div>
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
                        title={t("Double-tap to show {name}'s cards", { name: p.name })}
                        aria-label={t("{name}'s cards: double-tap to show", { name: p.name })}
                        onClick={() => tapCards(i)}
                      >
                        <PlayingCard class="small" />
                        <PlayingCard class="small tilt" />
                      </button>
                    ))}
                  {!p.out && (i === s.dealer || i === s.sb || i === s.bb) && (
                    <div class="pbadges">
                      {i === s.dealer && (
                        <span class="badge dealer" title={t('Dealer')}>
                          D
                        </span>
                      )}
                      {i === s.sb && (
                        <span class="badge blind" title={t('Small blind')}>
                          SB
                        </span>
                      )}
                      {i === s.bb && (
                        <span class="badge blind" title={t('Big blind')}>
                          BB
                        </span>
                      )}
                    </div>
                  )}
                </div>
                {p.bet > 0 && (
                  <div class="pbet" style={seatPos(i, n, 0.62)}>
                    <span class="chip-icon" aria-hidden="true" />
                    {TX(String(p.bet))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <footer class="poker-dock">
        {/* Invisible: keeps the dock as tall as the full betting panel in every phase, so the
            table above it never changes size. */}
        <div class="dock-sizer" aria-hidden="true" inert>
          <ActionPanel s={s} la={fullPanel(s)} onAct={() => {}} onTapCards={cards && (() => {})} />
        </div>
        {aiTurn(s) && (
          <div class="dock-row">
            <p class="dock-title" role="status" aria-live="polite">
              {t('{name} is thinking…', { name: s.seats[s.toAct].name })}
            </p>
          </div>
        )}
        {la && !aiTurn(s) && (
          <ActionPanel
            key={panelKey}
            s={s}
            la={la}
            onAct={(a) => commit((g) => act(g, a))}
            onTapCards={cards ? tapCards : undefined}
          />
        )}
        {s.phase === 'showdown' && (
          <ShowdownPanel key={panelKey} s={s} onAward={(w) => commit((g) => award(g, w))} />
        )}
        {s.phase === 'handOver' && (
          <div class="dock-row">
            <p class="dock-title" role="status">
              {s.results
                .filter((r) => !r.uncalled)
                .map((r) => t('{name} wins {n}', { name: s.seats[r.seat].name, n: r.amount }))
                .join(' · ') || t('Hand {n} is over', { n: s.hand })}
            </p>
            <button type="button" class="primary big" onClick={() => commit(nextHand)}>
              {T('Next hand')}
            </button>
          </div>
        )}
        {s.phase === 'gameOver' && (
          <div class="dock-row">
            <p class="dock-title win" role="status">
              🏆 {t('{name} wins the game!', { name: s.seats.find((p) => !p.out)?.name ?? '' })}
            </p>
            <button type="button" class="primary big" onClick={() => navigate('#/poker?new=1')}>
              {T('New game')}
            </button>
          </div>
        )}
        {error && <p class="error">{tx(error)}</p>}
      </footer>

      {peek !== null && cards?.hole[peek] && (
        <Peek s={s} seat={peek} onClose={() => setPeek(null)} />
      )}

      {showLog && (
        <aside class="poker-drawer" aria-label={t('Hand history')}>
          <div class="drawer-head">
            <h2>{t('Hand {n}', { n: s.hand })}</h2>
            <button type="button" class="ghost" onClick={() => setShowLog(false)}>
              {T('Close')}
            </button>
          </div>
          <ol class="poker-log">
            {s.log.map((line, k) => (
              <li key={k}>{tx(line)}</li>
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
      aria-label={t('Your cards')}
      onClick={onClose}
    >
      <div class="peek-box">
        <p class="peek-name">{s.seats[seat].name}</p>
        <div class="peek-cards">
          {hole.map((c, k) => (
            <PlayingCard key={k} card={c} class="big" />
          ))}
        </div>
        {made && <p class="peek-hand">{tx(made.name)}</p>}
        <p class="muted small">
          {t('Only {name} should be looking. Tap anywhere to hide.', { name: s.seats[seat].name })}
        </p>
        <button type="button" class="big primary" ref={hide} onClick={onClose}>
          {T('Hide')}
        </button>
      </div>
    </div>
  );
}

/** The largest betting panel this table can need: every button, with the longest numbers. */
function fullPanel(s: TableState): LegalActions {
  const n = totalChips(s);
  return { seat: 0, toCall: n, canCheck: false, canRaise: true, minTo: n, maxTo: n };
}

function ActionPanel({
  s,
  la,
  onAct,
  onTapCards,
}: {
  s: TableState;
  la: LegalActions;
  onAct: (a: Action) => void;
  onTapCards?: (seat: number) => void;
}) {
  /** Numbers change while people play: labels keep room for the largest. */
  const max = { n: totalChips(s) };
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
        <p class="dock-sub spaced">
          {T('Stack {n}', { n: p.chips }, [['Stack {n}', max]])}{' '}
          {slot(la.toCall > 0 ? t('· {n} to call', { n: la.toCall }) : '', [
            ['· {n} to call', max],
          ])}
        </p>
        {onTapCards && (
          <button type="button" class="peek-btn" onClick={() => onTapCards(la.seat)}>
            <span class="mini-backs" aria-hidden="true">
              <PlayingCard class="mini" />
              <PlayingCard class="mini" />
            </span>
            {T('Double-tap: my cards')}
          </button>
        )}
      </div>

      <div class="dock-main">
        <button type="button" class="big fold" onClick={() => onAct({ type: 'fold' })}>
          {T('Fold')}
        </button>
        <button
          type="button"
          class="big primary"
          onClick={() => onAct({ type: la.canCheck ? 'check' : 'call' })}
        >
          {slot(
            la.canCheck
              ? t('Check')
              : la.toCall === p.chips
                ? t('All-in {n}', { n: la.toCall })
                : t('Call {n}', { n: la.toCall }),
            [['Check'], ['Call {n}', max], ['All-in {n}', max]],
          )}
        </button>
      </div>

      {la.canRaise && (
        <div class="dock-raise">
          <div class="quick">
            <button type="button" onClick={() => setTo(la.minTo)}>
              {T('Min')}
            </button>
            <button type="button" onClick={() => setTo(potRaise(0.5))}>
              {T('½ pot')}
            </button>
            <button type="button" onClick={() => setTo(potRaise(1))}>
              {T('Pot')}
            </button>
            <button type="button" onClick={() => setTo(la.maxTo)}>
              {T('All-in')}
            </button>
          </div>
          <div class="raise-row">
            <input
              type="range"
              aria-label={t('Bet size')}
              min={la.minTo}
              max={la.maxTo}
              value={to}
              onInput={(e) => setTo(Number(e.currentTarget.value))}
            />
            <input
              type="number"
              aria-label={opening ? t('Bet amount') : t('Raise to')}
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
            {slot(
              to === la.maxTo
                ? t('All-in {n}', { n: to })
                : opening
                  ? t('Bet {n}', { n: to })
                  : t('Raise to {n}', { n: to }),
              [
                ['Bet {n}', max],
                ['Raise to {n}', max],
                ['All-in {n}', max],
              ],
            )}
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
          {T('Who won?')}
        </p>
        <p class="dock-sub">
          {suggested
            ? t('Best hand pre-selected; tap to change')
            : t('Pick several players to split a pot')}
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
                    {suggested && <span class="pot-hand">{tx(handOf(s, i)?.name ?? '')}</span>}
                  </button>
                ))}
              </div>
            ) : (
              <p class="dock-sub">
                {t('Uncalled, back to {name}', { name: s.seats[pot.eligible[0]].name })}
              </p>
            )}
          </fieldset>
        ))}
      </div>
      <button type="button" class="big primary" disabled={!ready} onClick={() => onAward(picks)}>
        {s.pots.length > 1 ? t('Award pots') : t('Award pot')}
      </button>
    </div>
  );
}
