# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

BrowserBoard is a fully client-side games site: checkers and chess with AI opponents at five difficulty levels and same-window hot-seat play, plus Nard (long backgammon, hot-seat) and a Texas Hold'em chip tracker for playing with a real deck. It is deployed as a static site to free GitHub Pages. The design and its reasons are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md); keep that file in sync when an architectural decision changes.

Stack: TypeScript (strict) · Vite · Preact + @preact/signals · SVG boards · Vitest · Biome · npm.

## Commands

```sh
npm run dev            # Vite dev server
npm run build          # tsc --noEmit + production build to dist/
npm run preview        # serve dist/ (check the Pages build: relative paths, worker)
npm test               # Vitest, all unit tests (perft included, ~1 s)
npx vitest run src/games/chess/engine/chess.test.ts   # one file
npx vitest run -t "kiwipete"                          # one test by name
npm run lint           # biome check (CI runs this)
npx biome check --write .                             # apply safe lint/format fixes
```

CI ([.github/workflows/deploy.yml](.github/workflows/deploy.yml)) runs lint, test and build on PRs, and also deploys on pushes to `main`.

## Architecture rules that are easy to break

- **DOM-free core:** `src/core`, `src/games/**` and `src/ai` must not import from `src/ui` or touch `window`/`document`. They are bundled into the AI Web Worker and run in Node under Vitest. Piece artwork belongs in `src/ui/pieces.tsx`.
- **One mutable engine per game:** each game implements `Engine` (make/unmake) once. UI and session code must use the immutable helpers in `src/core/rules.ts` (`play`, `statusOf`, `replay`) and never mutate a position held in signals.
- **AI is game-agnostic:** `src/ai/search.ts` must not know about chess or checkers. Game knowledge lives in `games/<id>/engine/eval.ts` and the `aiLevels` in `games/<id>/index.ts`. Difficulty is `{maxDepth, timeMs, noise}`, not a separate engine.
- **Worker boundary:** only plain data crosses it: start position string, move _codes_ (UCI / PDN) and `AiLevel`. The worker replays moves to get repetition history. Aborting means terminating the worker (`AiClient.reset`), and `GameSession`'s generation token discards late replies.
- **Players are interchangeable** (`Player.requestMove` is async). `GameSession` must not special-case player types beyond constructing them.
- **The generic board relies on `BoardGeometry`:** a move's `movePath` is the click sequence. Click handling lives in the pure, unit-tested `resolveClick` ([src/ui/moveInput.ts](src/ui/moveInput.ts)): a square that ends some routes but continues others, or moves sharing a path (promotion), go to a chooser via `choiceLabel`. The optional `jumpedSquare` drives the mid-jump preview. Non-playable squares have id `-1`, so guard any `sq === x` comparison with `sq >= 0`.
- **Adding a board game** means a new `src/games/<id>/` folder (engine + `GameDefinition`), an entry in `src/games/registry.ts`, and a renderer in `PIECES` (`src/ui/pieces.tsx`).
- **Nard is separate too:** dice do not fit `Engine`/alpha-beta. `src/games/nard/nard.ts` is a pure state machine with dice passed in (`dice.ts` is the only randomness). UI in `src/ui/nard/`, route `#/nard`. The players' options are `NardConfig` in the saved state (read it with `configOf`: old saves have none); never assume 15 checkers. Board designs and checker colours are CSS palettes (`[data-board]`, `[data-pieces]`) kept as a preference, not game state.
- **Styles are CSS variables:** the Modern / Classic / Cyberpunk switch (`src/ui/theme.ts`) only sets `data-style` on `<html>`. Give new UI colours and fonts as custom properties in `styles.css`, with overrides under `:root[data-style="classic"]` and `:root[data-style="cyberpunk"]`, not hard-coded values. Pieces use the role tokens (`--light-piece`, `--dark-piece`, …); Cyberpunk's board is dark, so check contrast there.
- **Every visible text is translated** (EN / DE / RU, `src/ui/i18n`): the English text is the key. Use `t()` for UI texts and `tx()` for English that comes from an engine; add new messages to both `de.ts` and `ru.ts`. Engines keep producing English and must not import i18n; a new or changed log line, reason or error needs a matching message (`i18n.test.ts`).
- **Positions are fixed:** no toggle, language, style or game phase may move other elements. Render page text with `T()` / `TX()` / `slot()` from `src/ui/Fixed.tsx` (plain `t()` / `tx()` only for attributes, options and log lines), disable or hide controls with `visibility` instead of removing them, and put style-dependent font settings in the shared `.as-<style>` CSS block.
- **Reload must resume:** every game page saves after each action and calls `replaceHash` with its resumable address. Keep that when adding a game page, and put `BackButton` (first) and `FullscreenButton` in its header.
- **Poker is separate:** `src/games/poker/table.ts` is its own immutable state machine (no `Engine`, AI, `GameSession` or registry entry). Its UI is `src/ui/poker/`, its route `#/poker`, and it saves `{state, history}` to localStorage after every action. In "Show cards" mode the dealt cards (shoe, hole, board) are part of that state; randomness enters only through the `randInt` argument of `newGame`/`nextHand`, so tests pass a seeded one. Never log hole cards before showdown. Computer players (`ai.ts`) need Show cards, must only use public information plus their own hole cards, and stay cheap and synchronous (no worker); keep `score7` equal to `bestHand(...).score` (tested).
- **PWA:** `dist/sw.js` is generated by `vite-plugin-sw.ts` from `swSource()` in `src/pwa/serviceWorker.ts`; never add a hand-written `sw.js`. It precaches every build file and is registered only in production, so check offline behaviour with `npm run build` + `npm run preview`, not `npm run dev`. Cache names must keep the `browserboard-` prefix: the worker deletes old caches by that prefix only.
- **GitHub Pages:** use hash routing only and keep `base: './'`. Pages cannot set COOP/COEP headers, so `SharedArrayBuffer` is unavailable. `localStorage` keys must keep the `browserboard:v1:` prefix because the origin is shared with the owner's other Pages sites. Bump the version if the save format changes.

## Correctness expectations

- Move-generation changes must keep the perft tests passing (`chess.test.ts`, `checkers.test.ts`).
- Nard rule changes must keep `nard.test.ts` passing (head rule, blocks, use-most-dice, bearing off).
- Poker betting changes must keep `table.test.ts` passing, including chip conservation (`totalChips`), side pots and the app-dealt cards; hand ranking changes must keep `cards.test.ts` passing.
- Checkers follows American / English rules: mandatory capture, men move and capture forward only, short kings, crowning ends a capture. Square ids are PDN squares minus one, and Black (side 0) moves first from squares 1–12.
- Side 0 always moves first (White in chess, Black in checkers). `GameDefinition.sideNames` maps sides to names.
