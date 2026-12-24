import type { IncentiveStatementDto } from '@shakti/contracts';
import { Figure, Figures } from '@shakti/ui/figure';
import { Section } from '@shakti/ui/section';
import { getTranslations } from 'next-intl/server';
import { monthName } from '../../screens/calendar-days';
import { formatRupees } from '../../screens/format';
import { IncentiveLines } from '../hr/incentive-lines';

/** A closed month of the person's own incentives: what they earned, what was paid out, and how. */
export async function MyIncentives({ statement }: { statement: IncentiveStatementDto }) {
  const t = await getTranslations('myWork.incentives');
  const { totals, lines, confirmed } = statement;
  if (lines.length === 0) return <p className="text-text-muted">{t('nothing')}</p>;
  const still = (amount: string) => !/^0+(\.0+)?$/.test(amount);
  return (
    <>
      <Figures>
        <Figure
          label={t('earned')}
          value={formatRupees(totals.earned)}
          comparison={{ text: t('in', { month: monthName(statement.month) }), sense: 'same' }}
        />
        <Figure
          label={t('paidOut')}
          value={formatRupees(totals.released)}
          comparison={{
            text: t(confirmed ? 'confirmed' : 'notConfirmed'),
            sense: 'same',
          }}
        />
        {still(totals.waiting) ? (
          <Figure
            label={t('waiting')}
            value={formatRupees(totals.waiting)}
            comparison={{ text: t('waitingNote'), sense: 'same' }}
          />
        ) : null}
        {still(totals.withdrawn) ? (
          <Figure
            label={t('withdrawn')}
            value={formatRupees(totals.withdrawn)}
            comparison={{ text: t('withdrawnNote'), sense: 'worse' }}
          />
        ) : null}
      </Figures>
      <Section title={t('how')}>
        <IncentiveLines
          statement={statement}
          caption={t('caption', { month: monthName(statement.month) })}
        />
      </Section>
    </>
  );
}
