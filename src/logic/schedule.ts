import { templates, type TemplateId } from '../data/templates'
import { addDays, diffDays, startOfWeek, weekday, type ISODate } from './dates'
import type { DaysOff } from './workday'

export type DayKind = 'strength' | 'cardio' | 'walk' | 'rest'

export interface DayPlan {
  kind: DayKind
  /** Suggested session; the first is the default. Empty on rest days. */
  options: TemplateId[]
}

/** Weekly schedule (Workout program › Weekly schedule), Monday first. */
const week: DayPlan[] = [
  { kind: 'strength', options: ['strengthA'] },
  { kind: 'cardio', options: ['walk', 'lowImpactCircuit', 'dumbbellComplex'] },
  { kind: 'strength', options: ['strengthB'] },
  { kind: 'cardio', options: ['boxingRounds', 'walk'] },
  { kind: 'strength', options: ['strengthC'] },
  { kind: 'walk', options: ['longWalk'] },
  { kind: 'rest', options: [] },
]

/**
 * Days the user moved around on the Plan screen: date → weekday index (0 = Mon) of the
 * default plan that day now follows. Missing dates keep their own weekday's plan.
 */
export type PlanSwaps = Record<ISODate, number>

const slotOf = (date: ISODate, swaps: PlanSwaps): number => swaps[date] ?? weekday(date)

export function planFor(date: ISODate, swaps: PlanSwaps = {}): DayPlan {
  return week[slotOf(date, swaps)]
}

/** Planned rest day, or a sick day: an empty one doesn't break the streak. */
export function isRestDay(date: ISODate, swaps: PlanSwaps = {}, daysOff: DaysOff = {}): boolean {
  return planFor(date, swaps).kind === 'rest' || daysOff[date] === 'sick'
}

/** Swap what two days are planned to do. Days back on their own plan drop out of the map. */
export function swapDays(swaps: PlanSwaps, a: ISODate, b: ISODate): PlanSwaps {
  const next = { ...swaps }
  const set = (d: ISODate, slot: number) => {
    if (slot === weekday(d)) delete next[d]
    else next[d] = slot
  }
  const sa = slotOf(a, swaps)
  set(a, slotOf(b, swaps))
  set(b, sa)
  return next
}

/** Drop every swap in the Monday–Sunday week starting at weekStart. */
export function resetWeekSwaps(swaps: PlanSwaps, weekStart: ISODate): PlanSwaps {
  const end = addDays(weekStart, 6)
  return Object.fromEntries(Object.entries(swaps).filter(([d]) => d < weekStart || d > end))
}

export function weekHasSwaps(swaps: PlanSwaps, weekStart: ISODate): boolean {
  const end = addDays(weekStart, 6)
  return Object.keys(swaps).some((d) => d >= weekStart && d <= end)
}

export interface ProgramPosition {
  /** 1-based 4-week block. */
  block: number
  /** 1–4 within the block. */
  week: number
  deload: boolean
}

export function programPosition(startDate: ISODate, date: ISODate): ProgramPosition {
  const days = Math.max(0, diffDays(startDate, date))
  const weekIndex = Math.floor(days / 7)
  const block = Math.floor(weekIndex / 4) + 1
  const weekInBlock = (weekIndex % 4) + 1
  return { block, week: weekInBlock, deload: weekInBlock === 4 }
}

/** Sets per exercise: block 1 = 2, then 3; deload week = one less. */
export function setsFor(pos: ProgramPosition): number {
  const base = pos.block === 1 ? 2 : 3
  return pos.deload ? Math.max(1, base - 1) : base
}

/**
 * Strength sessions planned earlier this week (Mon → yesterday) and not done on any day of
 * it yet, in plan order. They stay on offer until Sunday. On a Monday, a strength day
 * moved onto Sunday still counts.
 */
export function missedStrength(date: ISODate, doneByDate: Map<ISODate, TemplateId[]>, swaps: PlanSwaps = {}): TemplateId[] {
  const from = weekday(date) === 0 ? addDays(date, -1) : startOfWeek(date)
  const done = new Set<TemplateId>()
  for (let d = from; d <= date; d = addDays(d, 1)) for (const id of doneByDate.get(d) ?? []) done.add(id)
  const missed: TemplateId[] = []
  for (let d = from; d < date; d = addDays(d, 1)) {
    const p = planFor(d, swaps)
    if (p.kind === 'strength' && !done.has(p.options[0]) && !missed.includes(p.options[0])) missed.push(p.options[0])
  }
  return missed
}

/** Strength sessions this Monday–Sunday week that aren't done yet. */
export function strengthLeft(date: ISODate, doneByDate: Map<ISODate, TemplateId[]>, swaps: PlanSwaps = {}): { left: number; planned: number } {
  const weekStart = startOfWeek(date)
  const done = new Set<TemplateId>()
  const planned = new Set<TemplateId>()
  for (let i = 0; i < 7; i++) {
    const d = addDays(weekStart, i)
    const p = planFor(d, swaps)
    if (p.kind === 'strength') planned.add(p.options[0])
    if (d <= date) for (const id of doneByDate.get(d) ?? []) done.add(id)
  }
  return { left: [...planned].filter((id) => !done.has(id)).length, planned: planned.size }
}

/**
 * Today's main session. Strength missed earlier in the week is offered as a make-up: first
 * on a non-strength day (unless strength is already done today), after today's own plan on
 * a strength day.
 */
export function sessionOptionsFor(
  date: ISODate,
  doneByDate: Map<ISODate, TemplateId[]>,
  swaps: PlanSwaps = {},
): {
  plan: DayPlan
  options: TemplateId[]
  makeUps: TemplateId[]
} {
  const plan = planFor(date, swaps)
  const makeUps = missedStrength(date, doneByDate, swaps).filter((id) => !plan.options.includes(id))
  if (plan.kind === 'strength') return { plan, options: [...plan.options, ...makeUps], makeUps }

  const strengthToday = (doneByDate.get(date) ?? []).filter((id) => templates[id].kind === 'strength')
  const options = strengthToday.length
    ? [...strengthToday, ...plan.options, ...makeUps]
    : [...makeUps, ...plan.options]
  return { plan, options: [...new Set(options)], makeUps }
}
