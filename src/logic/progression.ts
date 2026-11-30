import type { LoggedSet, Session } from '../db/db'
import { chains, defaultLevels } from '../data/chains'
import { exerciseById } from '../data/exercises'
import type { Range, Slot } from '../data/templates'
import type { ChainId } from '../data/types'

export type Levels = Partial<Record<ChainId, number>>

export function levelOf(chain: ChainId, levels: Levels): number {
  return clampLevel(chain, levels[chain] ?? defaultLevels[chain])
}

export function clampLevel(chain: ChainId, step: number): number {
  return Math.min(Math.max(step, 0), chains[chain].steps.length - 1)
}

/** The slot as it is in a given 4-week block: a rotating accessory gets that block's exercise. */
export function slotForBlock(slot: Slot, block: number): Slot {
  if (!slot.rotate?.length || !slot.exerciseId) return slot
  const options = [slot.exerciseId, ...slot.rotate]
  return { ...slot, exerciseId: options[(Math.max(1, block) - 1) % options.length] }
}

/** The exercise a slot uses right now. */
export function resolveSlot(slot: Slot, levels: Levels): string {
  if (slot.chain) return chains[slot.chain].steps[levelOf(slot.chain, levels)]
  return slot.exerciseId!
}

export interface Target {
  measure: 'reps' | 'time'
  min: number
  max: number
  perSide: boolean
}

export function targetFor(slot: Slot, exerciseId: string): Target {
  const ex = exerciseById[exerciseId]
  const range: Range | undefined = ex.measure === 'time' ? slot.time : slot.reps
  const fallback = ex.measure === 'time' ? { min: 20, max: 40 } : { min: 8, max: 15 }
  return { measure: ex.measure, ...(range ?? fallback), perSide: !!ex.perSide }
}

/**
 * Double progression: every planned set reached the top of the range → move up a step.
 * Returns the chain's new level, or undefined when nothing changes.
 */
export function nextLevel(
  slot: Slot,
  levels: Levels,
  results: number[],
  plannedSets: number,
): number | undefined {
  if (!slot.chain) return undefined
  const current = levelOf(slot.chain, levels)
  const target = targetFor(slot, chains[slot.chain].steps[current])
  const hitTop = results.length >= plannedSets && results.every((r) => r >= target.max)
  if (!hitTop) return undefined
  const next = clampLevel(slot.chain, current + 1)
  return next === current ? undefined : next
}

/**
 * The sets logged for each exercise in the most recent finished session that had it.
 * The next session starts from these numbers, so adding reps carries over.
 */
export function lastSetsByExercise(sessions: Session[], exceptId?: number): Map<string, LoggedSet[]> {
  const ordered = sessions
    .filter((s) => s.status === 'done' && s.id !== exceptId && s.sets.length)
    .sort((a, b) => (a.date === b.date ? (a.endedAt ?? 0) - (b.endedAt ?? 0) : a.date < b.date ? -1 : 1))
  const map = new Map<string, LoggedSet[]>()
  for (const s of ordered) {
    const byExercise = new Map<string, LoggedSet[]>()
    for (const set of s.sets) byExercise.set(set.exerciseId, [...(byExercise.get(set.exerciseId) ?? []), set])
    for (const [id, list] of byExercise) map.set(id, list)
  }
  return map
}

/**
 * Starting value for a set: what this set (number and side) was last time, else the
 * closest earlier set from last time, never below the bottom of the range.
 */
export function lastTimeFor(last: LoggedSet[] | undefined, setNo: number, side?: 1 | 2): number | undefined {
  if (!last?.length) return undefined
  const amount = (s: LoggedSet) => s.reps ?? s.seconds
  const sameSide = last.filter((s) => (s.side ?? 0) === (side ?? 0))
  const pool = sameSide.length ? sameSide : last
  const exact = pool.find((s) => s.setNo === setNo)
  const match = exact ?? [...pool].filter((s) => s.setNo < setNo).pop() ?? pool[0]
  return amount(match)
}
