import { type NardConfig, type NardState, normalizeConfig } from '../../games/nard/nard';
import { loadNardGame, loadNardPrefs, type SavedState, saveNardPrefs } from '../../session/storage';

/** Board and checker designs. `site` follows the site's style; the rest are fixed palettes in styles.css. */
export const BOARDS = [
  { id: 'site', name: 'Site style' },
  { id: 'baku', name: 'Baku inlay' },
  { id: 'walnut', name: 'Walnut' },
  { id: 'marble', name: 'Marble' },
  { id: 'felt', name: 'Green felt' },
] as const;
export const PIECE_SETS = [
  { id: 'site', name: 'Site style' },
  { id: 'ivory', name: 'Ivory' },
  { id: 'cherry', name: 'Cherry' },
  { id: 'turquoise', name: 'Turquoise' },
] as const;
export type BoardId = (typeof BOARDS)[number]['id'];
export type PieceSetId = (typeof PIECE_SETS)[number]['id'];

/** What the setup page remembers: the rules of the next game, and the look of every game. */
export interface NardPrefs {
  config: NardConfig;
  board: BoardId;
  pieces: PieceSetId;
  /** Keep the page upright on an upright phone instead of drawing it sideways. */
  upright: boolean;
}

export function loadPrefs(): NardPrefs {
  const p = loadNardPrefs<Partial<NardPrefs>>();
  return {
    config: normalizeConfig(p?.config),
    board: BOARDS.find((b) => b.id === p?.board)?.id ?? 'site',
    pieces: PIECE_SETS.find((b) => b.id === p?.pieces)?.id ?? 'site',
    upright: p?.upright === true,
  };
}
export const savePrefs = (p: NardPrefs) => saveNardPrefs(p);

export function loadNard(): SavedState<NardState> | null {
  const g = loadNardGame<NardState>();
  if (!Array.isArray(g?.state?.board) || g.state.board.length !== 24) return null;
  if (!Array.isArray(g.history)) return null;
  return g;
}
