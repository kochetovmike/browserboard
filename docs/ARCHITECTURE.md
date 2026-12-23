# browserboard — Architecture

Status: **v0.1 implemented** (checkers and chess, AI with 5 levels, hot-seat play), plus Nard (long backgammon, hot-seat) and a Texas Hold'em chip tracker. Last updated 2026-12-21.

## 1. Goals and constraints

| Requirement                                               | Consequence                                                                  |
| --------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Hosted on free GitHub Pages, custom domain possible later | Static build only. The same build must work under `/browserboard/` and `/`.  |
| Everything runs on the client                             | Rules, AI and persistence all live in the browser. No accounts, no backend.  |
| Chess and checkers first, more games later                | Game-agnostic core plus self-contained game modules.                         |
| AI opponents with difficulty levels                       | One shared search engine with game-specific evaluation, run in a Web Worker. |
| Two players in one browser window (hot-seat)              | Human and AI players are interchangeable behind one async interface.         |

Non-goals for now: online multiplayer, accounts, strong engines, clocks.

## 2. Technology

| Concern         | Choice                                  | Why                                                                |
| --------------- | --------------------------------------- | ------------------------------------------------------------------ |
| Language        | TypeScript (strict)                     | Move generators and search are easy to get subtly wrong.           |
| Build           | Vite                                    | Static output, first-class module-worker support.                  |
| UI              | Preact + @preact/signals                | Small; signals drive re-renders from session state.                |
| Board           | SVG, one generic `Board` component      | Scales to any screen, simple hit-testing, works for any grid game. |
| Tests           | Vitest                                  | Shares Vite's config.                                              |
| Lint and format | Biome                                   | One tool.                                                          |
| Deploy          | GitHub Actions → `actions/deploy-pages` | Lint, test, build and publish on every push to `main`.             |

### Hosting on GitHub Pages

- Hash routing (`#/play/chess?...`). Pages has no SPA fallback.
- `base: './'` in Vite. All asset URLs are relative, so no rebuild is needed to move to a custom domain (just add `public/CNAME`).
- Pages cannot send custom headers, so there is no COOP/COEP. That means no `SharedArrayBuffer` and no multi-threaded WASM. The design uses one worker with `postMessage`, so this does not affect it.
- All of a user's Pages project sites share one origin (`<user>.github.io`), so every `localStorage` key is namespaced as `browserboard:v1:*`. Moving to a custom domain changes the origin, so saved games on the old address do not carry over.
- One-time repository setting: Settings → Pages → Source = **GitHub Actions**.

## 3. Layers

```
ui/        Preact shell: Home (game picker), Play (board + panel), Board, pieces, router
session/   GameSession (turn loop, undo, persistence) · storage (localStorage)
players/   HumanPlayer · AiPlayer ──postMessage──▶ ai/ai.worker.ts
ai/        search.ts (game-agnostic) · protocol.ts · client.ts · ai.worker.ts
games/     <id>/engine/* (rules, eval, notation) · <id>/index.ts (GameDefinition) · registry.ts
core/      types.ts (contracts) · rules.ts (immutable helpers, replay, perft)
```

**Hard rule:** `core/`, `games/*/engine`, `games/*/index.ts` and `ai/` are DOM-free. They run in the worker and in Node (Vitest). Game artwork lives in `ui/pieces.tsx`, not in `games/`.

## 4. Core contracts (`src/core/types.ts`)

- **`Engine<P, M>`** is a _mutable_ make/unmake API: `legalMoves`, `noisyMoves`, `forcedNoisy`, `make`, `unmake`, `evaluate`, `noMovesResult`, `drawReason(strict)`, `extend?`, Zobrist `hashLo`/`hashHi`, `moveId` and `captureScore`. It is the AI's hot path.
- **Immutable use** goes through `core/rules.ts`: `play()` (clone + make), `statusOf()`, `replay()` and `perft()`. The UI and session never mutate positions, and there is exactly one move generator per game. This replaces the two-interface idea from the original proposal, so no agreement test is needed.
- **`GameDefinition<P, M>`** holds everything one game contributes:
  - its engine, serialization (FEN), notation (SAN / PDN), stable move codes (UCI / PDN) and choice labels;
  - its AI levels;
  - a `BoardGeometry`, pure data the generic SVG board renders from: square mapping, pieces, click paths, highlights and labels.
