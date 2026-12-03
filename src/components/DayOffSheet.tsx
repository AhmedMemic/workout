import { useEffect, useState } from 'react'
import { Sheet } from './Sheet'
import { Button, Chips, ToggleChip } from './ui'
import { useT } from '../i18n/I18nProvider'
import { saveSetting, type Settings } from '../db/settings'
import { addDays, today, type ISODate } from '../logic/dates'
import { dayOffKinds, pruneDaysOff, setDaysOff, type DayOffKind } from '../logic/workday'
import type { MessageKey } from '../i18n/en'
import styles from './DayOffSheet.module.css'

interface Props {
  open: boolean
  onClose: () => void
  /** First day the sheet offers. */
  date: ISODate
  settings: Settings
}

/** Mark a day, or a run of days, as vacation, a holiday, sick or just off. */
export function DayOffSheet({ open, onClose, date, settings }: Props) {
  const { t } = useT()
  const [kind, setKind] = useState<DayOffKind>('vacation')
  const [from, setFrom] = useState(date)
  const [to, setTo] = useState(date)

  useEffect(() => {
    if (!open) return
    setFrom(date)
    setTo(date)
    setKind(settings.daysOff[date] ?? 'vacation')
  }, [open, date, settings.daysOff])

  const anySet = Object.keys(settings.daysOff).some((d) => d >= from && d <= to)
  const save = async (k: DayOffKind | null) => {
    // a year back is plenty for reviews; older days off are dropped
    const next = pruneDaysOff(setDaysOff(settings.daysOff, from, to, k), addDays(today(), -400))
    await saveSetting('daysOff', next)
    onClose()
  }

  return (
    <Sheet open={open} onClose={onClose} title={t('dayOff.title')}>
      <Chips>
        {dayOffKinds.map((k) => (
          <ToggleChip key={k} selected={kind === k} onClick={() => setKind(k)}>
            {t(`dayOff.${k}` as MessageKey)}
          </ToggleChip>
        ))}
      </Chips>
      <div className={styles.dates}>
        <label className={styles.field}>
          <span>{t('dayOff.from')}</span>
          <input
            type="date"
            value={from}
            onChange={(e) => {
              if (!e.target.value) return
              setFrom(e.target.value)
              if (e.target.value > to) setTo(e.target.value)
            }}
          />
        </label>
        <label className={styles.field}>
          <span>{t('dayOff.to')}</span>
          <input type="date" value={to} min={from} onChange={(e) => e.target.value && setTo(e.target.value)} />
        </label>
      </div>
      <div className="muted">{t('dayOff.hint')}</div>
      <Button block onClick={() => void save(kind)}>
        {t('dayOff.save')}
      </Button>
      {anySet && (
        <Button variant="secondary" block onClick={() => void save(null)}>
          {t('dayOff.clear')}
        </Button>
      )}
    </Sheet>
  )
}
