# CLAUDE.md

**Corner** is a personal home-workout PWA for one user (Ahmed). It covers a 3-day strength plan, daily mobility, a workout player, habits, progress and a monthly challenge. The UI is in English and Bosnian (EN/BS). It runs offline and costs nothing to host: everything is stored on the device, with no backend.

Live site: https://ahmedmemic.github.io/workout/. Every push to `main` deploys there.

## Commands

```bash
npm run dev       # Vite dev server
npm test          # vitest run (logic, db, data integrity, player steps)
npm run build     # tsc --noEmit && vite build -> dist/
npm run preview   # serve dist/ (needed to test the service worker / offline)
npm run icons     # regenerate PWA icons from public/icon.svg (pwa-assets.config.ts)
```

Before committing, run `npm test && npm run build`. CI runs both, and a failure blocks the deploy.

## Stack

- Vite 8, React 18, TypeScript (strict), npm.
- `react-router-dom` uses **HashRouter**. GitHub Pages has no SPA fallback, so keep hash routes.
- Vite `base: '/workout/'`. Asset paths and the PWA `start_url`/`scope` all depend on it.
- `vite-plugin-pwa` with `autoUpdate`. Workbox precaches the whole app. Font subsets that Bosnian doesn't need (cyrillic, greek, vietnamese) are excluded from the precache.
- Dexie (IndexedDB) with `dexie-react-hooks` (`useLiveQuery`) for all persisted data.
- Self-hosted fonts via `@fontsource` (Inter, Space Grotesk), so they work offline. Don't use Google Fonts or CDNs.
- Plain CSS: design tokens in `src/styles/tokens.css`, plus one CSS Module per component or feature.
- Vitest runs in a `node` environment, with `fake-indexeddb` for db tests.

## Layout

```
src/
  App.tsx            routes + layout + BottomNav
  components/        shared UI (ui.tsx: Button/Card/Chip…, Sheet, CheckRow, Icon, Page, LangToggle)
  data/              static typed content: exercises, chains (progression ladders), templates
                     (strength A/B/C, warm-up, cool-down, desk reset, cardio), habits, challenges, labels
  db/                db.ts (Dexie schema), settings.ts, queries.ts, backup.ts (JSON export/import)
  logic/             pure functions: dates, schedule, progression, streak, challenge
  features/<screen>/ today, player, plan, exercises, progress, challenge, me
  hooks/             useCountdown (timestamp-based), device (wake lock, beep, vibrate)
  i18n/              I18nProvider (t() for UI keys, l() for bilingual data), en.ts, bs.ts
```

## Conventions

- **Bilingual everything.** UI strings go in `src/i18n/en.ts` with the same key in `bs.ts`. `bs` is typed against `en`'s keys, so a missing key fails `tsc`. User-facing text inside data is an `L10n` (`{ en, bs }`). Exercise `steps` must have the same number of lines in both languages, and a test checks this. Bosnian is Latin script (č ć š ž đ).
- **Every exercise has a drawing** in `src/data/figures.ts` (stick-figure poses in a 180×130 box, floor at y=121; body in text colour, gear in accent), rendered by `components/ExerciseFigure.tsx`. A test fails if an exercise has no drawing. Per-side exercises run as Left/Right steps unless marked `alternating`.
- **Data integrity is tested** (`src/data/data.test.ts`). Ids must be unique. Chains and templates must reference real exercises. Slot measures (reps/time) must fit every exercise a slot can resolve to. When you add or rename an exercise, run the tests.
- **Logic stays pure** in `src/logic/` and gets unit tests. Components read data through `useLiveQuery` and the helpers in `db/queries.ts`.
- **Dates** are local `YYYY-MM-DD` strings (`ISODate`, from `logic/dates.ts`). Don't use `toISOString()` for days, because it shifts to UTC.
- **Schema changes:** add a new `this.version(n)` in `db.ts`. Never edit an existing version, because the user's real data lives in it. If you add a table, also add it to `tableNames` so backups include it.
- **Settings** are key/value rows (`db/settings.ts`), and defaults are merged in on load.
- **Styling:** use the tokens (`var(--accent)` etc.), not raw colors. The theme is dark "Graphite & Lime": bg `#0E0F11`, accent `#C8F25A`. Design for phone width first (about 390 px). Keep tap targets ≥ `--tap` (44 px). The user has eye problems, so keep contrast and text size generous.
- Match the existing style: small components, short comments only where they explain *why*, and no new dependencies unless they're clearly worth it.

