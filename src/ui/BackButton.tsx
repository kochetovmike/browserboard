import { t } from './i18n';
import { navigate } from './router';

/** Arrow back to the home page: the first thing in the header of every game page. */
export function BackButton() {
  const label = t('Back to all games');
  return (
    <button
      type="button"
      class="back"
      aria-label={label}
      title={label}
      onClick={() => navigate('#/')}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M20 12H5M11 5.5 4.5 12l6.5 6.5" />
      </svg>
    </button>
  );
}
