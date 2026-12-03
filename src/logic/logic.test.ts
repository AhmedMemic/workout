import { describe, expect, it } from 'vitest'
import { addDays, daysInMonth, diffDays, startOfWeek, weekday } from './dates'
import { isRestDay, planFor, programPosition, resetWeekSwaps, sessionOptionsFor, setsFor, strengthLeft, swapDays, weekHasSwaps } from './schedule'
import { lastSetsByExercise, lastTimeFor, levelOf, nextLevel, resolveSlot, slotForBlock, targetFor } from './progression'
import { daysSinceWalk, topHabits, walkNudge, weighInDue } from './nudges'
import { bestStreak, currentStreak } from './streak'
import { challengeName, draftFrom, isDayComplete, monthCompletion, stepUpTasks, targetForDay, tasksFromDrafts } from './challenge'
import { templates, type StrengthTemplate } from '../data/templates'
import { starterChallenge } from '../data/challenges'
import { currentValue, goalProgress, isReached } from './goals'
import { testComparison, testStatus } from './retest'
import { sessionSeconds } from './sessionTime'
import { badges, isEarned } from './badges'
import { weekReview } from './weekReview'
import { defaultWorkHours, setDaysOff } from './workday'
import { bestPerSession, exerciseHistory, firstDone, recordFor, sessionRecords, stallOf } from './records'
import { balanceStatus } from './balance'
import { monthReview, shiftMonthKey } from './monthReview'
import { standHistory } from './standing'
import { weekProgress } from './weekProgress'
import { playOrder, trackName } from './music'
import type { DailyLog, LoggedSet, Session } from '../db/db'

// 2026-10-26 is a Monday
const MON = '2026-10-26'

describe('dates', () => {
  it('handles weekdays, weeks and months', () => {
    expect(weekday(MON)).toBe(0)
    expect(weekday('2026-11-01')).toBe(6)
    expect(startOfWeek('2026-10-29')).toBe(MON)
    expect(addDays('2026-10-31', 1)).toBe('2026-11-01')
    expect(diffDays('2026-10-01', '2026-11-01')).toBe(31)
    expect(daysInMonth('2026-02')).toBe(28)
  })
})

describe('schedule', () => {
  it('follows the weekly plan', () => {
    expect(planFor(MON).options[0]).toBe('strengthA')
    expect(planFor(addDays(MON, 2)).options[0]).toBe('strengthB')
    expect(planFor(addDays(MON, 4)).options[0]).toBe('strengthC')
    expect(planFor(addDays(MON, 6)).kind).toBe('rest')
  })

  it('counts blocks, weeks and deloads', () => {
    expect(programPosition(MON, MON)).toEqual({ block: 1, week: 1, deload: false })
    expect(programPosition(MON, addDays(MON, 21))).toEqual({ block: 1, week: 4, deload: true })
    expect(programPosition(MON, addDays(MON, 28))).toEqual({ block: 2, week: 1, deload: false })
  })

  it('sets: block 1 = 2, later 3, deload one less', () => {
    expect(setsFor({ block: 1, week: 1, deload: false })).toBe(2)
    expect(setsFor({ block: 1, week: 4, deload: true })).toBe(1)
    expect(setsFor({ block: 2, week: 2, deload: false })).toBe(3)
    expect(setsFor({ block: 2, week: 4, deload: true })).toBe(2)
  })

  it('offers a missed strength session the next day', () => {
    const tue = addDays(MON, 1)
    expect(sessionOptionsFor(tue, new Map()).makeUps).toEqual(['strengthA'])
    expect(sessionOptionsFor(tue, new Map([[MON, ['strengthA']]])).makeUps).toEqual([])
  })

  it('keeps missed strength on offer until the end of the week', () => {
    const thu = addDays(MON, 3)
    const none = new Map()
    // Mon A and Wed B missed: both offered on Thursday, oldest first, before the cardio
    expect(sessionOptionsFor(thu, none).options).toEqual(['strengthA', 'strengthB', 'boxingRounds', 'walk'])
    // on Friday (strength C) they come after today's own session
    expect(sessionOptionsFor(addDays(MON, 4), none).options).toEqual(['strengthC', 'strengthA', 'strengthB'])
    // A done on Tuesday counts for Monday
    expect(sessionOptionsFor(thu, new Map([[addDays(MON, 1), ['strengthA']]])).makeUps).toEqual(['strengthB'])
    // strength already done today stays in front, the rest follow the day's plan
    expect(sessionOptionsFor(thu, new Map([[thu, ['strengthA']]])).options).toEqual(['strengthA', 'boxingRounds', 'walk', 'strengthB'])
    // Sunday is the last chance; next Monday starts clean
    expect(sessionOptionsFor(addDays(MON, 6), none).options).toEqual(['strengthA', 'strengthB', 'strengthC'])
    expect(sessionOptionsFor(addDays(MON, 7), none).makeUps).toEqual([])
    expect(strengthLeft(thu, new Map([[addDays(MON, 1), ['strengthA']]]))).toEqual({ left: 2, planned: 3 })
  })

  it('swaps two days and undoes cleanly', () => {
    const tue = addDays(MON, 1)
    const sun = addDays(MON, 6)
    const swaps = swapDays({}, MON, tue)
    expect(planFor(MON, swaps).kind).toBe('cardio')
    expect(planFor(tue, swaps).options[0]).toBe('strengthA')
    // Mon is cardio now, so Tue's strength is not a make-up
    expect(sessionOptionsFor(tue, new Map(), swaps).makeUps).toEqual([])
    expect(swapDays(swaps, MON, tue)).toEqual({})
    // a chain of swaps: Mon's strength ends up on Sunday, Sunday's rest on Tuesday
    const chained = swapDays(swaps, tue, sun)
    expect(planFor(sun, chained).options[0]).toBe('strengthA')
    expect(isRestDay(tue, chained)).toBe(true)
    expect(weekHasSwaps(chained, MON)).toBe(true)
    expect(weekHasSwaps(chained, addDays(MON, 7))).toBe(false)
    expect(resetWeekSwaps({ ...chained, [addDays(MON, 7)]: 2 }, MON)).toEqual({ [addDays(MON, 7)]: 2 })
  })
})

