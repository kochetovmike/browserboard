import { T } from '../Fixed';
import { navigate } from '../router';
import { Die } from './Dice';
import { loadNard } from './saved';

/** Home-page card. Nard has dice, so it is not a GameDefinition and not in GAMES. */
export function NardCard() {
  const saved = loadNard();
  const canResume = saved !== null && saved.state.phase !== 'over' && saved.state.log.length > 0;

  return (
    <article class="card">
      <div class="card-head">
        <div class="card-icon nard-icon">
          <Die value={5} spin={0} />
        </div>
        <div>
          <h2>{T('Nard')}</h2>
          <p class="muted">{T('Long backgammon for two')}</p>
        </div>
      </div>
      <p class="muted small">
        {T(
          'Long Nardy rules: no hitting, one checker off the head per turn, no six-point block. Choose the number of checkers, the rules and the board.',
        )}
      </p>
      <div class="card-actions">
        <button type="button" class="primary" onClick={() => navigate('#/nard?new=1')}>
          {T('New game')}
        </button>
        {canResume && (
          <button type="button" onClick={() => navigate('#/nard')}>
            {T('Continue')}
          </button>
        )}
      </div>
    </article>
  );
}