- **`AiLevel`** is `{maxDepth, timeMs, noise}`. Difficulty is search parameters, not separate engines.

Move codes are the only move representation that crosses the worker boundary or goes into storage.

## 5. Games

### Checkers (`src/games/checkers`): American / English draughts

- 32 playable squares as 32-bit bitboards (`men[side]`, `kings[side]`), with precomputed neighbour and jump tables. Square id `n` is PDN square `n+1`. Black (side 0) starts on squares 1–12 and moves first.
- Captures are mandatory, and a full multi-jump sequence is one move. Men capture forward only. A man crowned mid-capture stops there. Kings move one square in any direction.
- Draws: threefold repetition, or 40 moves each with no capture and no man move.
- Notation: `11-15`, `9x18x27`. FEN: `B:W21,22,K30:B1,2`.
- Evaluation: material (man 100, king 160), advancement and centre tables, back-rank guard, a bonus for trading when ahead, and a king-hunt bonus in endgames.

### Nard (`src/games/nard`): Long Nardy, two players on one screen

Dice make Nard a game of chance, which the deterministic `Engine` / alpha-beta AI does not model. Like poker it is a standalone module outside `GAMES`, with no computer opponent yet.

- `nard.ts` is a pure state machine (`newGame`, `openingRoll`, `roll`, `play`, `endTurn`); dice values are arguments, so tests are deterministic. The board is 24 signed counts (White > 0, Black < 0). Both sides move counter-clockwise: White from its head on point 1, Black from point 13. A side's *path index* is its distance from its head.
- Rules: no hitting (one checker holds a point); one checker off the head per turn, two on a first-turn 3-3, 4-4 or 6-6; no six-point block unless an enemy checker is already past it; bear off once all 15 are home, with an exact die or a larger one from the rearmost point. Winning before the opponent bears off any checker is a mars (2 points).
- The rules work one die at a time. `legalRoutes` chains legal steps of one checker, so the UI can also move it by the sum of several dice (3+4, or up to 4×5) in one click; each stop on the way must be legal. `legalSteps` keeps only steps after which the rest of the turn can still use the maximum number of dice (a memoised DFS), and enforces "play the larger die" when only one can be used.
- Dice (`dice.ts`) come from `crypto.getRandomValues`, with bytes ≥ 252 rejected so every face is exactly 1/6.
- Options (`NardConfig`, chosen on the setup page `ui/nard/Setup.tsx`): 8 to 20 checkers a side, a match to 3, 5 or 7 points or endless, and switches for the first-roll head exception, the six-point block and the double-value mars. The config is part of the saved state; a save without one uses the defaults (`configOf`). `rematch` starts the next game and resets the score once the match is won.
- Look: board design and checker colours are a preference (`browserboard:v1:nard:prefs`), not part of the game. `NardArt.tsx` draws the board; a design is only a set of `--nard-*` / piece custom properties under `[data-board]` / `[data-pieces]` in `styles.css`, and `site` keeps the site style's palette.
- UI: `ui/nard/` (SVG board, dice with a CSS tumble that respects reduced motion). In the wide layout the board fills the screen height and everything else sits in a side column. `view.ts` chooses it from the window size, and on an upright phone draws the page sideways with a CSS rotation, so a phone lying on a table needs no auto-rotate; a header button turns it back (saved in the prefs). Full screen also locks landscape where the browser allows it, which then replaces the CSS rotation. Undo works move by move within the turn (a move by a sum is one), until Done hands the dice over, so a roll can never be undone. `{state, history}` is saved to `browserboard:v1:nard:game` after every action.

### Texas Hold'em (`src/games/poker`): a chip tracker, not a board game

By default poker is played with a real deck and the app replaces the chips. It does not use `Engine`, `GameDefinition`, the board-game AI or `GameSession`, and is not in the `GAMES` registry: there is no move search, and humans confirm who won.

