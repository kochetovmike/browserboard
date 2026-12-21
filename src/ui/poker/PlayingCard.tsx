import { isRed, rankLabel, suitLabel } from '../../games/poker/cards';

/** A face-up card, or a face-down back when `card` is undefined. */
export function PlayingCard({ card, class: cls = '' }: { card?: number; class?: string }) {
  if (card === undefined) return <span class={`pcard back ${cls}`} aria-hidden="true" />;
  const name = `${rankLabel(card)}${suitLabel(card)}`;
  return (
    <span class={`pcard face${isRed(card) ? ' red' : ''} ${cls}`} role="img" aria-label={name}>
      <span class="pc-rank">{rankLabel(card)}</span>
      <span class="pc-suit">{suitLabel(card)}</span>
    </span>
  );
}
