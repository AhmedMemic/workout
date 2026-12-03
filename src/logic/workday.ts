import { addDays, diffDays, weekday, type ISODate } from './dates'

/**
 * Office hours and days off. The standing desk and the desk reset only matter on work days;
 * vacation, holidays, sick days and weekends leave them out.
 */

export type DayOffKind = 'vacation' | 'holiday' | 'sick' | 'off'
export const dayOffKinds: DayOffKind[] = ['vacation', 'holiday', 'sick', 'off']

/** Date → why there's no work that day. */
export type DaysOff = Record<ISODate, DayOffKind>

/** Times are 'HH:MM', local. */
export interface WorkHours {
  /** Work weekdays, 0 = Monday. */
  days: number[]
  start: string
  end: string
  breakAt: string
  breakMin: number
  /** Friday break (Jumu'ah), which moves with the clocks: standard time and summer time. */
  fridayBreakWinter: string
  fridayBreakSummer: string
}

export const defaultWorkHours: WorkHours = {
  days: [0, 1, 2, 3, 4],
  start: '08:55',
  end: '17:00',
  breakAt: '14:00',
  breakMin: 60,
  fridayBreakWinter: '11:55',
  fridayBreakSummer: '12:55',
}

/** 'HH:MM' → minutes after midnight (0 for anything malformed). */
export function toMinutes(hhmm: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm)
  return m ? Math.min(24 * 60, Number(m[1]) * 60 + Number(m[2])) : 0
}

export function fromMinutes(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`
}

/** Local timestamp of `min` minutes after midnight on `date`. */
export function at(date: ISODate, min: number): number {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(y, m - 1, d, 0, min).getTime()
}

/** Whether `date` is on summer time (the clocks are ahead of their winter setting). */
export function isSummerTime(date: ISODate): boolean {
  const y = Number(date.slice(0, 4))
  const winter = Math.max(new Date(y, 0, 1).getTimezoneOffset(), new Date(y, 6, 1).getTimezoneOffset())
  return new Date(at(date, 12 * 60)).getTimezoneOffset() < winter
}

export function isWorkDay(date: ISODate, work: WorkHours, daysOff: DaysOff): boolean {
  return work.days.includes(weekday(date)) && !daysOff[date]
}

export interface WorkTimes {
  start: number
  end: number
  breakStart: number
  breakEnd: number
}

/** The day's work window and break as timestamps (Friday's break follows the season). */
export function workTimes(date: ISODate, work: WorkHours, summer = isSummerTime(date)): WorkTimes {
  const breakAt = weekday(date) === 4 ? (summer ? work.fridayBreakSummer : work.fridayBreakWinter) : work.breakAt
  const b = toMinutes(breakAt)
  return {
    start: at(date, toMinutes(work.start)),
    end: at(date, toMinutes(work.end)),
    breakStart: at(date, b),
    breakEnd: at(date, b + work.breakMin),
  }
}

export type WorkPhase = 'dayOff' | 'free' | 'before' | 'work' | 'break' | 'after'

/** Where `now` falls in the day: a day off, a non-work day ('free'), or a part of the work day. */
export function workPhase(date: ISODate, now: number, work: WorkHours, daysOff: DaysOff, summer?: boolean): WorkPhase {
  if (daysOff[date]) return 'dayOff'
  if (!work.days.includes(weekday(date))) return 'free'
  const w = workTimes(date, work, summer)
  if (now < w.start) return 'before'
  if (now >= w.end) return 'after'
  if (now >= w.breakStart && now < w.breakEnd) return 'break'
  return 'work'
}

/** Marks every day from `from` to `to` (inclusive) as off; `kind` null clears them. */
export function setDaysOff(daysOff: DaysOff, from: ISODate, to: ISODate, kind: DayOffKind | null): DaysOff {
  const next = { ...daysOff }
  const [a, b] = from <= to ? [from, to] : [to, from]
  for (let d = a; d <= b; d = addDays(d, 1)) {
    if (kind) next[d] = kind
    else delete next[d]
  }
  return next
}

export interface DayOffRun {
  from: ISODate
  to: ISODate
  kind: DayOffKind
}

/** Days off from `since` on, merged into runs of consecutive days of the same kind. */
export function dayOffRuns(daysOff: DaysOff, since: ISODate): DayOffRun[] {
  const runs: DayOffRun[] = []
  for (const date of Object.keys(daysOff).filter((d) => d >= since).sort()) {
    const kind = daysOff[date]
    const last = runs.at(-1)
    if (last && last.kind === kind && diffDays(last.to, date) === 1) last.to = date
    else runs.push({ from: date, to: date, kind })
  }
  return runs
}

/** Drops days off older than `keepFrom`, so the setting doesn't grow forever. */
export function pruneDaysOff(daysOff: DaysOff, keepFrom: ISODate): DaysOff {
  return Object.fromEntries(Object.entries(daysOff).filter(([d]) => d >= keepFrom))
}

/** Work days in the Monday–Sunday week starting at weekStart. */
export function workDaysInWeek(weekStart: ISODate, work: WorkHours, daysOff: DaysOff): number {
  return Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)).filter((d) => isWorkDay(d, work, daysOff)).length
}