describe('progression', () => {
  const a = templates.strengthA as StrengthTemplate
  const pushSlot = a.pairs[1][0] // A2a, push chain, 6–15 reps

  it('resolves chain slots from levels', () => {
    expect(resolveSlot(pushSlot, {})).toBe('pushup') // default level 1
    expect(resolveSlot(pushSlot, { push: 0 })).toBe('incline-pushup')
    expect(levelOf('push', { push: 99 })).toBe(4)
  })

  it('picks reps or time from the exercise', () => {
    const coreSlot = (templates.strengthC as StrengthTemplate).pairs[2][1]
    expect(targetFor(coreSlot, 'plank').measure).toBe('time')
    expect(targetFor(coreSlot, 'ball-rollout')).toMatchObject({ measure: 'reps', min: 6, max: 10 })
  })

  it('moves up only when every planned set hits the top', () => {
    expect(nextLevel(pushSlot, {}, [15, 15], 2)).toBe(2)
    expect(nextLevel(pushSlot, {}, [15, 12], 2)).toBeUndefined()
    expect(nextLevel(pushSlot, {}, [15], 2)).toBeUndefined()
    expect(nextLevel(pushSlot, { push: 4 }, [15, 15], 2)).toBeUndefined() // top of ladder
  })
})

describe('streak', () => {
  it('counts back from today, or from yesterday if today is empty', () => {
    const days = new Set([addDays(MON, -2), addDays(MON, -1), MON])
    expect(currentStreak(days, MON)).toBe(3)
    expect(currentStreak(days, addDays(MON, 1))).toBe(3)
    expect(currentStreak(days, addDays(MON, 2))).toBe(0)
  })

  it('finds the best run', () => {
    expect(bestStreak(new Set([MON, addDays(MON, 1), addDays(MON, 5)]))).toBe(2)
  })

  it('steps over an empty rest day without counting it', () => {
    const SAT = addDays(MON, -2)
    const days = new Set([addDays(MON, -3), SAT, MON]) // Fri, Sat, (Sun rest), Mon
    expect(currentStreak(days, MON, isRestDay)).toBe(3)
    expect(currentStreak(days, MON)).toBe(1)
    expect(currentStreak(new Set([SAT]), MON, isRestDay)).toBe(1) // Monday not over yet
    expect(currentStreak(new Set([SAT]), addDays(MON, 1), isRestDay)).toBe(0)
    expect(bestStreak(days, isRestDay)).toBe(3)
    // An active rest day still counts.
    expect(bestStreak(new Set([SAT, addDays(MON, -1), MON]), isRestDay)).toBe(3)
    // Only planned rest days bridge: Tuesday is not one.
    expect(bestStreak(new Set([MON, addDays(MON, 2)]), isRestDay)).toBe(1)
  })

  it('sick days bridge the streak too, several in a row', () => {
    const sick = setDaysOff({}, addDays(MON, 1), addDays(MON, 3), 'sick') // Tue–Thu
    const rest = (d: string) => isRestDay(d, {}, sick)
    const days = new Set([MON, addDays(MON, 4)]) // Mon, (sick Tue–Thu), Fri
    expect(currentStreak(days, addDays(MON, 4), rest)).toBe(2)
    expect(currentStreak(days, addDays(MON, 4), isRestDay)).toBe(1)
    // vacation doesn't
    const away = setDaysOff({}, addDays(MON, 1), addDays(MON, 3), 'vacation')
    expect(currentStreak(days, addDays(MON, 4), (d) => isRestDay(d, {}, away))).toBe(1)
  })
})