- `table.ts` is a pure, DOM-free state machine. Every operation (`newGame`, `act`, `award`, `nextHand`) returns a new `TableState` via `structuredClone`, so the UI keeps a history stack for undo.
- 2–8 human players. Player 1 deals hand 1; the button then moves clockwise (optional), skipping busted players. The two seats after the button post the blinds (small blind = big blind / 2); heads-up, the dealer posts the small blind and acts first preflop.
- No-limit betting: minimum raise = last full raise, a short all-in does not reopen raising for players who already acted, and the street ends when everyone still able to act has matched and acted. When at most one player can still act, betting stops and the hand goes to showdown.
- `computePots` splits commitments into a main pot and side pots by all-in level. At showdown the players pick the winner(s) of each contested pot; a pot only one player is in is an uncalled bet and is returned. Split pots give odd chips to the winners closest to the left of the button.
- **Show cards (optional, `config.dealCards`, off at every new game):** the app also deals, for tables without a deck. `cards.ts` holds a 6-deck shoe (312 cards, Fisher–Yates with `crypto.getRandomValues` and rejection sampling, reshuffled before a hand once fewer than 78 cards remain) and a 5-to-7-card hand evaluator (five of a kind is possible with six decks and ranks above a straight flush). The shoe, hole cards and board live in `TableState.cards`, so undo and reload replay the same cards and nobody can re-deal by undoing. Hole cards are dealt one at a time from the left of the button; each street burns one; an all-in run-out deals the rest of the board. `suggestWinners` pre-selects the best hand per pot at showdown, and players can still change it. The log shows board cards and showdown hands only. The UI reveals a player's hole cards in a full-screen view on a double-tap (their seat's card backs or the button in the action dock; detected manually because `dblclick` is unreliable on touch). The cards are in `localStorage`: this keeps honest players honest at one shared screen, it is not tamper-proof.
- **Computer players (only with Show cards):** `config.ai[i]` is a level 1–5 or null for a human; at least one seat must be human. `ai.ts` is deliberately light and runs on the main thread, not in the worker: `chooseAction` estimates its win chance with 40–500 simulated deals (unknown cards drawn as if from a fresh deck) scored by `score7`, a counting evaluator that matches `bestHand` without trying all 21 subsets, then compares it with the pot odds; levels differ in samples, misjudgement noise, looseness, raise threshold and bluff rate. It only reads what a player at the table could see. A decision takes a few milliseconds; the table waits `AI_DELAY_MS` so people can follow, and Undo skips back over computer moves to the last human decision. Computer names come from the most popular Texas baby names (`AI_NAMES`), each used once per table.
- UI: `ui/poker/` (setup, full-screen table, home card), route `#/poker` (continue) and `#/poker?new=1` (setup). The whole `{state, history}` is saved to `browserboard:v1:poker:game` after every action, so a reload or a closed tab resumes the hand.

### Chess (`src/games/chess`)

- 0x88 board. Moves are packed ints: `from | to<<7 | promo<<14 | flags<<17`. Pseudo-legal generation plus a king-safety filter.
- Full rules: castling, en passant, promotion, checkmate, stalemate, threefold repetition, the 50-move rule and insufficient material.
- FEN, SAN (with disambiguation and `+`/`#`) and UCI.
- Evaluation: material plus tapered piece-square tables (simplified evaluation function), a bishop-pair bonus, and a mop-up term that helps convert won endgames.

## 6. AI (`src/ai`)

- `searchBestMove` combines:
  - negamax with alpha-beta and PVS;
  - iterative deepening under a time budget;
  - a transposition table (2^18 entries, mate-distance adjusted);
  - move ordering by TT move, then captures, then killer moves, then history;
  - quiescence search, which has no stand-pat when `forcedNoisy` (checkers captures);
  - check extension through `extend`.
