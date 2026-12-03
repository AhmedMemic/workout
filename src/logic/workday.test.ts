import { describe, expect, it } from 'vitest'
import {
  at,
  dayOffRuns,
  defaultWorkHours,
  fromMinutes,
  isWorkDay,
  pruneDaysOff,
  setDaysOff,
  toMinutes,
  workDaysInWeek,
  workPhase,
  workTimes,
} from './workday'

const MON = '2026-11-30'
const FRI = '2026-12-04'
const SAT = '2026-12-05'
const w = defaultWorkHours

describe('work day', () => {
  it('reads and writes clock times', () => {
    expect(toMinutes('08:55')).toBe(535)
    expect(toMinutes('nonsense')).toBe(0)
    expect(fromMinutes(535)).toBe('08:55')
  })

  it('works Monday to Friday unless the day is off', () => {
    expect(isWorkDay(MON, w, {})).toBe(true)
    expect(isWorkDay(SAT, w, {})).toBe(false)
    expect(isWorkDay(MON, w, { [MON]: 'sick' })).toBe(false)
  })

  it('moves the Friday break with the clocks', () => {
    expect(workTimes(MON, w, false).breakStart).toBe(at(MON, 14 * 60))
    expect(workTimes(FRI, w, false).breakStart).toBe(at(FRI, 11 * 60 + 55))
    expect(workTimes(FRI, w, false).breakEnd).toBe(at(FRI, 12 * 60 + 55))
    expect(workTimes(FRI, w, true).breakStart).toBe(at(FRI, 12 * 60 + 55))
  })

  it('knows where in the day it is', () => {
    const phase = (date: string, hh: number, mm = 0) => workPhase(date, at(date, hh * 60 + mm), w, { [SAT]: 'off' }, false)
    expect(phase(MON, 8, 54)).toBe('before')
    expect(phase(MON, 8, 55)).toBe('work')
    expect(phase(MON, 14, 30)).toBe('break')
    expect(phase(MON, 15)).toBe('work')
    expect(phase(MON, 17)).toBe('after')
    expect(phase(FRI, 12)).toBe('break')
    expect(phase(FRI, 14, 30)).toBe('work')
    expect(phase('2026-12-06', 10)).toBe('free')
    expect(phase(SAT, 10)).toBe('dayOff')
  })

  it('marks, clears and groups days off', () => {
    const off = setDaysOff({}, '2026-12-23', '2026-12-21', 'vacation')
    expect(Object.keys(off)).toEqual(['2026-12-21', '2026-12-22', '2026-12-23'])
    const more = { ...off, '2026-12-24': 'holiday' as const, '2027-01-01': 'holiday' as const }
    expect(dayOffRuns(more, '2026-12-22')).toEqual([
      { from: '2026-12-22', to: '2026-12-23', kind: 'vacation' },
      { from: '2026-12-24', to: '2026-12-24', kind: 'holiday' },
      { from: '2027-01-01', to: '2027-01-01', kind: 'holiday' },
    ])
    expect(setDaysOff(off, '2026-12-22', '2026-12-22', null)).toEqual({ '2026-12-21': 'vacation', '2026-12-23': 'vacation' })
    expect(pruneDaysOff(more, '2026-12-24')).toEqual({ '2026-12-24': 'holiday', '2027-01-01': 'holiday' })
  })

  it('counts work days in a week', () => {
    expect(workDaysInWeek(MON, w, {})).toBe(5)
    expect(workDaysInWeek(MON, w, setDaysOff({}, MON, FRI, 'vacation'))).toBe(0)
    expect(workDaysInWeek(MON, w, { [SAT]: 'sick', [MON]: 'holiday' })).toBe(4)
  })
})