describe('challenge', () => {
  const [pushups, plank] = starterChallenge.tasks

  it('ramps targets over the month', () => {
    expect(targetForDay(pushups, 15, 30)).toBe(10)
    expect(targetForDay(plank, 1, 30)).toBe(30)
    expect(targetForDay(plank, 30, 30)).toBe(60)
    expect(targetForDay(plank, 15, 30) % 5).toBe(0)
  })

  it('ramps from the start day when the challenge begins mid-month', () => {
    expect(targetForDay(plank, 21, 31, 21)).toBe(30)
    expect(targetForDay(plank, 31, 31, 21)).toBe(60)
  })

  it('a day is complete when every task is done', () => {
    expect(isDayComplete(starterChallenge.tasks, ['pushups', 'plank'])).toBe(false)
    expect(isDayComplete(starterChallenge.tasks, ['pushups', 'plank', 'situps'])).toBe(true)
  })

  it('a task added mid-month only counts from its start', () => {
    const tasks = [...starterChallenge.tasks, { id: 'walk', name: { en: 'Walk', bs: 'Šetnja' }, unit: 'minutes' as const, target: 20, since: '2026-11-12' }]
    const all = ['pushups', 'plank', 'situps']
    expect(isDayComplete(tasks, all, '2026-11-11')).toBe(true)
    expect(isDayComplete(tasks, all, '2026-11-12')).toBe(false)
    expect(isDayComplete(tasks, [...all, 'walk'], '2026-11-12')).toBe(true)
  })

  it('edits tasks: kept tasks keep id, names and exercise; new ones get since', () => {
    const drafts = starterChallenge.tasks.map((t) => draftFrom(t, 'bs'))
    drafts[0].target = '15'
    drafts[1].name = 'Bočni plank'
    drafts.splice(2, 1)
    drafts.push({ name: 'Bez sokova', unit: 'check', target: '', rampTo: '' })
    const r = tasksFromDrafts(drafts, starterChallenge.tasks, 'bs', '2026-11-12')
    if ('error' in r) throw new Error(r.error)
    expect(r.tasks[0]).toEqual({ ...starterChallenge.tasks[0], target: 15 })
    expect(r.tasks[1]).toMatchObject({ id: 'plank', name: { en: 'Bočni plank', bs: 'Bočni plank' }, target: 30, rampTo: 60 })
    expect(r.tasks[1].exerciseId).toBeUndefined()
    expect(r.tasks[2]).toMatchObject({ unit: 'check', target: 1, since: '2026-11-12' })
    expect(r.tasks).toHaveLength(3)
  })

  it('rejects empty or broken drafts', () => {
    expect(tasksFromDrafts([], [], 'en')).toEqual({ error: 'noTasks' })
    expect(tasksFromDrafts([{ name: ' ', unit: 'reps', target: '5', rampTo: '' }], [], 'en')).toEqual({ error: 'noName' })
    expect(tasksFromDrafts([{ name: 'Squats', unit: 'reps', target: '2.5', rampTo: '' }], [], 'en')).toEqual({ error: 'badNumber' })
    expect(tasksFromDrafts([{ name: 'Squats', unit: 'reps', target: '20', rampTo: 'x' }], [], 'en')).toEqual({ error: 'badNumber' })
  })

  it('names a challenge from its row, its idea, or a fallback', () => {
    expect(challengeName({ ideaId: 'starter' }).en).toBe('Starter challenge')
    expect(challengeName({ ideaId: 'custom', name: { en: 'Mine', bs: 'Moj' } }).bs).toBe('Moj')
    expect(challengeName({ ideaId: 'custom' }).en).toBe('My challenge')
  })
})

