import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Page } from '../../components/Page'
import { Sheet } from '../../components/Sheet'
import { Icon } from '../../components/Icon'
import { Button, Card } from '../../components/ui'
import { useT } from '../../i18n/I18nProvider'
import { challengeIdeas } from '../../data/challenges'
import { ensureChallenge, replaceChallenge, useChallenge, useChallengeDays } from '../../db/queries'
import { daysInMonth, formatMonth, monthKey, today as todayISO, weekday, weekdayName, type ISODate } from '../../logic/dates'
import { STEP_UP_AT, challengeName, isDayComplete, monthCompletion, stepUpTasks, targetForDay, tasksOn } from '../../logic/challenge'
import type { ChallengeTask } from '../../data/challenges'
import { bestStreak } from '../../logic/streak'
import { ChallengeSheet } from '../today/sheets'
import { nextMonth, shiftMonth } from './months'
import { ChallengeEditor } from './ChallengeEditor'
import styles from './Challenge.module.css'

/** A challenge's tasks with their targets (and ramp), as in next month's preview. */
function TaskList({ tasks }: { tasks: ChallengeTask[] }) {
  const { t, l } = useT()
  return (
    <ul className={styles.tasks}>
      {tasks.map((task) => (
        <li key={task.id}>
          <span>{l(task.name)}</span>
          <span className="muted">
            {task.unit === 'check'
              ? '✓'
              : `${task.target}${task.rampTo ? `→${task.rampTo}` : ''} ${t(task.unit === 'reps' ? 'unit.reps' : task.unit === 'seconds' ? 'unit.seconds' : 'unit.minutes')}`}
          </span>
        </li>
      ))}
    </ul>
  )
}

/** Verdict for a finished month, by share of days completed. */
function resultKey(share: number) {
  if (share >= 1) return 'challenge.result.perfect'
  if (share >= 0.8) return 'challenge.result.strong'
  if (share >= 0.5) return 'challenge.result.good'
  return 'challenge.result.keepGoing'
}

