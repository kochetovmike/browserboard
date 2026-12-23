import type { Side } from '../core/types';

/**
 * localStorage persistence. All Pages project sites of one GitHub user share an origin,
 * so every key is namespaced and versioned. Storage may be unavailable (private mode,
 * blocked site data): every access is wrapped and failures are silent.
 */
const PREFIX = 'browserboard:v1:';

export type Mode = 'hotseat' | 'ai';

export interface GameConfig {
  gameId: string;
  mode: Mode;
  /** Side controlled by the human in AI mode. */
  humanSide: Side;
  level: number;
}

export interface SavedGame {
  config: GameConfig;
  start: string;
  moves: string[];
  savedAt: number;
}

function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    /* storage unavailable */
  }
}

function remove(key: string): void {
  try {
    localStorage.removeItem(PREFIX + key);
  } catch {
    /* storage unavailable */
  }
}

export const loadSavedGame = (gameId: string) => read<SavedGame>(`game:${gameId}`);
export const saveGame = (g: SavedGame) => write(`game:${g.config.gameId}`, g);
export const clearSavedGame = (gameId: string) => remove(`game:${gameId}`);

export interface SetupPrefs {
  mode: Mode;
  level: number;
  side: Side | 'random';
}
export const loadPrefs = (gameId: string) => read<SetupPrefs>(`prefs:${gameId}`);
export const savePrefs = (gameId: string, p: SetupPrefs) => write(`prefs:${gameId}`, p);

/** Poker and nard keep their own save: the current state plus an undo stack. */
export interface SavedState<S> {
  state: S;
  history: S[];
  savedAt: number;
}
export const loadPokerGame = <S>() => read<SavedState<S>>('poker:game');
export const savePokerGame = <S>(g: SavedState<S>) => write('poker:game', g);

export const loadNardGame = <S>() => read<SavedState<S>>('nard:game');
export const saveNardGame = <S>(g: SavedState<S>) => write('nard:game', g);

export const loadNardPrefs = <P>() => read<P>('nard:prefs');
export const saveNardPrefs = <P>(p: P) => write('nard:prefs', p);

export interface PokerSetupPrefs {
  names: string[];
  startingChips: number;
  bigBlind: number;
  rotateButton: boolean;
}
export const loadPokerPrefs = () => read<PokerSetupPrefs>('poker:prefs');
export const savePokerPrefs = (p: PokerSetupPrefs) => write('poker:prefs', p);

/** Site-wide visual style id (see ui/theme.ts). */
export const loadStyle = () => read<string>('style');
export const saveStyle = (id: string) => write('style', id);

/** Site-wide language id (see ui/i18n). */
export const loadLang = () => read<string>('lang');
export const saveLang = (id: string) => write('lang', id);
