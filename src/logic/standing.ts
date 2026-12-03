import { addDays, type ISODate } from './dates'
import type { WorkTimes } from './workday'

/**
 * Standing desk: a work session switches between sitting and standing. Standing time is
 * counted from timestamps and added to the day's log when you sit down or stop.
 */

export type DeskMode = 'off' | 'sitting' | 'standing'

export interface DeskState {
  mode: DeskMode
  /** When the current mode began. */
  since: number
  /** When the last switch reminder was given (0 = none yet). */
  remindedAt: number
  /** When the last break or end-of-day notice was given (0 = none yet). */
  noticedAt: number
}

export const deskOff: DeskState = { mode: 'off', since: 0, remindedAt: 0, noticedAt: 0 }

/** The work day the current mode began in; without one (a day off, a weekend) there's no break or end. */
export type DeskDay = WorkTimes | undefined

/** Milliseconds of [from, to) that fall outside the lunch break. */
function minusBreak(from: number, to: number, day: DeskDay): number {
  const total = Math.max(0, to - from)
  if (!day) return total
  const overlap = Math.max(0, Math.min(to, day.breakEnd) - Math.max(from, day.breakStart))
  return total - overlap
}

/** Minutes of standing finished by leaving the current mode at `now`. The break doesn't count. */
export function standingMinutes(s: DeskState, now: number, day?: DeskDay): number {
  return s.mode === 'standing' ? Math.round(minusBreak(s.since, now, day) / 60_000) : 0
}

/** Moves to `mode`; returns the new state and the standing minutes to log. */
export function switchMode(s: DeskState, mode: DeskMode, now: number, day?: DeskDay): { state: DeskState; addMin: number } {
  if (mode === s.mode) return { state: s, addMin: 0 }
  const addMin = standingMinutes(s, now, day)
  return { state: mode === 'off' ? deskOff : { mode, since: now, remindedAt: 0, noticedAt: 0 }, addMin }
}

/** When the current interval began: coming back from the break starts it over. */
export function intervalStart(s: DeskState, now: number, day?: DeskDay): number {
  return day && s.since < day.breakEnd && now >= day.breakEnd ? Math.max(s.since, day.breakEnd) : s.since
}

export function onBreak(now: number, day?: DeskDay): boolean {
  return !!day && now >= day.breakStart && now < day.breakEnd
}

/**
 * Time to switch: the current mode has lasted its interval and no reminder was given for it
 * yet. Quiet during the break; after it, the interval starts again.
 */
export function reminderDue(s: DeskState, now: number, standMin: number, sitMin: number, day?: DeskDay): boolean {
  if (s.mode === 'off' || onBreak(now, day)) return false
  const from = intervalStart(s, now, day)
  if (s.remindedAt >= from && s.remindedAt > 0) return false
  const limit = (s.mode === 'standing' ? standMin : sitMin) * 60_000
  return now - from >= limit
}

/** How long a break or end-of-day notice stays worth giving after the moment passes. */
const NOTICE_WINDOW = 15 * 60_000

/** The break just began, or the work day just ended, while the desk is on. Each once. */
export function deskNotice(s: DeskState, now: number, day?: DeskDay): 'break' | 'end' | null {
  if (s.mode === 'off' || !day) return null
  for (const [kind, time] of [['end', day.end], ['break', day.breakStart]] as const) {
    if (s.since < time && now >= time && now < time + NOTICE_WINDOW && s.noticedAt < time) return kind
  }
  return null
}

/** A desk left on is stopped 2 h after the work day ends; returns the moment to stop it at. */
export const AUTO_STOP_AFTER = 2 * 60 * 60_000

export function autoStopAt(s: DeskState, now: number, day?: DeskDay): number | null {
  if (s.mode === 'off' || !day) return null
  const end = Math.max(day.end, s.since)
  return now >= end + AUTO_STOP_AFTER ? end : null
}

/** Reads a saved state, falling back to "off" for anything malformed. */
export function parseDesk(raw: unknown): DeskState {
  if (!raw || typeof raw !== 'object') return deskOff
  const r = raw as Partial<DeskState> & { reminded?: boolean }
  if ((r.mode !== 'sitting' && r.mode !== 'standing') || typeof r.since !== 'number') return deskOff
  // older saves had a flag instead of a time
  const remindedAt = typeof r.remindedAt === 'number' ? r.remindedAt : r.reminded ? r.since : 0
  const noticedAt = typeof r.noticedAt === 'number' ? r.noticedAt : 0
  return { mode: r.mode, since: r.since, remindedAt, noticedAt }
}

/** Standing minutes for the `days` days up to and including `end`, oldest first (0 for days without a log). */
export function standHistory(daily: { date: ISODate; standMin?: number }[], end: ISODate, days = 14): { date: ISODate; min: number }[] {
  const byDate = new Map(daily.map((d) => [d.date, d.standMin ?? 0]))
  return Array.from({ length: days }, (_, i) => {
    const date = addDays(end, i - days + 1)
    return { date, min: byDate.get(date) ?? 0 }
  })
}
