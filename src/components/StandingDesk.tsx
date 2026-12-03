import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { useT } from '../i18n/I18nProvider'
import { useSettings } from '../db/settings'
import { updateDaily, useDaily } from '../db/queries'
import { today } from '../logic/dates'
import { AUTO_STOP_AFTER, autoStopAt, deskNotice, intervalStart, onBreak, reminderDue, standingMinutes } from '../logic/standing'
import { fromMinutes, workPhase, workTimes, type WorkPhase } from '../logic/workday'
import { deskActions as act, deskDay, remind, setDeskWork, stopAt, useDesk } from '../hooks/standingDesk'
import type { Settings } from '../db/settings'
import type { MessageKey } from '../i18n/en'
import { useNow } from '../hooks/quickTimer'
import { Button } from './ui'
import { Icon } from './Icon'
import { Sheet } from './Sheet'
import styles from './StandingDesk.module.css'

/** Today's standing minutes, including the stand that's still going. */
export function useStandToday(): number {
  const { desk } = useDesk()
  const daily = useDaily(today())
  const now = useNow(desk.mode === 'standing')
  return (daily?.standMin ?? 0) + standingMinutes(desk, now, deskDay(desk.since))
}

const clock = (time: number) => {
  const d = new Date(time)
  return fromMinutes(d.getHours() * 60 + d.getMinutes())
}

/** What the desk sheet says while it's off, by where the work day is. */
function offText(phase: WorkPhase, settings: Settings, t: (k: MessageKey, p?: Record<string, string | number>) => string): string {
  const date = today()
  const w = workTimes(date, settings.work)
  switch (phase) {
    case 'dayOff':
      return t('desk.offDayOff', { kind: t(`dayOff.${settings.daysOff[date]}` as MessageKey) })
    case 'free':
      return t('desk.offFree')
    case 'before':
      return t('desk.offBefore', { time: settings.work.start })
    case 'break':
      return t('desk.offBreak', { time: clock(w.breakEnd) })
    case 'after':
      return t('desk.offAfter')
    default:
      return t('desk.off')
  }
}

/** Mounted once for the whole app: switch reminders, the floating pill and the sheet. */
export function StandingDesk() {
  const { t } = useT()
  const { desk, sheetOpen } = useDesk()
  const settings = useSettings()
  const { pathname } = useLocation()

  useEffect(() => {
    if (settings) setDeskWork(settings.work, settings.daysOff)
  }, [settings])

  useEffect(() => {
    if (desk.mode === 'off' || !settings) return
    const check = () => {
      const now = Date.now()
      const day = deskDay(desk.since)
      const stop = autoStopAt(desk, now, day)
      if (stop !== null) return stopAt(stop)
      if (!settings.deskReminders) return
      const notice = deskNotice(desk, now, day)
      if (notice === 'break') return remind(t('desk.breakTitle'), t('desk.breakText', { time: clock(day!.breakEnd) }), 'notice')
      if (notice === 'end') return remind(t('desk.endTitle'), t('desk.endText', { time: clock(day!.end + AUTO_STOP_AFTER) }), 'notice')
      if (!reminderDue(desk, now, settings.standForMin, settings.sitForMin, day)) return
      if (desk.mode === 'standing') remind(t('desk.timeToSit'), t('desk.timeToSitText', { n: settings.standForMin }))
      else remind(t('desk.timeToStand'), t('desk.timeToStandText', { n: settings.sitForMin }))
    }
    check()
    const id = setInterval(check, 15_000)
    return () => clearInterval(id)
  }, [desk, settings, t])

  const showPill = desk.mode !== 'off' && !sheetOpen && !pathname.startsWith('/workout/')
  return (
    <>
      {showPill && <DeskPill />}
      <DeskSheet open={sheetOpen} />
    </>
  )
}

function DeskPill() {
  const { t } = useT()
  const { desk } = useDesk()
  const now = useNow(true)
  const day = deskDay(desk.since)
  const min = Math.floor((now - intervalStart(desk, now, day)) / 60_000)
  const standing = desk.mode === 'standing'
  const paused = onBreak(now, day)
  return (
    <button
      type="button"
      data-floating
      className={`${styles.pill} ${standing && !paused ? styles.pillStanding : ''}`}
      onClick={act.open}
    >
      <Icon name={standing ? 'stand' : 'sit'} size={20} />
      <span>
        {paused ? t('desk.onBreak', { time: clock(day!.breakEnd) }) : t(standing ? 'desk.standingFor' : 'desk.sittingFor', { n: min })}
      </span>
    </button>
  )
}

