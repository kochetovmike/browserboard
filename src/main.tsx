import { render } from 'preact';
import { App } from './ui/App';
import { initStyle } from './ui/theme';
import './ui/styles.css';

initStyle();
const root = document.getElementById('app');
if (root) {
  root.textContent = ''; // drop the static "loading / opened from disk" fallback
  render(<App />, root);
}