describe('goals', () => {
  const daily = [
    { date: '2026-10-01', weightKg: 86 },
    { date: '2026-10-20', weightKg: 84.4 },
    { date: '2026-10-22', weightKg: 84 },
  ]
  it('uses the 7-day weight average and the latest test', () => {
    expect(currentValue('weight', daily, [])).toBe(84.2)
    expect(currentValue('pushups', [], [{ date: '2026-10-01', pushups: 8 }, { date: '2026-10-29', pushups: 12 }, { date: '2026-11-01', waistCm: 90 }])).toBe(12)
    expect(currentValue('plankSec', [], [])).toBeUndefined()
  })
  it('measures progress in the right direction', () => {
    const lose = { metric: 'weight' as const, start: 86, target: 80, createdAt: '2026-10-01' }
    expect(goalProgress(lose, 83)).toBeCloseTo(0.5)
    expect(goalProgress(lose, 87)).toBe(0)
    expect(isReached(lose, 79.9)).toBe(true)
    const gain = { metric: 'pushups' as const, start: 8, target: 20, createdAt: '2026-10-01' }
    expect(goalProgress(gain, 14)).toBeCloseTo(0.5)
    expect(isReached(gain, 19)).toBe(false)
  })
})

describe('re-tests', () => {
  it('asks for a baseline, then every 4 weeks', () => {
    expect(testStatus('2026-10-19', [], '2026-10-22')).toMatchObject({ due: true, number: 1 })
    expect(testStatus('2026-10-19', ['2026-10-20'], '2026-10-30')).toMatchObject({ due: false, next: '2026-11-16' })
    expect(testStatus('2026-10-19', ['2026-10-20'], '2026-11-16')).toMatchObject({ due: true, number: 2, since: '2026-11-16' })
  })

  it('compares the baseline with the latest test', () => {
    expect(testComparison([{ date: '2026-10-20', pushups: 20 }])).toBeUndefined()
    const c = testComparison([
      { date: '2026-11-30', pushups: 24, waistCm: 98, plankSec: 80, toeTouch: 'ankle', hangSec: 30 },
      { date: '2026-10-20', pushups: 20, waistCm: 99, plankSec: 80, toeTouch: 'shin' },
      { date: '2026-11-01', hangSec: 25 },
    ])!
    expect(c).toMatchObject({ baseline: '2026-10-20', latest: '2026-11-30' })
    const by = Object.fromEntries(c.changes.map((x) => [x.key, x]))
    expect(by.pushups).toMatchObject({ from: 20, to: 24, delta: 4, better: true })
    expect(by.waistCm).toMatchObject({ delta: -1, better: true })
    expect(by.plankSec).toMatchObject({ delta: 0, better: false })
    expect(by.toeTouch).toMatchObject({ delta: 1, better: true })
    // first measured in a later test
    expect(by.hangSec).toMatchObject({ from: 25, to: 30 })
    expect(by.squats60).toBeUndefined()
  })
})

describe('session time', () => {
  const at = (min: number) => min * 60_000
  it('shows a walk by its minutes, not a timer left running', () => {
    expect(sessionSeconds({ date: '2026-11-07', templateId: 'longWalk', status: 'done', startedAt: 0, endedAt: at(325), sets: [], walkMin: 60 })).toBe(3600)
    // older walk without minutes on it: the day's total caps it
    expect(sessionSeconds({ date: '2026-11-07', templateId: 'longWalk', status: 'done', startedAt: 0, endedAt: at(325), sets: [] }, 50)).toBe(3000)
    expect(sessionSeconds({ date: '2026-11-07', templateId: 'strengthA', status: 'done', startedAt: 0, endedAt: at(40), sets: [] }, 50)).toBe(2400)
    expect(sessionSeconds({ date: '2026-11-07', templateId: 'boxingRounds', status: 'done', startedAt: 5, endedAt: 5, sets: [], manual: true })).toBeUndefined()
  })
})

describe('badges', () => {
  it('earns a badge when its stat reaches the need', () => {
    const stats = { workouts: 10, deskResets: 0, bestStreak: 2, levelUps: 0, fullChallengeMonths: 0, weightLost: 2.1, tests: 1, goalsReached: 0 }
    const earned = badges.filter((b) => isEarned(b, stats)).map((b) => b.id)
    expect(earned).toEqual(['first-bell', 'workouts-10', 'weight-2', 'baseline'])
  })
})

