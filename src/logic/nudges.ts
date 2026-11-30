import type { DailyLog, Session } from '../db/db'
import { habits } from '../data/habits'
import { addDays, diffDays, weekday, type ISODate } from './dates'

/** Days since the last weigh-in before or on `date`; undefined if there's none. */
export function daysSinceWeighIn(daily: DailyLog[], date: ISODate): number | undefined {
  const last = daily.filter((d) => d.weightKg && d.date <= date).map((d) => d.date).sort().pop()
  return last === undefined ? undefined : diffDays(last, date)
}

/**
 * Weigh in once a week: Monday morning, or any day once the last one is a week old.
 * The 7-day average behind the weight goal needs these.
 */
export function weighInDue(daily: DailyLog[], date: ISODate): boolean {
  const since = daysSinceWeighIn(daily, date)
  if (since === 0) return false
  return weekday(date) === 0 || since === undefined || since >= 7
}

const WALKS = ['walk', 'longWalk']

/** Days since the last walk (a walk session, or walking minutes on the day); undefined if none yet. */
export function daysSinceWalk(sessions: Session[], daily: DailyLog[], date: ISODate): number | undefined {
  const dates = [
    ...sessions.filter((s) => s.status === 'done' && WALKS.includes(s.templateId)).map((s) => s.date),
    ...daily.filter((d) => (d.walkMin ?? 0) > 0).map((d) => d.date),
  ].filter((d) => d <= date)
  const last = dates.sort().pop()
  return last === undefined ? undefined : diffDays(last, date)
}

export type WalkNudge = { kind: 'longWalk' | 'quiet'; days?: number }

/**
 * Saturday is long-walk day: a reminder until it's done, with when the last long walk was.
 * Other days, a reminder once 4 days have gone by without any walk.
 */
export function walkNudge(sessions: Session[], daily: DailyLog[], date: ISODate): WalkNudge | null {
  const since = daysSinceWalk(sessions, daily, date)
  if (weekday(date) === 5) {
    const long = sessions.filter((s) => s.status === 'done' && s.templateId === 'longWalk' && s.date <= date).map((s) => s.date).sort().pop()
    if (long === date) return null
    return { kind: 'longWalk', days: long === undefined ? undefined : diffDays(long, date) }
  }
  if (since === 0) return null
  if (since === undefined || since >= 4) return { kind: 'quiet', days: since }
  return null
}

/**
 * The habits ticked most over the last 30 days (ties keep the list order), for the
 * evening check-in. With no history yet, the first ones on the list.
 */
export function topHabits(daily: DailyLog[], date: ISODate, n = 3): string[] {
  const from = addDays(date, -30)
  const count = new Map(habits.map((h) => [h.id, 0]))
  for (const d of daily) {
    if (d.date < from || d.date >= date) continue
    for (const h of habits) if (d.food?.[h.id]) count.set(h.id, count.get(h.id)! + 1)
  }
  return habits
    .map((h, i) => ({ id: h.id, n: count.get(h.id)!, i }))
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .slice(0, n)
    .map((h) => h.id)
}

/** Evening hour from which the habit check-in shows. */
export const CHECK_IN_HOUR = 19
