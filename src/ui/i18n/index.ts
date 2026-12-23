import { signal } from '@preact/signals';
import { loadLang, saveLang } from '../../session/storage';
import { de } from './de';
import { ru, ruForms } from './ru';

/**
 * Site-wide language. The English text of a message is its key, so games and engines keep
 * producing plain English (logs in saved games included) and only the UI translates, at
 * display time: a game or a history line saved in one language shows in whichever is chosen.
 *
 *  - `t('Undo')`, `t('Hand {n}', { n })` for texts written in the UI. Keys are type-checked.
 *  - `tx(text)` for English produced by an engine: status reasons, log lines, hand names,
 *    errors. It finds the message whose pattern matches and translates that.
 *
 * Both read the `lang` signal, so a component that calls them re-renders on a switch.
 */
export type Msg = keyof typeof de;

export const LANGS = [
  { id: 'en', name: 'EN', label: 'English' },
  { id: 'de', name: 'DE', label: 'Deutsch' },
  { id: 'ru', name: 'RU', label: 'Русский' },
] as const;
export type Lang = (typeof LANGS)[number]['id'];

const DICT: Record<Exclude<Lang, 'en'>, Record<Msg, string>> = { de, ru };

const isLang = (v: unknown): v is Lang => LANGS.some((l) => l.id === v);

/** The saved choice, else the first browser language we have, else English. */
export function pickLang(saved: unknown, preferred: readonly string[]): Lang {
  if (isLang(saved)) return saved;
  return preferred.map((p) => p.slice(0, 2).toLowerCase()).find(isLang) ?? 'en';
}

export const lang = signal<Lang>(
  pickLang(loadLang(), typeof navigator === 'undefined' ? [] : (navigator.languages ?? [])),
);

/** Call once before the first render. */
export function initLang(): void {
  document.documentElement.lang = lang.value;
}

export function setLang(id: Lang): void {
  lang.value = id;
  saveLang(id);
  document.documentElement.lang = id;
}

const RANK = 'Two|Three|Four|Five|Six|Seven|Eight|Nine|Ten|Jack|Queen|King|Ace';
const RANKS = 'Twos|Threes|Fours|Fives|Sixes|Sevens|Eights|Nines|Tens|Jacks|Queens|Kings|Aces';

/** What a param looks like in engine text (default: a number) and whether its value is English to translate. */
const PARAMS: Record<string, { pattern: string; translate?: boolean }> = {
  name: { pattern: '.+' },
  cards: { pattern: '.+' },
  label: { pattern: '.+' },
  side: { pattern: 'White|Black', translate: true },
  level: { pattern: 'Beginner|Easy|Medium|Hard|Expert', translate: true },
  street: { pattern: 'Flop|Turn|River', translate: true },
  game: { pattern: '.+', translate: true },
  reason: { pattern: '.+', translate: true },
  hand: { pattern: '.+', translate: true },
  rank: { pattern: RANK, translate: true },
  ranks: { pattern: RANKS, translate: true },
  ranks2: { pattern: RANKS, translate: true },
};

export type Params = Record<string, string | number>;

function fill(l: Lang, template: string, params: Params): string {
  return template.replace(/\{(?:(\w+):)?(\w+)\}/g, (_, form: string | undefined, name: string) => {
    const v = String(params[name]);
    if (form) return ruForms[`${form}:${v}`] ?? v;
    return PARAMS[name]?.translate ? txIn(l, v) : v;
  });
}

export function t(msg: Msg, params: Params = {}): string {
  return tIn(lang.value, msg, params);
}

/** `t` for a given language instead of the current one. */
export function tIn(l: Lang, msg: Msg, params: Params = {}): string {
  return fill(l, l === 'en' ? msg : DICT[l][msg], params);
}

const MESSAGES = Object.keys(de) as Msg[];
const isMsg = (s: string): s is Msg => Object.hasOwn(de, s);

/** Messages with params as anchored patterns, those with the most fixed text first. */
const PATTERNS = MESSAGES.filter((m) => m.includes('{'))
  .map((msg) => {
    const parts = msg.split(/\{(\w+)\}/); // text, param, text, param, …, text
    const source = parts
      .map((p, i) =>
        i % 2
          ? `(?<${p}>${PARAMS[p]?.pattern ?? '\\d+'})`
          : p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
      )
      .join('');
    const fixed = parts.filter((_, i) => i % 2 === 0).join('').length;
    return { msg, fixed, re: new RegExp(`^${source}$`) };
  })
  .sort((a, b) => b.fixed - a.fixed);

/** The message an English text was made from, or null if there is none. */
export function findMessage(text: string): { msg: Msg; params: Params } | null {
  if (isMsg(text)) return { msg: text, params: {} };
  for (const { msg, re } of PATTERNS) {
    const m = re.exec(text);
    if (m) return { msg, params: { ...m.groups } };
  }
  return null;
}

/** Translate English text produced by an engine. Unknown text is returned unchanged. */
export function tx(text: string): string {
  return txIn(lang.value, text);
}

/** `tx` for a given language instead of the current one. */
export function txIn(l: Lang, text: string): string {
  if (l === 'en') return text;
  const found = findMessage(text);
  return found ? tIn(l, found.msg, found.params) : text;
}

/** A piece name of one game ("king" is not the same word in chess and checkers). */
export function tPiece(gameId: string, name: string): string {
  const key = `${gameId} ${name.toLowerCase()}`;
  if (lang.value === 'en' || !isMsg(key)) return name;
  const word = t(key);
  return name[0] === name[0].toUpperCase() ? word[0].toUpperCase() + word.slice(1) : word;
}
