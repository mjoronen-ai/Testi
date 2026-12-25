# Hilkulla

Party quiz where the player who clears the bar by the smallest margin wins (high-jump theme).
One host screen (TV) + 2–50 phones over LAN. UI is Finnish; code, identifiers and commits are English.

## Commands

| Command | What it does |
|---|---|
| `npm start` | Build if needed, start the server, open the host page |
| `npm run dev` | Server with watch + Vite dev server |
| `npm test` | Unit and integration tests (vitest) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run build` | Client to `dist/client`, server to `dist/server` |
| `npm run e2e` | Playwright: one host and three phones |
| `npm run bots -- 30` | Join 30 bot players (to a running server) |
| `npm run screenshots` | Screenshots of every phase |
| `npm run data` | Rebuild `data/datasets/*.json` from sources |
| `npm run validate` | Validate datasets and questions |

## Layout

- `server/core/` pure game logic: state machine, scoring, answer recognition, bar drawing. No network, no clock, no file system.
- `server/src/` Fastify + Socket.IO, rooms, timers, data loading.
- `client/src/` React. `/` is the host, `/liity/:code` is the player.
- `shared/` Zod message schemas, types, UI texts (`shared/i18n/fi.ts`), number formatting.
- `data/` generated datasets, `questions.json` and `raise.json` (the raise contest's five-bar questions).
- `docs/PAATOKSET.md` decisions and deviations from the spec (Finnish).

## Rules that must not break

- The server owns all state. Server receive time decides; never trust a phone's clock.
- Phones never receive answer lists, entity values or other players' answers before the reveal.
- An exactly written name must never be turned into another name by fuzzy matching.
- Never type data numbers from memory: scripts in `scripts/data/` fetch them, with source and date.
- Scoring is a pure function; the golden test in `tests/unit/scoring.test.ts` must pass.
- All UI text lives in `shared/i18n/fi.ts`.
- No `crypto.randomUUID`, Wake Lock or clipboard: phones run on insecure `http://` origins.
- Run `npm run typecheck && npm test` before every commit.
