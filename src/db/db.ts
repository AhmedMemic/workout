import Dexie, { type Table } from 'dexie'
import type { ChainId } from '../data/types'
import type { TemplateId } from '../data/templates'
import type { ChallengeTask } from '../data/challenges'
import type { ISODate } from '../logic/dates'
import type { L10n } from '../i18n/I18nProvider'

export interface LoggedSet {
  slotId?: string
  exerciseId: string
  setNo: number
  /** 1 = left, 2 = right, for exercises done one side at a time. */
  side?: 1 | 2
  reps?: number
  seconds?: number
  weightKg?: number
  feel?: 'easy' | 'ok' | 'hard'
}

export interface Session {
  id?: number
  date: ISODate
  templateId: TemplateId
  status: 'active' | 'done'
  startedAt: number
  endedAt?: number
  sets: LoggedSet[]
  /** Player position, so an unfinished session can resume. */
  cursor?: number
  /** How it felt, from 1 (very easy) to 5 (too hard). */
  rating?: SessionRating
  note?: string
  /** The busy-day version of a strength session. */
  short?: boolean
  /** Marked done by hand afterwards (e.g. a walk without the app running), so it has no sets. */
  manual?: boolean
  /** Walk minutes this session added to the day's `walkMin` (removing a manual one takes them back; history shows them). */
  walkMin?: number
}

export type SessionRating = 1 | 2 | 3 | 4 | 5

export interface Level {
  chain: ChainId
  step: number
}

export interface DailyLog {
  date: ISODate
  weightKg?: number
  steps?: number
  deskReset?: boolean
  walkMin?: number
  /** Minutes stood at the standing desk. */
  standMin?: number
  food?: Record<string, boolean>
}

export interface Challenge {
  /** 'YYYY-MM' — one challenge per month. */
  month: string
  ideaId: string
  /** Set when the user named or edited the challenge; otherwise the idea's name. */
  name?: L10n
  tasks: ChallengeTask[]
  /** Day of the month the challenge began (ramps and day counts start here). */
  startDay?: number
  /** Built from last month's challenge: `up` when it was stepped up, else repeated. */
  carried?: { from: string; done: number; days: number; up: boolean }
}

export interface ChallengeDay {
  month: string
  date: ISODate
  done: string[]
}

export interface TestResult {
  id?: number
  date: ISODate
  pushups?: number
  plankSec?: number
  squats60?: number
  toeTouch?: 'knee' | 'shin' | 'ankle' | 'toes' | 'floor'
  waistCm?: number
  hangSec?: number
  /** One-leg stand, eyes open, hands on hips; capped at 60 s. Added after v3, no index needed. */
  balanceLeftSec?: number
  balanceRightSec?: number
}

export type GoalMetric = 'weight' | 'waistCm' | 'pushups' | 'plankSec' | 'squats60' | 'hangSec' | 'balanceLeftSec' | 'balanceRightSec'

export interface Goal {
  id?: number
  metric: GoalMetric
  target: number
  /** Value when the goal was set, so progress can be shown as a bar. */
  start: number
  createdAt: ISODate
  deadline?: ISODate
  /** First day the target was reached; a goal stays reached after that. */
  reachedAt?: ISODate
}

/** A song the user added from their phone, played by the in-app music player. */
export interface Track {
  id?: number
  name: string
  size: number
  blob: Blob
  addedAt: number
}

export interface SettingRow {
  key: string
  value: unknown
}

export class CornerDB extends Dexie {
  settings!: Table<SettingRow, string>
  sessions!: Table<Session, number>
  levels!: Table<Level, ChainId>
  daily!: Table<DailyLog, ISODate>
  challenges!: Table<Challenge, string>
  challengeDays!: Table<ChallengeDay, [string, string]>
  tests!: Table<TestResult, number>
  goals!: Table<Goal, number>
  tracks!: Table<Track, number>

  constructor(name = 'corner') {
    super(name)
    this.version(1).stores({
      settings: 'key',
      sessions: '++id, date, templateId, status',
      levels: 'chain',
      daily: 'date',
      challenges: 'month',
      challengeDays: '[month+date], month',
      tests: '++id, date',
    })
    this.version(2).stores({
      goals: '++id, metric',
    })
    this.version(3).stores({
      tracks: '++id',
    })
  }
}

export const db = new CornerDB()

// `tracks` is left out on purpose: audio files would make the JSON backup huge, and
// importing a backup should not wipe the songs on this device.
export const tableNames = ['settings', 'sessions', 'levels', 'daily', 'challenges', 'challengeDays', 'tests', 'goals'] as const