- **Noise**: at noisy levels every root move is searched with a full window, and the move is picked at random, weighted, among those within `noise` points of the best. Forced mates are never randomised away.
- **Levels** (defined in each game's `index.ts`):

| Level      | Chess                      | Checkers                   |
| ---------- | -------------------------- | -------------------------- |
| 1 Beginner | depth 1, noise 300         | depth 1, noise 160         |
| 2 Easy     | depth 2, noise 120         | depth 3, noise 70          |
| 3 Medium   | depth 3, noise 35          | depth 6, noise 20          |
| 4 Hard     | iterative deepening, 1.5 s | iterative deepening, 1.5 s |
| 5 Expert   | iterative deepening, 4 s   | iterative deepening, 4 s   |

- **Worker protocol**: the request carries `{gameId, start, moves[], level}`. The worker replays the moves, so it sees the full repetition history, and replies with a move code. `AiClient` creates the worker lazily and **terminates** it on abort (undo, new game, leaving the page), because a synchronous search cannot be interrupted any other way.

## 7. Session and players

- `Player.requestMove(req, signal): Promise<M>`. `HumanPlayer` resolves when the UI calls `provide()`. `AiPlayer` asks the worker, with a 350 ms minimum "think" time.
- `GameSession`:
  - holds signals for `positions`, `moves`, `notations`, `thinking`, `error`, plus computed `current` and `status`;
  - asks the side-to-move's player for a move, applies it, saves, and repeats;
  - uses a generation token so late replies after undo or dispose are discarded.
- Undo: one ply in hot-seat; in AI mode it goes back to the human's previous turn.
- Persistence: `{config, start, moves[]}` per game. "Continue" on the home page replays it. Setup preferences are stored per game.

## 8. UI

- Routes: `#/` (game picker), `#/play/<id>?mode=ai|hotseat&level=1..5&side=0|1[&resume=1]` `#/poker[?new=1]` and `#/nard[?new=1]`. Every game page rewrites its address (`replaceHash`, no navigation) to the resumable form once its game is saved, e.g. `…&resume=1` or `#/nard`, so a reload or a lost connection reopens the same game. `App` keys `Play` on the route, so a new hash means a fresh session.
- `Board` is game-agnostic. Each move has a _click path_ (`[from, ...hops, to]`):
  - Clicking a final square plays the move.
  - Clicking an intermediate hop narrows the choice (checkers multi-jumps).
  - Several moves with the same path (promotion) open a chooser.
- The board flips automatically so the human's side is at the bottom in AI mode. A Flip button is always available.
- Accessibility: interactive squares are focusable `role="button"` elements with labels like "e2, White pawn", operated with Enter or Space. Status updates use `aria-live`. Light and dark themes come from CSS custom properties.
- `FullscreenButton` toggles the Fullscreen API and is at the top right of every page, home included. Full screen applies to the whole document, so it stays on between pages. It is not rendered where the browser has no full screen for pages (iPhone); the installed app is the alternative there. With `landscape` (Nard) it also locks the orientation while in full screen.
- **Styles:** a Modern / Classic / Cyberpunk switch on the home page applies to every game. `ui/theme.ts` only sets `data-style` on `<html>` (before the first render, saved as `browserboard:v1:style`); all colours and fonts are CSS custom properties in `styles.css`, overridden under `:root[data-style="classic"]` and `:root[data-style="cyberpunk"]`. Piece and dice colours are role tokens (`--light-piece`, `--dark-piece`, their edge / ring / ink, `--crown`) so a style can recolour every game's pieces at once. Classic is parchment with serif type, a green tournament board, ivory and burgundy nard points and a casino-felt poker table. Cyberpunk is near-black violet with a faint grid, monospace type, neon glows, cyan (light side) and magenta (dark side) pieces and a neon poker table. Both keep one palette in light and dark mode.
- **Languages:** an EN / DE / RU switch on the home page applies to every game (`ui/i18n`, saved as `browserboard:v1:lang`; the first visit follows the browser's language). The English text of a message is its key: `t('Undo')` for UI texts (type-checked, and TypeScript rejects a language with a missing message), `tx(text)` for English produced by an engine (status reasons, log lines, hand names, errors), which is matched against the message patterns and translated when shown. Engines and saves therefore stay English and language-free, and an old game or log follows the switch. `i18n.test.ts` plays whole games and fails if a log line has no message. Chess and checkers move notation is not translated.
- **Nothing moves when an option changes.** Page texts are rendered with `T()` / `TX()` (`ui/Fixed.tsx`), which stack the visible text on invisible copies in every language and in every style's fonts, so its box always has the size of the largest. For that, everything in a style that changes text size (fonts, heading case and spacing) sits in one CSS block shared with the `.as-<style>` classes. Alternatives that share a place (on / off descriptions, button labels per phase, hints) are reserved with `also` or `slot()`. Controls that do not apply are disabled or made invisible, not removed; Nard has one main button whose label changes; the poker dock contains an invisible full betting panel, so the table keeps its size in every phase. Errors appear below the controls.
- `BackButton`, an arrow to the home page, is the first item in every game page's header.
- **Poker** fills the whole viewport like a game table: seats sit round an oval (`--cx`/`--cy` per seat, radii `--rx`/`--ry` in CSS so portrait screens pull them in), bets in front of each seat, board cards and pot in the middle, a large action dock at the bottom and the hand history in a drawer. It is hidden where `document.fullscreenEnabled` is false, e.g. iPhone Safari.
- Chess pieces are Unicode glyphs, with a solid glyph under an outline glyph for White. Checkers pieces are drawn in SVG.

## 8a. Installable app (PWA)

- `public/manifest.webmanifest` (name, `display: standalone`, theme colour, icons in `public/icons/`, including a full-bleed maskable icon for Android) makes Chrome offer **Install app**. Paths are relative, so it works under `/browserboard/` and on a custom domain.
- The service worker is generated at build time: `vite-plugin-sw.ts` lists every file in `dist/` after the build and writes `dist/sw.js` from the pure `swSource()` in `src/pwa/serviceWorker.ts`. The cache name carries a hash of all file contents, so each deploy ships a new worker.
- Strategy: precache the whole build on install (about 140 kB), then serve cache-first, so the app starts and plays offline, AI worker included. A new worker activates at once and deletes older `browserboard-*` caches only (the Pages origin is shared with the owner's other sites); open pages reload into the new version right after a start, in the background or at the next change of page (`reloadWhenUpdated`). `ignoreVary` is needed because module scripts are CORS requests and hosts may send `Vary: Origin`.
- `src/ui/pwa.ts` registers it in production builds only (`vite dev` has no worker) and calls `update()` whenever the app returns to the foreground, since an installed app may stay open for days.
- Each style also sets the `theme-color` meta, which colours the installed app's title bar.
- The home page has an "Install as app" button (`ui/InstallNote.tsx`). Where Chromium has fired `beforeinstallprompt` (kept in a signal by `ui/pwa.ts`), a click opens the browser's own install dialog. Otherwise it opens a popover with the command for the visitor's browser (`detectPlatform` in `ui/installHint.ts`, unit-tested) and the list for every platform: Safari and Firefox send no such event, and Chromium decides itself when to (not after the app is installed, for example). It is hidden when running as the installed app.

## 9. Testing

- Perft:
  - Checkers, depth 1–7 from the start position (7 … 179 740).
  - Chess, the standard suite (start position, Kiwipete, and CPW positions 3, 4 and 5). These are the main safety net for the rules code.
- Rule edge cases: forced multi-jump, crowning ends a capture, king back-captures, SAN disambiguation, checkmate, stalemate, insufficient material, threefold repetition, FEN round-trips, and the incremental hash matching a fresh hash.
- AI: mate in 1 and 2, winning free material, the checkers double jump, staying within the time budget, not mutating the root position, and noise never skipping a mate.
- Browser smoke testing was done manually with Playwright against `vite preview`. It is not committed or automated yet.

## 10. Next steps

- Commit a Playwright smoke test and run it in CI.
- Drag-to-move, move animation, last-move "review" (stepping through history), PGN export.
- Checkers variants (Russian, International 10×10) through a variant config. Rules code currently assumes American rules.
- An opening book, and a stronger chess evaluation (mobility, pawn structure).