function DeskSheet({ open }: { open: boolean }) {
  const { t } = useT()
  const { desk } = useDesk()
  const settings = useSettings()
  const daily = useDaily(today())
  const now = useNow(open)
  const total = useStandToday()
  if (!settings) return null

  const goal = settings.standGoalMin
  const day = deskDay(desk.since)
  const paused = onBreak(now, day)
  const min = Math.floor((now - intervalStart(desk, now, day)) / 60_000)
  const nextIn =
    desk.mode === 'off' ? 0 : Math.max(0, (desk.mode === 'standing' ? settings.standForMin : settings.sitForMin) - min)
  const adjust = (delta: number) => void updateDaily(today(), { standMin: Math.max(0, (daily?.standMin ?? 0) + delta) })

  return (
    <Sheet open={open} title={t('desk.title')} onClose={act.close}>
      <div className={styles.total}>
        <span className={styles.big}>{total}</span>
        <span className="muted">
          / {goal} {t('unit.minutes')} {t('desk.standingToday')}
        </span>
      </div>
      <div className={styles.bar} role="progressbar" aria-valuemin={0} aria-valuemax={goal} aria-valuenow={total}>
        <div className={styles.barFill} style={{ width: `${Math.min(1, total / goal) * 100}%` }} />
      </div>

      <div className={styles.status} aria-live="polite">
        {desk.mode === 'off' ? (
          <span className="muted">{offText(workPhase(today(), now, settings.work, settings.daysOff), settings, t)}</span>
        ) : paused ? (
          <>
            <Icon name={desk.mode === 'standing' ? 'stand' : 'sit'} />
            <span>{t('desk.onBreak', { time: clock(day!.breakEnd) })}</span>
          </>
        ) : (
          <>
            <Icon name={desk.mode === 'standing' ? 'stand' : 'sit'} />
            <span>{t(desk.mode === 'standing' ? 'desk.standingFor' : 'desk.sittingFor', { n: min })}</span>
            {settings.deskReminders && (
              <span className="muted">
                {' · '}
                {nextIn > 0
                  ? t(desk.mode === 'standing' ? 'desk.sitIn' : 'desk.standIn', { n: nextIn })
                  : t(desk.mode === 'standing' ? 'desk.timeToSit' : 'desk.timeToStand')}
              </span>
            )}
          </>
        )}
      </div>

      {desk.mode === 'off' ? (
        <div className={styles.row}>
          <Button className={styles.grow} onClick={act.stand}>
            <Icon name="stand" size={20} />
            {t('desk.startStanding')}
          </Button>
          <Button variant="secondary" className={styles.side} onClick={act.sit}>
            <Icon name="sit" size={20} />
            {t('desk.startSitting')}
          </Button>
        </div>
      ) : (
        <div className={styles.row}>
          <Button className={styles.grow} onClick={desk.mode === 'standing' ? act.sit : act.stand}>
            <Icon name={desk.mode === 'standing' ? 'sit' : 'stand'} size={20} />
            {t(desk.mode === 'standing' ? 'desk.sitDown' : 'desk.standUp')}
          </Button>
          <Button variant="secondary" className={styles.side} onClick={act.stop}>
            {t('desk.stop')}
          </Button>
        </div>
      )}

      <div className={styles.adjust}>
        <span className="muted">{t('desk.forgot')}</span>
        <div className={styles.adjustButtons}>
          <button type="button" className={styles.step} onClick={() => adjust(-15)} aria-label={t('desk.remove15')}>
            −15
          </button>
          <button type="button" className={styles.step} onClick={() => adjust(15)} aria-label={t('desk.add15')}>
            +15
          </button>
        </div>
      </div>

      <p className={`muted ${styles.tip}`}>{t('desk.tip', { stand: settings.standForMin, sit: settings.sitForMin })}</p>
    </Sheet>
  )
}
