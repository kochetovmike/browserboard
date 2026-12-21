import type { TableState } from '../../games/poker/table';
import { loadPokerGame, type SavedState } from '../../session/storage';
import { PokerSetup } from './Setup';
import { PokerTable } from './Table';

export function loadPoker(): SavedState<TableState> | null {
  const g = loadPokerGame<TableState>();
  if (!g?.state?.config || !Array.isArray(g.state.seats) || !Array.isArray(g.history)) return null;
  return g;
}

/** `#/poker` continues the saved game; `#/poker?new=1` (or no save) shows the setup. */
export function Poker({ setup }: { setup: boolean }) {
  const saved = setup ? null : loadPoker();
  return saved ? <PokerTable initial={saved} /> : <PokerSetup />;
}
