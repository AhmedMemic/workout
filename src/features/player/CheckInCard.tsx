import { useState } from 'react'
import { Button } from '../../components/ui'
import { CheckRow } from '../../components/CheckRow'
import { useT } from '../../i18n/I18nProvider'
import { habits } from '../../data/habits'
import { toggleFood, useAllData } from '../../db/queries'
import type { ISODate } from '../../logic/dates'
import { topHabits } from '../../logic/nudges'
import styles from './Player.module.css'

/** Evening habit tick on the workout summary: the 3 most-ticked habits, or all of them. */
export function CheckInCard({ date }: { date: ISODate }) {
  const { t, l } = useT()
  const data = useAllData()
  const [all, setAll] = useState(false)
  if (!data) return null

  const food = data.daily.find((d) => d.date === date)?.food
  const ids = all ? habits.map((h) => h.id) : topHabits(data.daily, date)
  return (
    <div className={styles.upNext}>
      <div className="label">{t('nudge.checkInTitle')}</div>
      {ids.map((id) => (
        <CheckRow
          key={id}
          state={food?.[id] ? 'done' : 'empty'}
          label={l(habits.find((h) => h.id === id)!.name)}
          onClick={() => void toggleFood(date, id)}
        />
      ))}
      <Button variant="secondary" block onClick={() => setAll(!all)}>
        {t(all ? 'nudge.habitsLess' : 'nudge.allHabits')}
      </Button>
    </div>
  )
}
