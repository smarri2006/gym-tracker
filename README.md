# Workouts

A phone-first, offline-first Progressive Web App for logging workouts, ticking off a daily diet
checklist, and seeing weekly muscle coverage on a front/back body map.

- Static site on GitHub Pages. No backend, no accounts, no analytics.
- All data lives in IndexedDB on your device. Export a JSON backup from **Settings → Export backup**.
- Works fully offline after the first load. Install with Safari's **Share → Add to Home Screen**.

## Personal setup (stays on your phone)

This repo holds only generic data (`data/seed.json`: exercises, muscle regions, day templates,
default set ranges). Your own targets, checklist and gym profiles come from a private config.

The easy way, and the one to give anyone you share the app with: **Settings → Copy prompt**, paste
it into any AI chat, answer its questions, copy the config it replies with, then **Settings → Paste
config**. Any answer can be "I don't know" (the AI asks what it needs and suggests a value) or
skipped, and people who only want to track workouts can leave out the diet part, which hides the
Diet tab (`"trackDiet": false`, or **Settings → Diet tracking**). Each person's data stays on their
own phone.

Or write a `my-config.json` by hand and import it in **Settings → Import config file**. See
`my-config.example.json` for the shape (all sample values are made up). The file is checked before
anything is saved: if a field is wrong, nothing is imported and the message names each one.

`my-config*.json` (except the example), `*.xlsx`, `*.csv` and `backups/` are gitignored. Never commit
them. `tests/privacy.test.mjs` checks that no real config is tracked and, when yours is in the repo
folder or named by `PRIVATE_CONFIG=/path/to/it`, that none of its values appear in any file.

## Features

- **Your split**: Settings → Split. Name it, order the rotation, repeat days, add rest days, create
  days and pick their exercises from the bank, or start from a preset (push/pull/legs, upper/lower,
  full body, body part). The default is an 8-day Arnold-style cycle (chest/back, legs/abs,
  arms/shoulders, cardio, ×2 minus cardio, rest).
- **Today**: the next day of your split, advancing when you finish a workout; "Change day" to do
  another day instead, or "Skip" (before logging anything). Skip offers two ways, and the cycle moves on
  with both: do the next day today, or take today off, with the next day up tomorrow. Rest days show a rest graphic and a "Skip rest day" button, and the cycle moves on by itself the next day. The app's day starts at 3 am, so a late session (say 11 pm to 1 am) counts
  as one day. The cycle moves on when you finish a workout or skip a day. A workout
  still going at 3 am stays open. One left open is saved as finished, under the day it was started, once it's
  past 3 am and nothing in it has changed for 3 hours; with nothing filled in, the same workout stays next. Working sets with
  weight, reps, RIR (0-3), optional warmup, prefills from the last session in the same gym profile
  and variant tag. Drag the ⋮⋮ handle to reorder. Rest timer starts when you tick a set, with an
  optional time per exercise. The screen stays awake from your first set until you finish.
- **Both sides or one side**: exercises that can be done either way get a switch when logging. One-side
  numbers are per side, left and right reps can be split, left + right counts as one set, and prefills,
  records and charts never mix the two.
- **Notes and records**: a lasting note per exercise plus one for the day; a badge when a set beats your
  best weight, or your most reps at a weight, for the same gym, variant and side.
- **Gym profiles**: rename one with the pencil in Settings. Past workouts move to the new name with it.
- **Edit past workouts**: Progress → Sessions → pick one → Edit workout.
- **Swap / bank / quick add**: swap opens the bank pre-filtered to the same muscle, just today or
  permanent. Custom exercises map muscles by tapping the body map (tap once = primary 1.0,
  twice = secondary 0.5). History is keyed by exercise id, so swaps never lose history.
  Exercises you can do on different equipment are separate entries, such as Lateral Raise (Dumbbell),
  (Machine) and (Cable), each with its own history, tip and form animation.
- **Male or female body**: Settings → Gender (or `gender` in the config) picks the figure for the
  muscle map and the form animations.
- **Muscle map**: score per region = Σ working sets × muscle weight over the last 8 days.
  Under / in range / over colouring against editable ranges, gap alerts with swap suggestions.
- **Cardio**: minutes, distance, optional average HR and a talk-test yes/no.
- **Safety cues** (toggle): rep-cap and RIR 0 flags, breathing reminder, high-strain badge,
  weight-bump hint when every set hits the cap.
- **Diet**: checklist grouped by meal, with items you tick (`"type": "check"`) and items you count by
  the piece (`"type": "counter"`, with − and + and no upper limit). `"optional": true` keeps an item
  out of the required count; `"assumed": true` tags a rough credit for food you can't track exactly.
  Rings at the top show calories and protein against your targets. Optional items have their own
  section after the meals, and "Add a meal" under it is for the odd meal you type in by hand. Also
  supplements, per-sitting caps on ticked items, editable past days and a streak. The diet day changes
  at midnight (the workout day at 3 am).
- **Water**: a row of glasses in the Diet tab that fill up with − and + (one standard glass, 300 ml by
  default, per tap), with the day's goal marked. Rest, training and other (cardio-only) days can have their own goal. Set the glass size and
  goals in Settings, or with `waterTracker` in the config (see `my-config.example.json`).
- **Bodyweight**: log, 7-day average, trend line, weekly-gain alert.
- **Progress**: top-set weight and volume per exercise, per-profile filter, muscle volume per cycle.
- **Ask AI about your progress** (Progress tab): copies a compact summary (training frequency, top
  sets and estimated 1RM trends, stalls, effort, muscle volume against targets, bodyweight trend and,
  if tracked, diet against targets) with a prompt, for any AI chat. The AI gives an overview and tips
  tied to the numbers, then answers questions. Nothing is sent from the app; "See what's shared" shows
  exactly what gets copied.
- **Past workouts with AI**: Settings → Bring in your history. Copy the prompt into any AI chat and
  share old logs in any form (spreadsheets, notes, screenshots). The AI matches exercises to the
  bank, fixes typos, sorts out one-side exercises, checks odd numbers with you, works out your split
  and replies with one JSON. Paste it to see a summary before anything is saved: workouts, new
  exercises, bodyweight, and the split it found, which you can take as yours. Pasting the same data
  twice adds nothing.
- **xlsx import** of an old tracker: map sheets to day types, review names, preview, idempotent commit.

## Development

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # Vitest logic tests (scoring, import, validation, diet, cycle)
npm run build      # type-check + production build into dist/
npm run sample-xlsx -- sample.xlsx   # fake workbook in the old tracker layout
npm run icons      # regenerate PNG icons
```

Deploys to GitHub Pages from `main` via `.github/workflows/deploy.yml`
(enable Pages → Source: GitHub Actions in the repo settings).
