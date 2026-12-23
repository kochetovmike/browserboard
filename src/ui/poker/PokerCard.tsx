import { T } from '../Fixed';
import { navigate } from '../router';
import { loadPoker } from './Poker';

function CardIcon() {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true">
      <rect x="10" y="4" width="28" height="40" rx="4" fill="#fbf8f1" stroke="#1c1a18" />
      <text x="24" y="31" text-anchor="middle" font-size="20" fill="#1c1a18">
        ♠
      </text>
    </svg>
  );
}

/** Home-page card. Poker is not a board GameDefinition, so it is not in the GAMES registry. */
export function PokerCard() {
  const saved = loadPoker();
  const canResume = saved !== null && saved.state.phase !== 'gameOver';

  return (
    <article class="card">
      <div class="card-head">
        <div class="card-icon">
          <CardIcon />
        </div>
        <div>
          <h2>{T("Texas Hold'em")}</h2>
          <p class="muted">{T('Poker chips without the chips')}</p>
        </div>
      </div>
      <p class="muted small">
        {T(
          '2 to 8 players around one screen. Deal from a real deck; the app keeps the stacks, blinds, bets and pots.',
        )}
      </p>
      <div class="card-actions">
        <button type="button" class="primary" onClick={() => navigate('#/poker?new=1')}>
          {T('New game')}
        </button>
        {canResume && (
          <button type="button" onClick={() => navigate('#/poker')}>
            {T('Continue (hand {n})', { n: saved.state.hand })}
          </button>
        )}
      </div>
    </article>
  );
}