## Domain rules (from the training plan)

- **Weekly schedule:** Mon A / Wed B / Fri C (strength). Tue/Thu are cardio or a walk, Sat is a long walk, Sun is rest. A missed strength day stays on offer as a make-up until Sunday (`missedStrength`): first on a non-strength day, after the day's own session on a strength day; a session done later that week counts for its planned day. On Plan, today and later days of a week can be swapped with each other (`planSwaps` setting, date → weekday slot); every `planFor`/`isRestDay` caller passes the swaps.
- **Blocks:** 4 weeks, counted from the `startDate` setting. Block 1 uses 2 sets, later blocks 3. Week 4 is a deload (one set fewer).
- **Progression:** a template slot resolves to `chain.steps[level]`. If every set hits the top of the rep range, the level goes up next session. Each set starts from what was logged for it last time (`lastSetsByExercise`/`lastTimeFor`, never below the range minimum), so added reps carry over; a new exercise starts at the bottom. "Too hard / Too easy" moves one step for the remaining sets and saves the change. Fixed accessory slots can `rotate` through other exercises, one per 4-week block (`slotForBlock`; `buildSteps` takes the block); ladder slots never rotate. Three sessions of an exercise without beating the first one's best set count as a stall (`stallOf`), and the player and Plan then show tips.
- **Streak:** consecutive days with any activity (a session, a desk reset, or a full challenge day).
- **Monthly challenge:** one per month. The starter is 10 push-ups, a plank ramping 30→60 s, and 20 sit-ups. Ramps and day counts begin at `startDay`. Days before the start are not "missed". The month's tasks can be edited, or a custom challenge built (`ideaId: 'custom'`, name on the row). A task added mid-month gets `since`, and `isDayComplete(tasks, done, date)` ignores it before then, so past days stay complete. A new month is built from the last one (`ensureChallenge`): stepped up (`stepUpTasks`) when 80%+ of its days were complete, else its final targets repeat; the row gets `carried`. Next month's view previews this and can lock it in early.
- **Equipment:** 2×5 kg and 1×7 kg dumbbells, a stability ball, grip tools, a pedal resistance band, chair, wall, doorframe. No mat and no usable table, so no table exercises. A pull-up bar is optional.
- **Player:** timed work has a get-ready countdown (`readySec` setting, skipped right after a rest) and stops at zero with a beep. Voice cues use the Web Speech API (`say()` in `hooks/device.ts`), falling back to a Croatian or Serbian voice for Bosnian.
- **Marked done by hand:** walks and cardio done without the app can be ticked off on Today or on a past Plan day (`markSessionDone`): a done session with `manual: true`, no sets, and for walks the minutes (added to `daily.walkMin`, taken back on removal). Strength can't be, because progression needs the sets.
- **Walk time:** a walk stores its minutes on the session (`walkMin`), and history shows those, not end − start (`logic/sessionTime.ts`; older walks are capped by the day's `walkMin`). After 2 h the walk timer asks for the real minutes, in case it was left running.
- **Warm-up / cool-down:** each strength template names its own (`warmUp`/`coolDown`, matched to its lifts). Warm-ups are dynamic (RAMP) with one balance drill; cool-downs are static holds of about 30–60 s.
- **Short session:** strength days have a busy-day version (`?short=1`, stored as `session.short`): warm-up pulse plus its last 3 drills, the first two pairs at full sets, no grip finisher, and the first two cool-down stretches. It counts as done and can still level up.
- **Apartment:** exercises must be low-noise, so no jumping.
- **Balance:** Ahmed's single-leg balance is weak. Single-leg strength work starts supported (wall or doorframe): the `lunge` and `singleLegHinge` ladders start at the supported version. Balance practice is in the warm-up and desk resets, and the re-tests include a one-leg stand per side. Progress compares the two sides (`logic/balance.ts`): a side is "weaker" at 5 s or more and 20% or more behind, and once both legs reach 30 s it suggests loosening the grip on the wall.
- **Goals** (`goals` table, schema v2) track weight (7-day average) or a test metric, from a start value to a target; a goal is stamped `reachedAt` once and stays reached.
- **Re-tests:** baseline in the first 4-week window from `startDate`, then one per window (`logic/retest.ts`); Today shows a reminder until a test is logged or skipped. Once there are two tests, `testComparison` (baseline → latest) shows on Progress right after saving, and on Today for 7 days until dismissed (`testCompareSeen`).
- **Milestones** are computed from data, never stored (`logic/badges.ts` + `logic/stats.ts`); `seenBadges` in settings only tracks which ones Today has celebrated.
- **Week review** (`logic/weekReview.ts`) shows on Today on Sunday (this week) and Monday (last week) until dismissed, and always on Progress; it picks one focus for next week by fixed priority.
- **Month review** (`logic/monthReview.ts`) shows on Today during the first 7 days of a month for the month that just ended (until dismissed, `monthReviewSeen`), and on Progress for the last full month.
- **Nudges** (`logic/nudges.ts`, `today/Nudges.tsx`): a weigh-in on Monday or once the last is 7+ days old; a walk after 4 days without one, and on Saturday until the long walk is done. Each has a per-day "Not today" setting. The evening habit check-in (3 most-ticked habits, or all) is on the workout summary from 19:00 (`player/CheckInCard.tsx`), because workouts are usually at 21–23 h.
- **Steps** row on Today is off by default (`showSteps`); it still shows on a day that has steps logged.
- **App shortcuts:** the manifest's `shortcuts` open `#/today?do=workout|desk|weight`, handled by `today/useShortcut.ts`.
- **Backups:** Today nags when the last export (`lastBackupAt`) is 7+ days old; on Android the share sheet sends the file to Drive (as .txt when .json isn't shareable, so import accepts both). An import stamps `lastRestoreAt` and `restoredFrom` (the backup's date), shown on Me.
- **Standing desk:** Ahmed has a sit/stand desk at his home office. A desk session (`logic/standing.ts`, `hooks/standingDesk.ts`) switches between sitting and standing. It adds standing minutes to `daily.standMin` (on the day the stand began), and it reminds him to switch after `standForMin` / `sitForMin`. Like the quick timer, its live state is kept in localStorage, not Dexie. It doesn't count toward the streak.
- **Work hours** (`work` setting, `logic/workday.ts`): Mon–Fri 08:55–17:00 with a 1 h break at 14:00; on Friday the break is at Jumu'ah (11:55 in winter, `fridayBreakSummer` in summer time, switched by `isSummerTime`). The desk follows them: break time doesn't count as standing, switch reminders are quiet in the break and their interval restarts after it, a notice comes once at the break and at the end of work, and a desk left on stops itself 2 h after work, counted up to the end (`autoStopAt`). The sheet's "off" text depends on the phase (before / break / after / no work / day off). During the break Today offers a short desk reset (`breakResetSnoozed`).
- **Days off** (`daysOff` setting, date → vacation / holiday / sick / off; set from the chip on Today or on Me): on days off and non-work days the desk reset and standing desk rows leave Today (unless already used), and the week review asks for desk resets only up to that week's work days (`workDaysInWeek`, at most 3). A sick day also counts as a rest day for the streak (`isRestDay(d, swaps, daysOff)`), and the streak steps over a run of them.
- **Food:** habits are tracked, but there is no calorie or diet tracking, because meals are shared with family.

## Deploy

`.github/workflows/deploy.yml` runs `npm ci`, `npm test` and `npm run build`, then deploys to GitHub Pages on every push to `main`. The repo must stay public for free Pages. Commit or push only when asked.
