# CLAUDE.md

Offline-first PWA (Vite + TypeScript + Preact, `idb`, SheetJS, Vitest). Static GitHub Pages site.

## Rules
- The repo is public. Never commit personal data: no targets, bodyweight, workout history, names,
  emails, or real config values. Use `data/sample-config.json` / fake data for tests and screenshots.
- Personal values reach the app only through the in-app config/xlsx import, stored in IndexedDB.
- The optional training warnings feature is called "Safety cues"; keep wording neutral.
- Stored numbers must always be valid numbers or null. Parse user/sheet input via `src/logic/validate.ts`.
- Seed updates merge by id (`src/logic/seedMerge.ts`) and must never overwrite user edits.

## Layout
- `data/seed.json` generic bank/regions/templates/cycle; `src/logic/*` pure, unit-tested logic;
  `src/store.ts` in-memory state + IndexedDB writes; `src/ui/*` views; `tests/*` Vitest.
- `npm test`, `npm run build` before committing.