describe('week review', () => {
  const empty = { sessions: [], daily: [], tests: [], goals: [], levels: {}, challenges: [], challengeDays: [] }
  const session = (date: string, templateId: Session['templateId']) =>
    ({ date, templateId, status: 'done' as const, startedAt: 0, sets: [] })

  it('counts the week and flags a strength day missed two weeks running', () => {
    const data = {
      ...empty,
      sessions: [
        session('2026-10-19', 'strengthA'), session('2026-10-21', 'strengthB'), // last week: Friday missed
        session('2026-10-26', 'strengthA'), session('2026-10-28', 'strengthB'), session('2026-10-29', 'walk'),
      ],
      daily: [
        { date: '2026-10-25', weightKg: 85 },
        { date: '2026-10-26', deskReset: true, food: { water: true, proteinVeg: true } },
        { date: '2026-11-01', weightKg: 84.4 },
      ],
    }
    const r = weekReview(data, '2026-10-26', 7000)
    expect(r).toMatchObject({ strength: 2, otherWorkouts: 1, lastWeekWorkouts: 2, deskResets: 1, weightChange: -0.6 })
    expect(r.focus).toEqual({ key: 'missedDay', day: 4 })
  })

  it('a make-up later in the week counts, and a full week says keep going', () => {
    const daily = Array.from({ length: 7 }, (_, i) => ({
      date: addDays('2026-10-26', i),
      deskReset: true,
      food: { noSugaryDrinks: true, water: true, noSnacks: true, proteinVeg: true },
    }))
    const data = {
      ...empty,
      sessions: [
        session('2026-10-26', 'strengthA'), session('2026-10-30', 'strengthC'),
        session('2026-11-01', 'strengthB'), session('2026-10-31', 'longWalk'), // Wed's B made up on Sunday
      ],
      daily,
    }
    expect(weekReview(data, '2026-10-26', 7000).focus).toEqual({ key: 'keepGoing' })
    expect(weekReview(data, '2026-10-26', 7000)).toMatchObject({ walks: 1 })
    // without the walk, walking is next week's focus
    const noWalk = { ...data, sessions: data.sessions.filter((x) => x.templateId !== 'longWalk') }
    expect(weekReview(noWalk, '2026-10-26', 7000).focus).toEqual({ key: 'walk' })
  })

  it('asks for desk resets only on work days', () => {
    const daily = Array.from({ length: 7 }, (_, i) => ({
      date: addDays('2026-10-26', i),
      food: { noSugaryDrinks: true, water: true, noSnacks: true, proteinVeg: true },
    }))
    const data = {
      ...empty,
      sessions: [
        session('2026-10-26', 'strengthA'), session('2026-10-28', 'strengthB'),
        session('2026-10-30', 'strengthC'), session('2026-10-31', 'longWalk'),
      ],
      daily,
    }
    expect(weekReview(data, '2026-10-26', 7000).focus).toEqual({ key: 'deskReset', n: 3 })
    const vacation = setDaysOff({}, '2026-10-26', '2026-10-29', 'vacation') // only Friday at work
    const r = weekReview(data, '2026-10-26', 7000, {}, defaultWorkHours, vacation)
    expect(r.workDays).toBe(1)
    expect(r.focus).toEqual({ key: 'deskReset', n: 1 })
    const allOff = setDaysOff({}, '2026-10-26', '2026-10-30', 'vacation')
    expect(weekReview(data, '2026-10-26', 7000, {}, defaultWorkHours, allOff).focus).toEqual({ key: 'keepGoing' })
  })
})

describe('personal records', () => {
  const set = (exerciseId: string, reps: number): LoggedSet => ({ exerciseId, setNo: 1, reps })
  const history = [set('pushup', 10), set('pushup', 12), set('squat', 15)]

  it('needs an earlier set to beat', () => {
    expect(recordFor(set('pushup', 13), history)).toEqual({ exerciseId: 'pushup', value: 13, unit: 'reps', previous: 12 })
    expect(recordFor(set('pushup', 12), history)).toBeUndefined()
    expect(recordFor(set('lunge', 20), history)).toBeUndefined() // first try
  })

  it('counts a record once per session unless it goes higher', () => {
    const today = [set('pushup', 13)]
    expect(recordFor(set('pushup', 13), history, today)).toBeUndefined()
    expect(recordFor(set('pushup', 14), history, today)?.previous).toBe(12)
    expect(sessionRecords([set('pushup', 13), set('pushup', 14), set('squat', 10)], history)).toEqual([
      { exerciseId: 'pushup', value: 14, unit: 'reps', previous: 12 },
    ])
  })

  it('reads seconds for timed sets', () => {
    const hold = (seconds: number): LoggedSet => ({ exerciseId: 'plank', setNo: 1, seconds })
    expect(recordFor(hold(45), [hold(40)])?.unit).toBe('seconds')
  })
})

