import { Link } from 'react-router-dom'
import { Button, Card, buttonClass } from '../../components/ui'
import { useT } from '../../i18n/I18nProvider'
import { saveSetting, type Settings } from '../../db/settings'
import { useAllData } from '../../db/queries'
import type { ISODate } from '../../logic/dates'
import { daysSinceWeighIn, walkNudge, weighInDue } from '../../logic/nudges'

interface NudgesProps {
  date: ISODate
  settings: Settings
  onWeighIn: () => void
}

/** Small reminders on Today: weekly weigh-in and a walk. (The habit check-in is on the workout summary.) */
export function Nudges({ date, settings, onWeighIn }: NudgesProps) {
  const { t } = useT()
  const data = useAllData()
  if (!data) return null

  const weighIn = weighInDue(data.daily, date) && settings.weighInSnoozed !== date
  const sinceWeighIn = daysSinceWeighIn(data.daily, date)
  const walk = settings.walkSnoozed !== date ? walkNudge(data.sessions, data.daily, date) : null

  return (
    <>
      {weighIn && (
        <Card>
          <div className="label">{t('nudge.weighInTitle')}</div>
          <div className="muted">
            {sinceWeighIn === undefined ? t('nudge.weighInNever') : t('nudge.weighInAgo', { n: sinceWeighIn })}
          </div>
          <Button block onClick={onWeighIn}>
            {t('nudge.weighInGo')}
          </Button>
          <Button variant="secondary" block onClick={() => void saveSetting('weighInSnoozed', date)}>
            {t('nudge.notToday')}
          </Button>
        </Card>
      )}

      {walk && (
        <Card>
          <div className="label">{t(walk.kind === 'longWalk' ? 'nudge.longWalkTitle' : 'nudge.walkTitle')}</div>
          <div className="muted">
            {walk.days === undefined
              ? t('nudge.walkNever')
              : t(walk.kind === 'longWalk' ? 'nudge.longWalkAgo' : 'nudge.walkAgo', { n: walk.days })}
          </div>
          <Link to={`/workout/${walk.kind === 'longWalk' ? 'longWalk' : 'walk'}`} className={buttonClass('primary', true)}>
            {t('nudge.walkGo')}
          </Link>
          <Button variant="secondary" block onClick={() => void saveSetting('walkSnoozed', date)}>
            {t('nudge.notToday')}
          </Button>
        </Card>
      )}
    </>
  )
}
