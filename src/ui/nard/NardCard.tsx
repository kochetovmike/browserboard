import { t } from '../i18n';
import { navigate } from '../router';
import { Die } from './Dice';
import { loadNard } from './Nard';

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
          <h2>{t('Nard')}</h2>
          <p class="muted">{t('Long backgammon for two')}</p>
        </div>
      </div>
      <p class="muted small">
        {t(
          'Long Nardy rules: no hitting, one checker off the head per turn, no six-point block. Two players on one screen.',
        )}
      </p>
      <div class="card-actions">
        <button type="button" class="primary" onClick={() => navigate('#/nard?new=1')}>
          {t('New game')}
        </button>
        {canResume && (
          <button type="button" onClick={() => navigate('#/nard')}>
            {t('Continue')}
          </button>
        )}
      </div>
    </article>
  );
}