describe('week review feel', () => {
  it('puts two too-hard workouts first', () => {
    const s = (date: string, rating?: 5): Session => ({ date, templateId: 'strengthA', status: 'done', startedAt: 0, sets: [], rating })
    const data = { sessions: [s('2026-10-26', 5), s('2026-10-28', 5), s('2026-10-30')], daily: [], tests: [], goals: [], levels: {}, challenges: [], challengeDays: [] }
    expect(weekReview(data, '2026-10-26', 7000).focus).toEqual({ key: 'tooHard', n: 2 })
    data.sessions[1].rating = undefined
    expect(weekReview(data, '2026-10-26', 7000).focus.key).not.toBe('tooHard')
  })
})

describe('exercise history', () => {
  const session = (date: string, startedAt: number, sets: LoggedSet[], status: Session['status'] = 'done'): Session => ({
    date, templateId: 'strengthA', status, startedAt, sets,
  })
  it('lists sessions newest first with the best set', () => {
    const sessions = [
      session('2026-10-28', 2, [{ exerciseId: 'pushup', setNo: 2, reps: 9 }, { exerciseId: 'pushup', setNo: 1, reps: 11 }]),
      session('2026-10-26', 1, [{ exerciseId: 'pushup', setNo: 1, reps: 10 }, { exerciseId: 'squat', setNo: 1, reps: 20 }]),
      session('2026-10-30', 3, [{ exerciseId: 'pushup', setNo: 1, reps: 30 }], 'active'),
    ]
    expect(exerciseHistory(sessions, 'pushup')).toEqual({
      unit: 'reps',
      best: { value: 11, date: '2026-10-28' },
      days: [
        { date: '2026-10-28', values: [11, 9] },
        { date: '2026-10-26', values: [10] },
      ],
    })
    expect(exerciseHistory(sessions, 'lunge')).toBeUndefined()
  })
})

describe('progress views', () => {
  const s = (date: string, sets: Session['sets'], note?: string): Session => ({ date, templateId: 'strengthA', status: 'done', startedAt: Date.parse(date), sets, note })
  const set = (exerciseId: string, reps: number, setNo = 1) => ({ exerciseId, reps, setNo })

  it('charts the best set per session, oldest first, with notes in the history', () => {
    const sessions = [s('2026-10-26', [set('pushup', 8), set('pushup', 9, 2)]), s('2026-10-28', [set('pushup', 10)], 'Left wrist sore')]
    const h = exerciseHistory(sessions, 'pushup')!
    expect(bestPerSession(h)).toEqual([{ date: '2026-10-26', value: 9 }, { date: '2026-10-28', value: 10 }])
    expect(h.days[0].note).toBe('Left wrist sore')
    expect(h.days[1].note).toBeUndefined()
  })

  it('finds when each exercise was first done', () => {
    const first = firstDone([s('2026-10-28', [set('pushup', 10)]), s('2026-10-26', [set('pushup', 8), set('incline-pushup', 12)])])
    expect(first.get('pushup')).toBe('2026-10-26')
    expect(first.get('incline-pushup')).toBe('2026-10-26')
  })

  it('compares left and right balance and says when to leave the wall', () => {
    const t = (date: string, l?: number, r?: number) => ({ date, balanceLeftSec: l, balanceRightSec: r })
    expect(balanceStatus([t('2026-10-01', 12, 25)])).toMatchObject({ weaker: 'left', gap: 13, readyOffWall: false })
    expect(balanceStatus([t('2026-10-01', 28, 31)]).weaker).toBeUndefined()
    expect(balanceStatus([t('2026-11-01', 35, 40), t('2026-10-01', 10, 12)])).toMatchObject({ readyOffWall: true, latest: { date: '2026-11-01' } })
    expect(balanceStatus([{ date: '2026-10-01', pushups: 10 }]).latest).toBeUndefined()
  })

  it('lists standing minutes per day, zero for days without a log', () => {
    const h = standHistory([{ date: MON, standMin: 40 }], addDays(MON, 1), 3)
    expect(h).toEqual([{ date: addDays(MON, -1), min: 0 }, { date: MON, min: 40 }, { date: addDays(MON, 1), min: 0 }])
  })
})

