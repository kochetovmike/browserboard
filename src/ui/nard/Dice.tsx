import { t } from '../i18n';

const PIPS: Record<number, [number, number][]> = {
  1: [[50, 50]],
  2: [
    [28, 28],
    [72, 72],
  ],
  3: [
    [26, 26],
    [50, 50],
    [74, 74],
  ],
  4: [
    [28, 28],
    [72, 28],
    [28, 72],
    [72, 72],
  ],
  5: [
    [27, 27],
    [73, 27],
    [50, 50],
    [27, 73],
    [73, 73],
  ],
  6: [
    [28, 24],
    [72, 24],
    [28, 50],
    [72, 50],
    [28, 76],
    [72, 76],
  ],
};

/**
 * One die. `spin` changes on every throw: it is part of the key, so the element is
 * recreated and its CSS tumble animation plays again (skipped for reduced motion).
 */
export function Die({
  value,
  spin,
  used = false,
  tone = 'light',
  label,
}: {
  value: number;
  spin: number;
  used?: boolean;
  tone?: 'light' | 'dark';
  label?: string;
}) {
  return (
    <svg
      key={spin}
      viewBox="0 0 100 100"
      class={`die ${tone}${used ? ' used' : ''}${spin > 0 ? ' rolling' : ''}`}
      role="img"
      aria-label={label ?? (used ? t('{n}, used', { n: value }) : String(value))}
    >
      <rect x="4" y="4" width="92" height="92" rx="18" class="die-face" />
      {(PIPS[value] ?? []).map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r="9" class="die-pip" />
      ))}
    </svg>
  );
}
