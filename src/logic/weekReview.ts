import type { TemplateId } from '../data/templates'
import { habits } from '../data/habits'
import { isDayComplete } from './challenge'
import { addDays, weekday, type ISODate } from './dates'
import { weightAverage } from './goals'
import type { AllData } from './stats'
import { planFor, type PlanSwaps } from './schedule'
import { defaultWorkHours, workDaysInWeek, type DaysOff, type WorkHours } from './workday'

const STRENGTH: TemplateId[] = ['strengthA', 'strengthB', 'strengthC']
const DESK: TemplateId[] = ['deskReset', 'deskResetShort']
const WALKS: TemplateId[] = ['walk', 'longWalk']

export type Focus =
  | { key: 'tooHard'; n: number }
  | { key: 'missedDay'; day: number }
  | { key: 'strength'; done: number }
  | { key: 'walk' }
  | { key: 'deskReset'; n: number }
  | { key: 'food' }
  | { key: 'weightUp' }
  | { key: 'steps' }
  | { key: 'keepGoing' }

export interface WeekReview {
  weekStart: ISODate
  strength: number
  strengthPlanned: number
  otherWorkouts: number
  /** Workouts (excluding desk resets) the week before, for comparison. */
  lastWeekWorkouts: number
  /** Change in the 7-day weight average over the week; undefined without weigh-ins at both ends. */
  weightChange?: number
  /** Walks done (in the app or ticked off) and the walking minutes logged that week. */
  walks: number
  walkMin: number
  deskResets: number
  /** Work days that week (desk resets are expected on these). */
  workDays: number
  /** Share of food-habit ticks out of everything possible this week (0–1). */
  food: number
  challengeDays: number
  /** Days the step goal was hit / days with steps logged. */
  stepDays: number
  stepsLogged: number
  activeDays: number
  focus: Focus
}

function days(weekStart: ISODate): ISODate[] {
  return Array.from({ length: 7 }, (_, i) => addDays(weekStart, i))
}

/** Strength days (Mon/Wed/Fri unless swapped) with no strength session that day, nor their own session made up later that week. */
function missedStrengthDays(data: AllData, weekStart: ISODate, swaps: PlanSwaps): number[] {
  const weekEnd = addDays(weekStart, 6)
  const strength = data.sessions.filter((s) => s.status === 'done' && STRENGTH.includes(s.templateId))
  const doneOn = new Set(strength.map((s) => s.date))
  return days(weekStart)
    .filter((d) => {
      const plan = planFor(d, swaps)
      if (plan.kind !== 'strength' || doneOn.has(d)) return false
      return !strength.some((s) => s.templateId === plan.options[0] && s.date > d && s.date <= weekEnd)
    })
    .map(weekday)
}

/** Summary of one Monday–Sunday week, plus one thing to focus on next week. */
export function weekReview(
  data: AllData,
  weekStart: ISODate,
  stepGoal: number,
  swaps: PlanSwaps = {},
  work: WorkHours = defaultWorkHours,
  daysOff: DaysOff = {},
): WeekReview {
  const week = days(weekStart)
  const weekEnd = week[6]
  const inWeek = (d: ISODate) => d >= weekStart && d <= weekEnd
  const done = data.sessions.filter((s) => s.status === 'done')
  const thisWeek = done.filter((s) => inWeek(s.date))
  const workouts = (list: typeof done) => list.filter((s) => !DESK.includes(s.templateId))
  const strength = thisWeek.filter((s) => STRENGTH.includes(s.templateId)).length
  const lastWeekStart = addDays(weekStart, -7)
  const lastWeekWorkouts = workouts(done.filter((s) => s.date >= lastWeekStart && s.date < weekStart)).length

  const daily = data.daily.filter((d) => inWeek(d.date))
  const deskResets = daily.filter((d) => d.deskReset).length
  const workDays = workDaysInWeek(weekStart, work, daysOff)
  // a week of vacation or sick days doesn't ask for desk resets
  const deskTarget = Math.min(3, workDays)
  const walks = thisWeek.filter((s) => WALKS.includes(s.templateId)).length
  const walkMin = daily.reduce((n, d) => n + (d.walkMin ?? 0), 0)
  const foodTicks = daily.reduce((n, d) => n + habits.filter((h) => d.food?.[h.id]).length, 0)
  const food = foodTicks / (habits.length * 7)
  const stepsLogged = daily.filter((d) => d.steps !== undefined).length
  const stepDays = daily.filter((d) => (d.steps ?? 0) >= stepGoal).length

  const tasks = new Map(data.challenges.map((c) => [c.month, c.tasks]))
  const challengeDays = data.challengeDays.filter((c) => inWeek(c.date) && isDayComplete(tasks.get(c.month) ?? [], c.done, c.date)).length

  const end = weightAverage(data.daily, weekEnd)
  const start = weightAverage(data.daily, addDays(weekStart, -1))
  const weightChange = end !== undefined && start !== undefined ? Math.round((end - start) * 10) / 10 : undefined

  const active = new Set([...thisWeek.map((s) => s.date), ...daily.filter((d) => d.deskReset).map((d) => d.date)])

  // the one thing to work on next week, most important first
  const missedNow = missedStrengthDays(data, weekStart, swaps)
  const missedBefore = missedStrengthDays(data, lastWeekStart, swaps)
  const repeat = missedNow.find((d) => missedBefore.includes(d))
  const tooHard = thisWeek.filter((s) => s.rating === 5).length
  let focus: Focus
  if (tooHard >= 2) focus = { key: 'tooHard', n: tooHard }
  else if (repeat !== undefined) focus = { key: 'missedDay', day: repeat }
  else if (strength < 3) focus = { key: 'strength', done: strength }
  else if (walks === 0) focus = { key: 'walk' }
  else if (deskResets < deskTarget) focus = { key: 'deskReset', n: deskTarget }
  else if (food < 0.5) focus = { key: 'food' }
  else if (weightChange !== undefined && weightChange > 0.5) focus = { key: 'weightUp' }
  else if (stepsLogged > 0 && stepDays < stepsLogged / 2) focus = { key: 'steps' }
  else focus = { key: 'keepGoing' }

  return {
    weekStart,
    strength,
    strengthPlanned: 3,
    otherWorkouts: workouts(thisWeek).length - strength,
    lastWeekWorkouts,
    weightChange,
    walks,
    walkMin,
    deskResets,
    workDays,
    food,
    challengeDays,
    stepDays,
    stepsLogged,
    activeDays: active.size,
    focus,
  }
}