describe('month review', () => {
  it('sums up a month: workouts, plan, level-ups, records, challenge, weight, standing', () => {
    const sess = (date: string, templateId: Session['templateId'], sets: Session['sets'] = []): Session => ({ date, templateId, status: 'done', startedAt: Date.parse(date), sets })
    const data = {
      sessions: [
        sess('2026-09-28', 'strengthA', [{ exerciseId: 'goblet-squat', setNo: 1, reps: 12 }]),
        sess('2026-10-05', 'strengthA', [{ exerciseId: 'goblet-squat', setNo: 1, reps: 14 }]),
        sess('2026-10-07', 'strengthB', [{ exerciseId: 'goblet-squat-pause', setNo: 1, reps: 10 }]),
        sess('2026-10-08', 'walk'),
        sess('2026-10-09', 'deskReset'),
      ],
      daily: [
        { date: '2026-09-30', weightKg: 90 },
        { date: '2026-10-31', weightKg: 89, standMin: 90 },
        { date: '2026-10-12', standMin: 30, deskReset: true },
      ],
      tests: [{ date: '2026-09-01', waistCm: 100 }, { date: '2026-10-20', waistCm: 98 }],
      goals: [],
      levels: {},
      challenges: [{ month: '2026-10', ideaId: 'starter', tasks: starterChallenge.tasks, startDay: 21 }],
      challengeDays: [{ month: '2026-10', date: '2026-10-21', done: ['pushups', 'plank', 'situps'] }],
    }
    const r = monthReview(data, '2026-10', '2026-09-01')
    expect(r).toMatchObject({
      workouts: 3,
      lastMonthWorkouts: 1,
      strength: 2,
      strengthPlanned: 13, // Mon/Wed/Fri in October 2026
      levelUps: ['goblet-squat-pause'],
      records: 1,
      challenge: { done: 1, of: 11 },
      weightChange: -1,
      waistChange: -2,
      standMin: 120,
      deskResets: 1,
    })
    expect(shiftMonthKey('2026-01', -1)).toBe('2025-12')
  })
})

describe('stalls', () => {
  const day = (date: string, ...values: number[]) => ({ date, values })
  it('flags three sessions without beating the first of them', () => {
    const h = (...days: ReturnType<typeof day>[]) => ({ unit: 'reps' as const, best: { value: 0, date: MON }, days })
    // newest first
    expect(stallOf(h(day('d3', 10, 9), day('d2', 10), day('d1', 10, 8)))).toEqual({ sessions: 3, best: 10, unit: 'reps' })
    expect(stallOf(h(day('d3', 11), day('d2', 10), day('d1', 10)))).toBeUndefined()
    expect(stallOf(h(day('d2', 10), day('d1', 10)))).toBeUndefined()
    expect(stallOf(undefined)).toBeUndefined()
  })
})

describe('accessory rotation', () => {
  it('keeps the main lifts and rotates accessories per block', () => {
    const a1b = (templates.strengthA as StrengthTemplate).pairs[0][1]
    const a1a = (templates.strengthA as StrengthTemplate).pairs[0][0]
    expect(slotForBlock(a1b, 1).exerciseId).toBe('one-arm-db-row')
    expect(slotForBlock(a1b, 2).exerciseId).toBe('tempo-one-arm-row')
    expect(slotForBlock(a1b, 4).exerciseId).toBe('one-arm-db-row')
    expect(slotForBlock(a1a, 3)).toBe(a1a)
  })
})

describe('week progress', () => {
  const s = (date: string, templateId: Session['templateId']): Session => ({ date, templateId, status: 'done', startedAt: 0, sets: [] })
  it('marks each planned day, with make-ups and without desk resets', () => {
    // Mon strength made up on Tue, Tue's own slot counts too; Wed only a desk reset
    const sessions = [s(addDays(MON, 1), 'strengthA'), s(addDays(MON, 2), 'deskReset')]
    const w = weekProgress(sessions, addDays(MON, 3))
    expect(w.days.map((d) => d.state)).toEqual(['done', 'done', 'missed', 'today', 'upcoming', 'upcoming', 'rest'])
    expect(w).toMatchObject({ done: 2, planned: 6 })
  })
})

describe('last time', () => {
  const s = (id: number, date: string, sets: LoggedSet[]): Session => ({ id, date, templateId: 'strengthA', status: 'done', startedAt: 0, endedAt: id, sets })
  const set = (exerciseId: string, setNo: number, reps: number, side?: 1 | 2): LoggedSet => ({ exerciseId, setNo, reps, ...(side && { side }) })

  it('takes each exercise from the latest session that had it', () => {
    const sessions = [
      s(2, '2026-11-09', [set('goblet-squat', 1, 14), set('goblet-squat', 2, 13)]),
      s(1, '2026-11-02', [set('goblet-squat', 1, 12), set('db-rdl', 1, 12)]),
      s(3, '2026-11-16', [set('goblet-squat', 1, 15)]), // the session in progress
    ]
    const last = lastSetsByExercise(sessions, 3)
    expect(last.get('goblet-squat')!.map((x) => x.reps)).toEqual([14, 13])
    expect(last.get('db-rdl')!.map((x) => x.reps)).toEqual([12])
  })

  it('matches set number and side, falling back to the last earlier set', () => {
    const last = [set('split-squat', 1, 10, 1), set('split-squat', 1, 9, 2), set('split-squat', 2, 9, 1), set('split-squat', 2, 8, 2)]
    expect(lastTimeFor(last, 2, 2)).toBe(8)
    expect(lastTimeFor(last, 1, 1)).toBe(10)
    expect(lastTimeFor(last, 3, 1)).toBe(9) // block 2 adds a third set
    expect(lastTimeFor(undefined, 1)).toBeUndefined()
  })
})

