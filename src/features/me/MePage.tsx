import { useRef, useState } from 'react'
import { Page } from '../../components/Page'
import { LangToggle } from '../../components/LangToggle'
import { Button, Card, Chips, ToggleChip } from '../../components/ui'
import { useT } from '../../i18n/I18nProvider'
import { saveSetting, useSettings, type Settings } from '../../db/settings'
import { backUpNow, canShareBackup, importBackup, parseBackup } from '../../db/backup'
import { formatDay, today, weekdayName } from '../../logic/dates'
import { dayOffRuns, setDaysOff, type WorkHours } from '../../logic/workday'
import { DayOffSheet } from '../../components/DayOffSheet'
import { Icon } from '../../components/Icon'
import type { MessageKey } from '../../i18n/en'
import { allowNotifications } from '../../hooks/standingDesk'
import { MusicLibrary } from './MusicLibrary'
import styles from './Me.module.css'

type TextKey = 'playlistUrl' | 'walkoutUrl'

export function MePage() {
  const { t, lang } = useT()
  const settings = useSettings()
  const fileInput = useRef<HTMLInputElement>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [dayOffOpen, setDayOffOpen] = useState(false)

  if (!settings) return null

  const save = <K extends keyof Settings>(key: K, value: Settings[K]) => {
    void saveSetting(key, value).then(() => setMessage(t('me.saved')))
  }

  const textField = (key: TextKey, label: string) => (
    <label className={styles.field}>
      <span>{label}</span>
      <input
        type="url"
        inputMode="url"
        defaultValue={settings[key]}
        placeholder="https://"
        onBlur={(e) => e.target.value !== settings[key] && save(key, e.target.value.trim())}
      />
    </label>
  )

  const saveWork = (patch: Partial<WorkHours>) => save('work', { ...settings.work, ...patch })
  type TimeKey = 'start' | 'end' | 'breakAt' | 'fridayBreakWinter' | 'fridayBreakSummer'
  const timeField = (key: TimeKey, label: string) => (
    <label className={styles.field}>
      <span>{label}</span>
      <input
        type="time"
        defaultValue={settings.work[key]}
        onBlur={(e) => /^\d{2}:\d{2}$/.test(e.target.value) && e.target.value !== settings.work[key] && saveWork({ [key]: e.target.value })}
      />
    </label>
  )
  const date = today()
  const runs = dayOffRuns(settings.daysOff, date)

  const onImport = async (file: File) => {
    try {
      const backup = parseBackup(await file.text())
      const date = backup.exportedAt.slice(0, 10)
      if (!window.confirm(t('me.importConfirm', { date }))) return
      await importBackup(backup)
      setMessage(t('me.imported'))
    } catch {
      setMessage(t('me.importError'))
    }
  }

  return (
    <Page title={t('me.title')} actions={<LangToggle />}>
      {message && (
        <div className={styles.message} role="status">
          {message}
        </div>
      )}

      <Card>
        <div className="label">{t('me.program')}</div>
        <label className={styles.field}>
          <span>{t('me.startDate')}</span>
          <input
            type="date"
            defaultValue={settings.startDate}
            onChange={(e) => e.target.value && save('startDate', e.target.value)}
          />
        </label>
        <div className="muted">{t('me.startHint')}</div>
        <div className={styles.field}>
          <span>{t('me.showSteps')}</span>
        </div>
        <Chips>
          <ToggleChip selected={settings.showSteps} onClick={() => save('showSteps', true)}>
            {t('me.on')}
          </ToggleChip>
          <ToggleChip selected={!settings.showSteps} onClick={() => save('showSteps', false)}>
            {t('me.off')}
          </ToggleChip>
        </Chips>
        <div className="muted">{t('me.showStepsHint')}</div>
        {settings.showSteps && (
          <label className={styles.field}>
            <span>{t('me.stepGoal')}</span>
            <input
              type="number"
              inputMode="numeric"
              min={1000}
              step={500}
              defaultValue={settings.stepGoal}
              onBlur={(e) => {
                const n = Math.round(Number(e.target.value))
                if (n >= 1000 && n !== settings.stepGoal) save('stepGoal', n)
              }}
            />
          </label>
        )}
      </Card>

      <Card>
        <div className="label">{t('me.workout')}</div>
        <div className={styles.field}>
          <span>{t('me.voice')}</span>
        </div>
        <Chips>
          <ToggleChip selected={settings.voice} onClick={() => save('voice', true)}>
            {t('me.on')}
          </ToggleChip>
          <ToggleChip selected={!settings.voice} onClick={() => save('voice', false)}>
            {t('me.off')}
          </ToggleChip>
        </Chips>
        <div className="muted">{t('me.voiceHint')}</div>
        <div className={styles.field}>
          <span>{t('me.readySec')}</span>
        </div>
        <Chips>
          {[5, 10, 15].map((n) => (
            <ToggleChip key={n} selected={settings.readySec === n} onClick={() => save('readySec', n)}>
              {n} {t('unit.seconds')}
            </ToggleChip>
          ))}
        </Chips>
      </Card>

      <Card>
        <div className="label">{t('me.work')}</div>
        <div className={styles.field}>
          <span>{t('me.workDays')}</span>
        </div>
        <Chips>
          {Array.from({ length: 7 }, (_, i) => (
            <ToggleChip
              key={i}
              selected={settings.work.days.includes(i)}
              onClick={() =>
                saveWork({
                  days: settings.work.days.includes(i)
                    ? settings.work.days.filter((d) => d !== i)
                    : [...settings.work.days, i].sort(),
                })
              }
            >
              {weekdayName(i, lang)}
            </ToggleChip>
          ))}
        </Chips>
        <div className={styles.pair}>
          {timeField('start', t('me.workStart'))}
          {timeField('end', t('me.workEnd'))}
        </div>
        {timeField('breakAt', t('me.breakAt'))}
        <div className={styles.field}>
          <span>{t('me.breakMin')}</span>
        </div>
        <Chips>
          {[30, 45, 60].map((n) => (
            <ToggleChip key={n} selected={settings.work.breakMin === n} onClick={() => saveWork({ breakMin: n })}>
              {n} {t('unit.minutes')}
            </ToggleChip>
          ))}
        </Chips>
        <div className={styles.pair}>
          {timeField('fridayBreakWinter', t('me.fridayWinter'))}
          {timeField('fridayBreakSummer', t('me.fridaySummer'))}
        </div>
        <div className="muted">{t('me.workHint')}</div>

        <div className={styles.field}>
          <span>{t('dayOff.ahead')}</span>
        </div>
        {runs.length ? (
          <ul className={styles.songs}>
            {runs.map((r) => {
              const what = `${formatDay(r.from, lang)}${r.to !== r.from ? ` – ${formatDay(r.to, lang)}` : ''}`
              return (
                <li key={r.from} className={styles.song}>
                  <span className={styles.songName}>
                    {t(`dayOff.${r.kind}` as MessageKey)} · {what}
                  </span>
                  <button
                    type="button"
                    className={styles.songDelete}
                    aria-label={t('dayOff.remove', { what })}
                    onClick={() => save('daysOff', setDaysOff(settings.daysOff, r.from, r.to, null))}
                  >
                    <Icon name="close" size={20} />
                  </button>
                </li>
              )
            })}
          </ul>
        ) : (
          <div className="muted">{t('dayOff.none')}</div>
        )}
        <Button variant="secondary" block onClick={() => setDayOffOpen(true)}>
          {t('dayOff.add')}
        </Button>
      </Card>
      <DayOffSheet open={dayOffOpen} onClose={() => setDayOffOpen(false)} date={date} settings={settings} />

      <Card>
        <div className="label">{t('me.desk')}</div>
        <div className={styles.field}>
          <span>{t('me.standGoal')}</span>
        </div>
        <Chips>
          {[60, 120, 180, 240].map((n) => (
            <ToggleChip key={n} selected={settings.standGoalMin === n} onClick={() => save('standGoalMin', n)}>
              {t('me.hours', { n: n / 60 })}
            </ToggleChip>
          ))}
        </Chips>
        <div className={styles.field}>
          <span>{t('me.deskReminders')}</span>
        </div>
        <Chips>
          <ToggleChip
            selected={settings.deskReminders}
            onClick={() => {
              save('deskReminders', true)
              void allowNotifications()
            }}
          >
            {t('me.on')}
          </ToggleChip>
          <ToggleChip selected={!settings.deskReminders} onClick={() => save('deskReminders', false)}>
            {t('me.off')}
          </ToggleChip>
        </Chips>
        <div className="muted">{t('me.deskRemindersHint')}</div>
        {settings.deskReminders && (
          <>
            <div className={styles.field}>
              <span>{t('me.standFor')}</span>
            </div>
            <Chips>
              {[15, 20, 30, 45, 60].map((n) => (
                <ToggleChip key={n} selected={settings.standForMin === n} onClick={() => save('standForMin', n)}>
                  {n} {t('unit.minutes')}
                </ToggleChip>
              ))}
            </Chips>
            <div className={styles.field}>
              <span>{t('me.sitFor')}</span>
            </div>
            <Chips>
              {[30, 45, 60, 90].map((n) => (
                <ToggleChip key={n} selected={settings.sitForMin === n} onClick={() => save('sitForMin', n)}>
                  {n} {t('unit.minutes')}
                </ToggleChip>
              ))}
            </Chips>
          </>
        )}
      </Card>

      <MusicLibrary />

      <Card>
        <div className="label">{t('me.links')}</div>
        {textField('playlistUrl', t('me.playlist'))}
        {textField('walkoutUrl', t('me.walkout'))}
      </Card>

      <Card>
        <div className="label">{t('me.backup')}</div>
        <div className="muted">{t('me.backupHint')}</div>
        <div className={settings.lastBackupAt ? 'muted' : styles.warn}>
          {settings.lastBackupAt ? t('me.lastBackup', { date: formatDay(settings.lastBackupAt, lang) }) : t('backup.neverShort')}
        </div>
        {settings.lastRestoreAt && (
          <div className="muted">
            {t('me.lastRestore', {
              date: formatDay(settings.lastRestoreAt, lang),
              from: settings.restoredFrom ? formatDay(settings.restoredFrom, lang) : '–',
            })}
          </div>
        )}
        <Button block onClick={() => void backUpNow('download')}>
          {t('me.export')}
        </Button>
        {canShareBackup() && (
          <Button variant="secondary" block onClick={() => void backUpNow('share')}>
            {t('backup.share')}
          </Button>
        )}
        <Button variant="secondary" block onClick={() => fileInput.current?.click()}>
          {t('me.import')}
        </Button>
        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json,text/plain,.txt"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) void onImport(file)
            e.target.value = ''
          }}
        />
      </Card>

      <div className={styles.version}>Corner v{__APP_VERSION__}</div>
    </Page>
  )
}
