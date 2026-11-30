import { useLiveQuery } from 'dexie-react-hooks'
import { db, type ChallengeDay, type CornerDB, type DailyLog, type Goal, type LoggedSet, type Session, type Track } from './db'
import { CUSTOM_IDEA, challengeIdeas, starterChallenge, type ChallengeTask } from '../data/challenges'
import type { L10n } from '../i18n/I18nProvider'
import type { TemplateId } from '../data/templates'
import type { ChainId } from '../data/types'
import { addDays, dayOfMonth, monthKey, today, type ISODate } from '../logic/dates'
import { STEP_UP_AT, isDayComplete, monthCompletion, stepUpTasks } from '../logic/challenge'
import { lastSetsByExercise, type Levels } from '../logic/progression'
import type { AllData } from '../logic/stats'
import { currentValue, isReached } from '../logic/goals'
import { trackName } from '../logic/music'

// ── Daily log ──────────────────────────────────────────────────

export function useDaily(date: ISODate): DailyLog | undefined {
  return useLiveQuery(() => db.daily.get(date), [date])
}

export async function updateDaily(date: ISODate, patch: Partial<Omit<DailyLog, 'date'>>): Promise<void> {
  await db.transaction('rw', db.daily, async () => {
    const current = (await db.daily.get(date)) ?? { date }
    await db.daily.put({ ...current, ...patch, date })
  })
}

export async function toggleFood(date: ISODate, habitId: string): Promise<void> {
  await db.transaction('rw', db.daily, async () => {
    const current = (await db.daily.get(date)) ?? { date }
    const food = { ...current.food, [habitId]: !current.food?.[habitId] }
    await db.daily.put({ ...current, food })
  })
}

// ── Sessions ───────────────────────────────────────────────────

/** Done session templates per date, for the last `days` days up to `to`. */
export function useDoneByDate(to: ISODate, days = 2): Map<ISODate, TemplateId[]> | undefined {
  return useLiveQuery(async () => {
    const from = addDays(to, -days)
    const rows = await db.sessions.where('date').between(from, to, true, true).toArray()
    const map = new Map<ISODate, TemplateId[]>()
    for (const s of rows) if (s.status === 'done') map.set(s.date, [...(map.get(s.date) ?? []), s.templateId])
    return map
  }, [to, days])
}

/** Log a session done without the player (forgot to track it). Walks also add their minutes to the day. */
export async function markSessionDone(date: ISODate, templateId: TemplateId, walkMin?: number): Promise<void> {
  await db.transaction('rw', db.sessions, db.daily, async () => {
    const now = Date.now()
    await db.sessions.add({ date, templateId, status: 'done', startedAt: now, endedAt: now, sets: [], manual: true, ...(walkMin && { walkMin }) })
    if (walkMin) {
      const existing = (await db.daily.get(date))?.walkMin ?? 0
      await updateDaily(date, { walkMin: existing + walkMin })
    }
  })
}

/** Undo `markSessionDone`. */
export async function removeManualSession(session: Session): Promise<void> {
  await db.transaction('rw', db.sessions, db.daily, async () => {
    await db.sessions.delete(session.id!)
    if (session.walkMin) {
      const existing = (await db.daily.get(session.date))?.walkMin ?? 0
      await updateDaily(session.date, { walkMin: Math.max(0, existing - session.walkMin) || undefined })
    }
  })
}

export function useManualSessions(from: ISODate, to: ISODate): Session[] | undefined {
  return useLiveQuery(async () => {
    const rows = await db.sessions.where('date').between(from, to, true, true).toArray()
    return rows.filter((s) => s.manual && s.status === 'done')
  }, [from, to])
}

export function useDoneSessions(): Session[] | undefined {
  return useLiveQuery(() => db.sessions.where('status').equals('done').toArray(), [])
}

/**
 * Every set from finished sessions (personal records compare against these), leaving out
 * the session in progress, which still needs it after it's marked done for the summary.
 */
export function useDoneSets(exceptId?: number): LoggedSet[] | undefined {
  return useLiveQuery(async () => {
    const done = await db.sessions.where('status').equals('done').toArray()
    return done.filter((s) => s.id !== exceptId).flatMap((s) => s.sets)
  }, [exceptId])
}

/** Last time's sets per exercise (see `lastSetsByExercise`), leaving out the session in progress. */
export function useLastSets(exceptId?: number): Map<string, LoggedSet[]> | undefined {
  return useLiveQuery(async () => lastSetsByExercise(await db.sessions.where('status').equals('done').toArray(), exceptId), [exceptId])
}

export function useActiveSession() {
  return useLiveQuery(() => db.sessions.where('status').equals('active').last(), [])
}

// ── Levels ─────────────────────────────────────────────────────

export function useLevels(): Levels | undefined {
  return useLiveQuery(async () => {
    const rows = await db.levels.toArray()
    return Object.fromEntries(rows.map((r) => [r.chain, r.step])) as Levels
  }, [])
}

export async function setLevel(chain: ChainId, step: number): Promise<void> {
  await db.levels.put({ chain, step })
}

// ── Monthly challenge ──────────────────────────────────────────

/**
 * Creates a month's challenge if it doesn't exist yet: last month's, stepped up after a
 * strong month (repeated otherwise), or the starter when there's nothing to build on.
 * Called ahead of time (from next month's preview), last month counts the days so far.
 */
