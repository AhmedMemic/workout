import { describe, expect, it } from 'vitest'
import { autoStopAt, deskNotice, deskOff, intervalStart, parseDesk, reminderDue, standingMinutes, switchMode } from './standing'
import { at, defaultWorkHours, workTimes } from './workday'

const t0 = 1_000_000_000
const min = 60_000

describe('standing desk', () => {
  it('logs standing minutes when you sit down or stop, not sitting time', () => {
    const standing = switchMode(deskOff, 'standing', t0)
    expect(standing.addMin).toBe(0)
    const sat = switchMode(standing.state, 'sitting', t0 + 31 * min)
    expect(sat.addMin).toBe(31)
    expect(sat.state).toEqual({ mode: 'sitting', since: t0 + 31 * min, remindedAt: 0, noticedAt: 0 })
    expect(switchMode(sat.state, 'off', t0 + 90 * min)).toEqual({ state: deskOff, addMin: 0 })
    expect(switchMode(standing.state, 'off', t0 + 20 * min).addMin).toBe(20)
  })

  it('switching to the same mode changes nothing', () => {
    const s = switchMode(deskOff, 'standing', t0).state
    expect(switchMode(s, 'standing', t0 + 10 * min)).toEqual({ state: s, addMin: 0 })
  })

  it('rounds to whole minutes', () => {
    const s = switchMode(deskOff, 'standing', t0).state
    expect(standingMinutes(s, t0 + 29_000)).toBe(0)
    expect(standingMinutes(s, t0 + 90_000)).toBe(2)
  })

  it('reminds once per mode after its interval', () => {
    const s = switchMode(deskOff, 'standing', t0).state
    expect(reminderDue(s, t0 + 29 * min, 30, 45)).toBe(false)
    expect(reminderDue(s, t0 + 30 * min, 30, 45)).toBe(true)
    expect(reminderDue({ ...s, remindedAt: t0 + 30 * min }, t0 + 60 * min, 30, 45)).toBe(false)
    const sit = switchMode(s, 'sitting', t0).state
    expect(reminderDue(sit, t0 + 44 * min, 30, 45)).toBe(false)
    expect(reminderDue(sit, t0 + 45 * min, 30, 45)).toBe(true)
    expect(reminderDue(deskOff, t0 + 999 * min, 30, 45)).toBe(false)
  })

  it('parses saved state defensively', () => {
    expect(parseDesk(null)).toEqual(deskOff)
    expect(parseDesk({ mode: 'standing' })).toEqual(deskOff)
    expect(parseDesk({ mode: 'sitting', since: t0 })).toEqual({ mode: 'sitting', since: t0, remindedAt: 0, noticedAt: 0 })
    // saves from before reminders were timestamps
    expect(parseDesk({ mode: 'sitting', since: t0, reminded: true }).remindedAt).toBe(t0)
  })
})

describe('standing desk and the work day', () => {
  const WED = '2026-12-02'
  const day = workTimes(WED, defaultWorkHours, false) // break 14:00–15:00, ends 17:00
  const h = (hh: number, mm = 0) => at(WED, hh * 60 + mm)

  it("doesn't count the lunch break as standing", () => {
    const s = switchMode(deskOff, 'standing', h(13, 30)).state
    expect(standingMinutes(s, h(15, 30), day)).toBe(60)
    expect(standingMinutes(s, h(14, 30), day)).toBe(30)
    expect(standingMinutes(s, h(15, 30))).toBe(120) // no work day: all of it
  })

  it('stays quiet in the break and starts the interval over after it', () => {
    const s = switchMode(deskOff, 'sitting', h(13, 30)).state
    expect(reminderDue(s, h(14, 20), 30, 45, day)).toBe(false)
    expect(intervalStart(s, h(15, 10), day)).toBe(h(15))
    expect(reminderDue(s, h(15, 44), 30, 45, day)).toBe(false)
    expect(reminderDue(s, h(15, 45), 30, 45, day)).toBe(true)
    // a reminder given before the break doesn't silence the next one
    const reminded = { ...s, remindedAt: h(13, 59) }
    expect(reminderDue(reminded, h(15, 45), 30, 45, day)).toBe(true)
  })

  it('gives a break notice and an end-of-day notice once each, soon after', () => {
    const s = switchMode(deskOff, 'standing', h(13)).state
    expect(deskNotice(s, h(13, 59), day)).toBeNull()
    expect(deskNotice(s, h(14, 1), day)).toBe('break')
    expect(deskNotice({ ...s, noticedAt: h(14, 1) }, h(14, 2), day)).toBeNull()
    expect(deskNotice(s, h(14, 30), day)).toBeNull() // too late to bother
    expect(deskNotice({ ...s, noticedAt: h(14, 1) }, h(17, 5), day)).toBe('end')
    expect(deskNotice(switchMode(deskOff, 'sitting', h(17, 30)).state, h(17, 31), day)).toBeNull()
    expect(deskNotice(s, h(14, 1))).toBeNull() // day off: no notices
  })

  it('stops a desk left on 2 h after work, counting only up to the end', () => {
    const s = switchMode(deskOff, 'standing', h(16)).state
    expect(autoStopAt(s, h(18, 59), day)).toBeNull()
    expect(autoStopAt(s, h(19), day)).toBe(h(17))
    expect(autoStopAt(s, h(23), day)).toBe(h(17))
    expect(standingMinutes(s, h(17), day)).toBe(60)
    expect(autoStopAt(s, h(23))).toBeNull()
  })
})