describe('next month challenge', () => {
  const tasks = [
    { id: 'pushups', name: { en: 'Push-ups', bs: 'Sklekovi' }, unit: 'reps' as const, target: 15 },
    { id: 'plank', name: { en: 'Plank', bs: 'Plank' }, unit: 'seconds' as const, target: 30, rampTo: 60 },
    { id: 'situps', name: { en: 'Sit-ups', bs: 'Trbušnjaci' }, unit: 'reps' as const, target: 20, since: '2026-11-05' },
  ]

  it('steps up from where the month ended', () => {
    expect(stepUpTasks(tasks, true).map((t) => [t.target, t.rampTo])).toEqual([[20, undefined], [60, 75], [25, undefined]])
    expect(stepUpTasks(tasks, false).map((t) => [t.target, t.rampTo])).toEqual([[15, undefined], [60, undefined], [20, undefined]])
    expect(stepUpTasks(tasks, true)[2].since).toBeUndefined()
  })

  it('counts days from the start, up to a date', () => {
    const done = new Map([['2026-11-11', ['pushups', 'plank', 'situps']], ['2026-11-12', ['pushups']]])
    const c = { month: '2026-11', tasks, startDay: 11 }
    expect(monthCompletion(c, done)).toEqual({ done: 1, days: 20 })
    expect(monthCompletion(c, done, '2026-11-12')).toEqual({ done: 1, days: 2 })
  })
})

describe('nudges', () => {
  const walk = (date: string): Session => ({ date, templateId: 'walk', status: 'done', startedAt: 0, sets: [] })

  it('asks for a weigh-in on Monday or after a week', () => {
    const daily = [{ date: '2026-11-11', weightKg: 85 }]
    expect(weighInDue(daily, '2026-11-16')).toBe(true) // Monday
    expect(weighInDue(daily, '2026-11-13')).toBe(false) // 2 days after
    expect(weighInDue(daily, '2026-11-18')).toBe(true) // a week after
    expect(weighInDue([{ date: '2026-11-16', weightKg: 85 }], '2026-11-16')).toBe(false)
  })

  it('reminds about walks after 4 quiet days, and on Saturday until the long walk', () => {
    expect(daysSinceWalk([walk('2026-11-17')], [{ date: '2026-11-19', walkMin: 20 }], '2026-11-20')).toBe(1)
    expect(walkNudge([walk('2026-11-17')], [], '2026-11-20')).toBeNull()
    expect(walkNudge([walk('2026-11-17')], [], '2026-11-26')).toEqual({ kind: 'quiet', days: 9 })
    expect(walkNudge([walk('2026-11-20')], [], '2026-11-21')).toEqual({ kind: 'longWalk', days: undefined })
    const long: Session = { ...walk('2026-11-21'), templateId: 'longWalk' }
    expect(walkNudge([long], [], '2026-11-21')).toBeNull()
  })

  it('picks the most-ticked habits for the evening check-in', () => {
    const daily: DailyLog[] = [
      { date: '2026-11-20', food: { water: true, kitchenClosed: true } },
      { date: '2026-11-21', food: { water: true, onePlate: true, kitchenClosed: true } },
    ]
    expect(topHabits(daily, '2026-11-26')).toEqual(['water', 'kitchenClosed', 'onePlate'])
    expect(topHabits([], '2026-11-26')).toEqual(['noSugaryDrinks', 'water', 'noSnacks'])
  })
})

describe('music', () => {
  it('names songs from their file names', () => {
    expect(trackName('03 - Eye of the Tiger.mp3')).toBe('Eye of the Tiger')
    expect(trackName('Dino_Merlin_Burek.m4a')).toBe('Dino Merlin Burek')
    expect(trackName('2pac.mp3')).toBe('2pac')
  })

  it('plays in order from the tapped song, wrapping around', () => {
    expect(playOrder(4, 2)).toEqual([2, 3, 0, 1])
    expect(playOrder(0)).toEqual([])
  })

  it('shuffles every song once, starting with the tapped one', () => {
    const order = playOrder(5, 3, true, () => 0.5)
    expect(order[0]).toBe(3)
    expect([...order].sort()).toEqual([0, 1, 2, 3, 4])
  })
})
