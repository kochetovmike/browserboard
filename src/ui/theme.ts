import { signal } from '@preact/signals';
import { loadStyle, saveStyle } from '../session/storage';

/**
 * Visual style for the whole site. It only sets `data-style` on <html>; every colour and
 * font lives in CSS custom properties in styles.css, overridden for each style.
 */
export const STYLES = [
  { id: 'modern', name: 'Modern' },
  { id: 'classic', name: 'Classic' },
  { id: 'cyberpunk', name: 'Cyberpunk' },
] as const;

export type StyleId = (typeof STYLES)[number]['id'];

const isStyle = (v: unknown): v is StyleId => STYLES.some((s) => s.id === v);

export const style = signal<StyleId>(isStyle(loadStyle()) ? (loadStyle() as StyleId) : 'modern');

/** Browser / installed-app title bar colour for each style. */
const BAR_COLOR: Record<StyleId, string> = {
  modern: '#2f6f5e',
  classic: '#7a2430',
  cyberpunk: '#07050f',
};

function apply(id: StyleId) {
  document.documentElement.dataset.style = id;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BAR_COLOR[id]);
}

/** Call once before the first render, so the page never flashes the other style. */
export function initStyle() {
  apply(style.value);
}

export function setStyle(id: StyleId) {
  style.value = id;
  saveStyle(id);
  apply(id);
}
