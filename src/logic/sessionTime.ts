import type { Session } from '../db/db'
import { templates } from '../data/templates'

/** A walk timer still running after this long asks whether the walk is really still going. */
export const WALK_CHECK_MIN = 120

/**
 * How long a session took, in seconds, for history lists. A walk counts the minutes it logged,
 * so a timer left running doesn't show as hours of walking. Older walks didn't store their
 * minutes on the session; the day's walk total caps those. Undefined when unknown
 * (unfinished, or ticked off by hand without minutes).
 */
export function sessionSeconds(s: Session, dayWalkMin?: number): number | undefined {
  if (s.walkMin) return s.walkMin * 60
  if (!s.endedAt || s.manual) return undefined
  const sec = Math.round((s.endedAt - s.startedAt) / 1000)
  if (templates[s.templateId].kind === 'walk' && dayWalkMin) return Math.min(sec, dayWalkMin * 60)
  return sec
}
