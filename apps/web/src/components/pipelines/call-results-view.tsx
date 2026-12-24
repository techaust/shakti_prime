import type { DispositionDto, LeadSourceDto, ScoreRuleDto } from '@shakti/contracts';
import { cn } from '@shakti/ui';
import { PlainTable } from '@shakti/ui/plain-table';
import { useFormatter, useTranslations } from 'next-intl';
import { ColumnName } from '../settings-work/column-name';
import { useScoreSentence } from './score-sentence';

/** The call results callers get, with the number key that picks each. */
export function CallResultsTable({ results }: { results: readonly DispositionDto[] }) {
  const t = useTranslations('pipelineSettings');
  return (
    <PlainTable<DispositionDto>
      caption={t('outcomes')}
      rows={results}
      rowKey={(r) => r.id}
      columns={[
        {
          id: 'result',
          header: t('outcomeLabel'),
          primary: true,
          cell: (r) => (
            <span className="flex items-center gap-3 font-medium">
              <kbd className="border-border-strong bg-surface text-text-muted text-caption inline-flex size-6 shrink-0 items-center justify-center rounded-sm border tabular-nums">
                <span className="sr-only">{t('keySpoken')} </span>
                {r.key}
              </kbd>
              <span className="min-w-0 break-words">{r.label}</span>
            </span>
          ),
        },
        {
          id: 'next',
          header: <ColumnName short={t('nextShort')}>{t('outcomeNext')}</ColumnName>,
          cell: (r) => <span className="text-text-muted">{t(`nextAction.${r.nextAction}`)}</span>,
        },
      ]}
    />
  );
}

/** What makes a lead worth calling first, one line for each rule with its points. */
export function ScoreTable({
  rules,
  sources,
}: {
  rules: readonly ScoreRuleDto[];
  sources: readonly LeadSourceDto[];
}) {
  const t = useTranslations('pipelineSettings');
  const format = useFormatter();
  const sentence = useScoreSentence(sources);
  return (
    <PlainTable<ScoreRuleDto>
      caption={t('scoring')}
      rows={rules}
      rowKey={(r) => r.id}
      columns={[
        { id: 'rule', header: t('leadThat'), primary: true, cell: (r) => sentence(r) },
        {
          id: 'points',
          header: t('rulePoints'),
          align: 'end',
          numeric: true,
          cell: (r) => (
            <span className={cn('font-medium', r.points > 0 ? 'text-success' : 'text-danger')}>
              {format.number(r.points, { signDisplay: 'always' }).replace('-', '−')}
            </span>
          ),
        },
      ]}
    />
  );
}
