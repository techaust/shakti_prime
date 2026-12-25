import type { TargetsGridDto } from '@shakti/contracts';
import { PlainTable } from '@shakti/ui/plain-table';
import { Section } from '@shakti/ui/section';
import { getTranslations } from 'next-intl/server';
import { formatDate } from '../../screens/format';
import { boxText } from '../../screens/target-edits';

/** The targets set most recently in a company, each with what it replaced and who set it. */
export async function ChangedLately({ history }: Pick<TargetsGridDto, 'history'>) {
  const t = await getTranslations('targets');
  return (
    <Section title={t('changed.title')}>
      {history.length === 0 ? (
        <p className="text-text-muted">{t('changed.empty')}</p>
      ) : (
        <PlainTable
          caption={t('changed.caption')}
          rows={history}
          rowKey={(change) => change.id}
          columns={[
            {
              id: 'target',
              header: t('changed.columns.target'),
              primary: true,
              cell: (change) => (
                <span className="font-semibold">
                  {t('changed.target', {
                    name: change.subjectName ?? t('changed.noName'),
                    metric: t(`metric.${change.metric}`),
                  })}
                </span>
              ),
            },
            {
              id: 'length',
              header: t('changed.columns.length'),
              cell: (change) => t(`lengths.${change.period}`),
            },
            {
              id: 'from',
              header: t('changed.columns.from'),
              cell: (change) => (
                <time dateTime={change.startsOn}>{formatDate(change.startsOn)}</time>
              ),
            },
            {
              id: 'was',
              header: t('changed.columns.was'),
              align: 'end',
              numeric: true,
              cell: (change) => boxText(change.was) || t('changed.none'),
            },
            {
              id: 'now',
              header: t('changed.columns.now'),
              align: 'end',
              numeric: true,
              cell: (change) =>
                change.value === 0 ? t('changed.takenAway') : boxText(change.value),
            },
            {
              id: 'by',
              header: t('changed.columns.by'),
              cell: (change) => (
                <span className="text-text-muted">
                  {t.rich('changed.by', {
                    name: change.setByName ?? t('changed.noName'),
                    date: formatDate(change.setAt),
                    // A date is never broken at its hyphens.
                    day: (words) => <span className="whitespace-nowrap">{words}</span>,
                  })}
                </span>
              ),
            },
          ]}
        />
      )}
    </Section>
  );
}
