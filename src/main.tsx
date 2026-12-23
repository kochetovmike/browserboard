import { render } from 'preact';
import { App } from './ui/App';
import { initLang } from './ui/i18n';
import { registerServiceWorker } from './ui/pwa';
import { initStyle } from './ui/theme';
import './ui/styles.css';

initStyle();
initLang();
const root = document.getElementById('app');
if (root) {
  root.textContent = ''; // drop the static "loading / opened from disk" fallback
  render(<App />, root);
}

registerServiceWorker();