export function ChallengePage() {
  const { t, l, lang } = useT()
  const todayDate = todayISO()
  const currentMonth = monthKey(todayDate)
  const upcoming = nextMonth(currentMonth)
  const [params] = useSearchParams()
  const [month, setMonth] = useState(params.get('month') === upcoming ? upcoming : currentMonth)
  const [openDate, setOpenDate] = useState<ISODate | null>(null)
  const [picking, setPicking] = useState(false)
  // 'edit' = this month's challenge, 'new' = build one from scratch
  const [editing, setEditing] = useState<'edit' | 'new' | null>(null)

  const challenge = useChallenge(month)
  const days = useChallengeDays(month)
  // this month's, for next month's suggestion
  const current = useChallenge(currentMonth)
  const currentDays = useChallengeDays(currentMonth)
  const soFar = current && currentDays ? monthCompletion(current, currentDays, todayDate) : undefined
  const stepUp = !!soFar && soFar.days > 0 && soFar.done / soFar.days >= STEP_UP_AT
  const suggestion = current && soFar ? stepUpTasks(current.tasks, stepUp) : undefined
  const n = daysInMonth(month)
  const monthName = formatMonth(`${month}-01`, lang)
  const isCurrent = month === currentMonth
  const isNext = month === upcoming
  const isPast = month < currentMonth

  const dates = Array.from({ length: n }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)
  const tasks = challenge?.tasks ?? []
  const startDay = challenge?.startDay ?? 1
  const complete = new Set(dates.filter((d) => isDayComplete(tasks, days?.get(d) ?? [], d)))
  const offset = weekday(dates[0])
  const todayDay = Number(todayDate.slice(8, 10))

  return (
    <Page title={t('today.challenge')}>
      <div className={styles.monthNav}>
        <button type="button" className={styles.navButton} onClick={() => setMonth(shiftMonth(month, -1))} aria-label={t('challenge.prev')}>
          <Icon name="chevronLeft" />
        </button>
        <div className={styles.monthName}>
          {monthName} {month.slice(0, 4)}
        </div>
        <button
          type="button"
          className={styles.navButton}
          onClick={() => setMonth(shiftMonth(month, 1))}
          disabled={isNext}
          aria-label={t('challenge.next')}
        >
          <Icon name="chevronRight" />
        </button>
      </div>

      {isNext ? (
        <Card>
          <div className="label">{t('challenge.nextTitle')}</div>
          {challenge ? (
            <>
              <div className={styles.score}>{l(challengeName(challenge))}</div>
              {challenge.carried && <div className="muted">{t(challenge.carried.up ? 'challenge.carriedUp' : 'challenge.carriedSame')}</div>}
              <TaskList tasks={challenge.tasks} />
            </>
          ) : suggestion && current && soFar ? (
            <>
              <div className={styles.score}>{l(challengeName(current))}</div>
              <div className="muted">
                {t(stepUp ? 'challenge.suggestUp' : 'challenge.suggestSame', { a: soFar.done, b: soFar.days })}
              </div>
              <TaskList tasks={suggestion} />
              <Button block onClick={() => void ensureChallenge(month)}>
                {t('challenge.useSuggestion')}
              </Button>
            </>
          ) : (
            <div className="muted">{t('challenge.nextNone')}</div>
          )}
          {challenge && (
            <Button block onClick={() => setEditing('edit')}>
              {t('challenge.edit')}
            </Button>
          )}
          <Button variant={challenge || suggestion ? 'secondary' : 'primary'} block onClick={() => setPicking(true)}>
            {challenge ? t('challenge.change') : t('challenge.pickButton')}
          </Button>
        </Card>
      ) : !challenge ? (
        <p className="muted">{t('challenge.none')}</p>
      ) : (
        <>
          <Card>
            <div className="label">{l(challengeName(challenge))}</div>
            {challenge.carried && (
              <div className="muted">{t(challenge.carried.up ? 'challenge.carriedUp' : 'challenge.carriedSame')}</div>
            )}
            <div className={styles.score}>{t('challenge.daysDone', { a: complete.size, b: n - startDay + 1 })}</div>
            {isPast && <div className={styles.result}>{t(resultKey(complete.size / (n - startDay + 1)))}</div>}
            <div className="muted">{t('challenge.best', { n: bestStreak(complete) })}</div>
            {isCurrent && (
              <>
                <div className="label">{t('challenge.tasks')}</div>
                <ul className={styles.tasks}>
                  {tasksOn(tasks, todayDate).map((task) => (
                    <li key={task.id}>
                      <span>{l(task.name)}</span>
                      <span className="muted">
                        {task.unit === 'check' ? '✓' : `${targetForDay(task, todayDay, n, startDay)} ${t(task.unit === 'reps' ? 'unit.reps' : task.unit === 'seconds' ? 'unit.seconds' : 'unit.minutes')}`}
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Card>

          <div className={styles.calendar}>
            {Array.from({ length: 7 }, (_, i) => (
              <div key={`h${i}`} className={styles.weekday}>
                {weekdayName(i, lang)}
              </div>
            ))}
            {Array.from({ length: offset }, (_, i) => (
              <div key={`b${i}`} />
            ))}
            {dates.map((d, i) => {
              const done = days?.get(d) ?? []
              const state = complete.has(d) ? styles.done : done.length ? styles.partial : ''
              const future = d > todayDate || i + 1 < startDay
              return (
                <button
                  key={d}
                  type="button"
                  disabled={future}
                  className={[styles.day, state, d === todayDate && styles.today].filter(Boolean).join(' ')}
                  onClick={() => setOpenDate(d)}
                >
                  {i + 1}
                </button>
              )
            })}
          </div>

          {isCurrent && (
            <>
              <Button variant="secondary" block onClick={() => setEditing('edit')}>
                {t('challenge.edit')}
              </Button>
              <Button variant="secondary" block onClick={() => setPicking(true)}>
                {t('challenge.change')}
              </Button>
            </>
          )}

          {openDate && (
            <ChallengeSheet
              open
              onClose={() => setOpenDate(null)}
              date={openDate}
              challenge={challenge}
              done={days?.get(openDate) ?? []}
              showCalendarLink={false}
            />
          )}
        </>
      )}

      <Sheet open={picking} onClose={() => setPicking(false)} title={t('challenge.pick', { month: monthName })}>
        {isCurrent && <div className="muted">{t('challenge.changeWarn')}</div>}
        {challengeIdeas.map((idea) => (
          <Button
            key={idea.id}
            variant={idea.id === challenge?.ideaId ? 'primary' : 'secondary'}
            block
            onClick={async () => {
              await replaceChallenge(month, idea.id)
              setPicking(false)
            }}
          >
            {l(idea.name)}
          </Button>
        ))}
        <Button
          variant="secondary"
          block
          onClick={() => {
            setPicking(false)
            setEditing('new')
          }}
        >
          <Icon name="plus" size={18} /> {t('challenge.custom')}
        </Button>
      </Sheet>

      {editing && (
        <ChallengeEditor
          month={month}
          monthName={monthName}
          challenge={editing === 'edit' ? challenge : undefined}
          onClose={() => setEditing(null)}
        />
      )}
    </Page>
  )
}
