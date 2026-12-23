import { LANGS, type Msg, type Params, t, tIn, tx, txIn } from './i18n';
import { STYLES } from './theme';

/**
 * Text whose box never changes size. It is stacked on invisible copies of itself in every
 * language and every style's fonts, so it is always as large as the largest of them and
 * switching language or style moves nothing on the page. `also` reserves room for other
 * texts that can take the same place (e.g. the on and off descriptions of a switch).
 */
function fixed(shown: string, copies: string[]) {
  return (
    <span class="fix">
      <span>{shown}</span>
      {STYLES.flatMap((st) =>
        [...new Set(copies)].map((text) => (
          <span key={`${st.id}|${text}`} class={`fix-copy as-${st.id}`} aria-hidden="true">
            {text}
          </span>
        )),
      )}
    </span>
  );
}

type Alt = readonly [Msg, Params?];
const inAll = (alts: readonly Alt[]) =>
  alts.flatMap(([msg, params]) => LANGS.map((l) => tIn(l.id, msg, params)));

/** `t()` for page content; use plain `t()` for attributes, options and log lines. */
export const T = (msg: Msg, params?: Params, also: readonly Alt[] = []) =>
  fixed(t(msg, params), inAll([[msg, params], ...also]));

/** `tx()` for page content. */
export const TX = (text: string) =>
  fixed(
    tx(text),
    LANGS.map((l) => txIn(l.id, text)),
  );

/** `shown` (already translated, may be empty) in a box large enough for any of `alts`. */
export const slot = (shown: string, alts: readonly Alt[]) => fixed(shown, inAll(alts));
