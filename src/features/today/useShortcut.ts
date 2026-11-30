import { useEffect } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../db/db'
import type { Settings } from '../../db/settings'
import type { TemplateId } from '../../data/templates'
import { deskActions } from '../../hooks/standingDesk'
import { today, type ISODate } from '../../logic/dates'
import { sessionOptionsFor } from '../../logic/schedule'

/**
 * App-icon shortcuts (manifest `shortcuts`) open Today with `?do=`: `workout` starts or
 * resumes today's session, `desk` opens the standing desk, `weight` the weigh-in.
 */
export function useShortcut(
  settings: Settings | undefined,
  doneByDate: Map<ISODate, TemplateId[]> | undefined,
  onWeight: () => void,
) {
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const action = params.get('do')
  // null = no unfinished session (undefined = still loading)
  const active = useLiveQuery(async () => (await db.sessions.where('status').equals('active').last()) ?? null, [])

  useEffect(() => {
    if (!action || !settings || !doneByDate || active === undefined) return
    setParams({}, { replace: true })
    if (action === 'weight') onWeight()
    if (action === 'desk') deskActions.open()
    if (action === 'workout') {
      const date = today()
      const done = doneByDate.get(date) ?? []
      const { options } = sessionOptionsFor(date, doneByDate, settings.planSwaps)
      const next = active?.templateId ?? options.find((id) => !done.includes(id))
      if (next) navigate(`/workout/${next}`)
    }
  }, [action, settings, doneByDate, active, onWeight, setParams, navigate])
}
