import type { ReactNode } from 'react'
import { Card } from '../../components/ui'
import { useT } from '../../i18n/I18nProvider'
import type { MessageKey } from '../../i18n/en'
import { formatShort } from '../../logic/dates'
import type { TestComparison, TestKey } from '../../logic/retest'
import { metricInfo } from './metrics'
import styles from './Progress.module.css'

const label = (key: TestKey): MessageKey => (key === 'toeTouch' ? 'test.toeTouch' : metricInfo[key].label)

/** Baseline → latest re-test, one row per measure, improvements in the accent colour. */
export function TestCompareCard({ comparison, children }: { comparison: TestComparison; children?: ReactNode }) {
  const { t, lang } = useT()
  const show = (key: TestKey, v: number | string) => (key === 'toeTouch' ? t(`toe.${v}` as MessageKey) : String(v))

  return (
    <Card>
      <div className="label">{t('testCompare.title')}</div>
      <div className="muted">
        {t('testCompare.since', { from: formatShort(comparison.baseline, lang), to: formatShort(comparison.latest, lang) })}
      </div>
      {comparison.changes.map((c) => (
        <div key={c.key} className={styles.trendRow}>
          <span className={styles.trendName}>{t(label(c.key))}</span>
          <span className={styles.trendValue}>
            {show(c.key, c.from)} → <b>{show(c.key, c.to)}</b>
          </span>
          <span className={`${styles.trendValue} ${c.better ? styles.better : 'muted'}`}>
            {c.delta === 0 ? t('testCompare.same') : c.key === 'toeTouch' ? (c.better ? '▲' : '▼') : `${c.delta > 0 ? '+' : ''}${c.delta}`}
          </span>
        </div>
      ))}
      {children}
    </Card>
  )
}