export async function ensureChallenge(month: string, ideaId = starterChallenge.id): Promise<void> {
  if (await db.challenges.get(month)) return
  const prevMonth = monthKey(addDays(`${month}-01`, -1))
  const prev = await db.challenges.get(prevMonth)
  if (!prev) return replaceChallenge(month, ideaId)
  const rows = await db.challengeDays.where('month').equals(prevMonth).toArray()
  const now = today()
  const { done, days } = monthCompletion(prev, new Map(rows.map((r) => [r.date, r.done])), now)
  const up = days > 0 && done / days >= STEP_UP_AT
  await db.challenges.put({
    month,
    ideaId: prev.ideaId,
    ...(prev.name && { name: prev.name }),
    tasks: stepUpTasks(prev.tasks, up),
    startDay: monthKey(now) === month ? dayOfMonth(now) : 1,
    carried: { from: prevMonth, done, days, up },
  })
}

/** Sets the month's challenge. In the current month it starts today; otherwise on day 1. */
export async function replaceChallenge(month: string, ideaId: string): Promise<void> {
  const idea = challengeIdeas.find((c) => c.id === ideaId) ?? starterChallenge
  const now = today()
  const startDay = monthKey(now) === month ? dayOfMonth(now) : 1
  await db.challenges.put({ month, ideaId: idea.id, tasks: idea.tasks, startDay })
}

/** Saves edited tasks. A new challenge starts like a picked one; an existing one keeps its start day. */
export async function saveChallenge(month: string, name: L10n, tasks: ChallengeTask[], fresh: boolean): Promise<void> {
  const old = await db.challenges.get(month)
  const now = today()
  const startDay = !fresh && old ? old.startDay : monthKey(now) === month ? dayOfMonth(now) : 1
  await db.challenges.put({ month, ideaId: fresh || !old ? CUSTOM_IDEA : old.ideaId, name, tasks, startDay })
}

export function useChallenge(month: string) {
  return useLiveQuery(() => db.challenges.get(month), [month])
}

export function useChallengeDays(month: string): Map<ISODate, string[]> | undefined {
  return useLiveQuery(async () => {
    const rows = await db.challengeDays.where('month').equals(month).toArray()
    return new Map(rows.map((r: ChallengeDay) => [r.date, r.done]))
  }, [month])
}

export async function toggleChallengeTask(date: ISODate, taskId: string): Promise<void> {
  const month = monthKey(date)
  await db.transaction('rw', db.challengeDays, async () => {
    const row = (await db.challengeDays.get([month, date])) ?? { month, date, done: [] }
    const done = row.done.includes(taskId) ? row.done.filter((id) => id !== taskId) : [...row.done, taskId]
    await db.challengeDays.put({ ...row, done })
  })
}

// ── Streak ─────────────────────────────────────────────────────

/** Days with any activity: a finished session, the desk reset, or a full challenge day. */
export function useActiveDates(): Set<ISODate> | undefined {
  return useLiveQuery(async () => {
    const active = new Set<ISODate>()
    for (const s of await db.sessions.where('status').equals('done').toArray()) active.add(s.date)
    for (const d of await db.daily.toArray()) if (d.deskReset) active.add(d.date)
    const challenges = new Map((await db.challenges.toArray()).map((c) => [c.month, c.tasks]))
    for (const day of await db.challengeDays.toArray()) {
      const tasks = challenges.get(day.month)
      if (tasks && isDayComplete(tasks, day.done, day.date)) active.add(day.date)
    }
    return active
  }, [])
}

// ── Everything (progress, goals, badges) ───────────────────────

/** Every table the progress, goals and milestones need, in one read. */
export async function loadAllData(database: CornerDB = db): Promise<AllData> {
  const [sessions, daily, tests, goals, levelRows, challenges, challengeDays] = await Promise.all([
    database.sessions.toArray().then((rows) => rows.sort((a, b) => a.startedAt - b.startedAt)),
    database.daily.orderBy('date').toArray(),
    database.tests.orderBy('date').toArray(),
    database.goals.toArray(),
    database.levels.toArray(),
    database.challenges.toArray(),
    database.challengeDays.toArray(),
  ])
  const levels = Object.fromEntries(levelRows.map((r) => [r.chain, r.step])) as Levels
  return { sessions, daily, tests, goals, levels, challenges, challengeDays }
}

export function useAllData(): AllData | undefined {
  return useLiveQuery(() => loadAllData(), [])
}

// ── Goals ──────────────────────────────────────────────────────

export async function addGoal(goal: Omit<Goal, 'id'>): Promise<void> {
  await db.goals.add(goal)
}

export async function deleteGoal(id: number): Promise<void> {
  await db.goals.delete(id)
}

/** Stamps goals that are reached now, so they stay reached if the number moves back a bit. */
export async function markReachedGoals(data: AllData, date: ISODate): Promise<void> {
  for (const g of data.goals) {
    if (!g.reachedAt && isReached(g, currentValue(g.metric, data.daily, data.tests))) {
      await db.goals.update(g.id!, { reachedAt: date })
    }
  }
}

// ── Music ──────────────────────────────────────────────────────

export function useTracks(): Track[] | undefined {
  return useLiveQuery(() => db.tracks.orderBy('id').toArray(), [])
}

/** Saves songs picked from the phone. The files are copied into the app, so they play offline. */
export async function addTracks(files: File[]): Promise<number> {
  const audio = files.filter((f) => f.type.startsWith('audio/') || /\.(mp3|m4a|aac|ogg|opus|wav|flac)$/i.test(f.name))
  const now = Date.now()
  await db.tracks.bulkAdd(audio.map((f, i) => ({ name: trackName(f.name), size: f.size, blob: f, addedAt: now + i })))
  return audio.length
}

export async function deleteTrack(id: number): Promise<void> {
  await db.tracks.delete(id)
}
