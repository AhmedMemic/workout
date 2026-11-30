import type { TestResult } from '../db/db'
import { addDays, diffDays, type ISODate } from './dates'

export const RETEST_DAYS = 28

export interface TestStatus {
  due: boolean
  /** First day of the current 4-week window; a test on or after it counts. */
  since: ISODate
  /** 1 = baseline, 2 = first re-test… */
  number: number
  /** Start of the next window. */
  next: ISODate
}

/** Baseline in the first week, then a re-test every 4 weeks from the program start. */
export function testStatus(startDate: ISODate, testDates: ISODate[], today: ISODate): TestStatus {
  const days = Math.max(0, diffDays(startDate, today))
  const n = Math.floor(days / RETEST_DAYS)
  const since = addDays(startDate, n * RETEST_DAYS)
  return {
    due: !testDates.some((d) => d >= since && d <= today),
    since,
    number: n + 1,
    next: addDays(since, RETEST_DAYS),
  }
}

export type TestKey = Exclude<keyof TestResult, 'id' | 'date'>
export const toeOrder = ['knee', 'shin', 'ankle', 'toes', 'floor'] as const

export interface TestChange {
  key: TestKey
  from: number | string
  to: number | string
  /** Numeric change (toe touch: steps along `toeOrder`); 0 = no change. */
  delta: number
  better: boolean
}

export interface TestComparison {
  baseline: ISODate
  latest: ISODate
  changes: TestChange[]
}

const lowerIsBetter = (key: TestKey) => key === 'waistCm'

/**
 * Baseline against the latest test, for every measure both have. Undefined until
 * there are two tests.
 */
export function testComparison(tests: TestResult[]): TestComparison | undefined {
  const sorted = [...tests].sort((a, b) => a.date.localeCompare(b.date) || (a.id ?? 0) - (b.id ?? 0))
  if (sorted.length < 2) return undefined
  const latest = sorted[sorted.length - 1]
  const keys: TestKey[] = ['pushups', 'plankSec', 'squats60', 'hangSec', 'waistCm', 'balanceLeftSec', 'balanceRightSec', 'toeTouch']
  const changes: TestChange[] = []
  for (const key of keys) {
    const to = latest[key]
    // the first test that measured it, so a measure added later still has a start
    const first = sorted.find((r) => r !== latest && r[key] !== undefined)
    if (to === undefined || !first) continue
    const from = first[key]!
    const delta =
      key === 'toeTouch'
        ? toeOrder.indexOf(to as (typeof toeOrder)[number]) - toeOrder.indexOf(from as (typeof toeOrder)[number])
        : Math.round(((to as number) - (from as number)) * 10) / 10
    changes.push({ key, from, to, delta, better: lowerIsBetter(key) ? delta < 0 : delta > 0 })
  }
  return { baseline: sorted[0].date, latest: latest.date, changes }
}
