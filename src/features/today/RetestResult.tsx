import { Button } from '../../components/ui'
import { useT } from '../../i18n/I18nProvider'
import { saveSetting, type Settings } from '../../db/settings'
import { useAllData } from '../../db/queries'
import { diffDays, type ISODate } from '../../logic/dates'
import { testComparison } from '../../logic/retest'
import { TestCompareCard } from '../progress/TestCompareCard'

/** For a week after a re-test, its before/after on Today until dismissed. */
export function RetestResult({ date, settings }: { date: ISODate; settings: Settings }) {
  const { t } = useT()
  const data = useAllData()
  const comparison = data && testComparison(data.tests)
  if (!comparison || settings.testCompareSeen === comparison.latest || diffDays(comparison.latest, date) > 7) return null
  return (
    <TestCompareCard comparison={comparison}>
      <Button variant="secondary" block onClick={() => void saveSetting('testCompareSeen', comparison.latest)}>
        {t('testCompare.dismiss')}
      </Button>
    </TestCompareCard>
  )
}
