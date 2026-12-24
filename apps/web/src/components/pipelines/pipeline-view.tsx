import type { PipelineSettingsViewDto, StageSettingsDto } from '@shakti/contracts';
import { cn } from '@shakti/ui';
import { Facts } from '@shakti/ui/facts';
import { PlainTable } from '@shakti/ui/plain-table';
import { Section } from '@shakti/ui/section';
import { useFormatter, useTranslations } from 'next-intl';
import { stageTone } from '../../screens/lead-board';
import { listed } from '../../screens/settings-words';
import { ColumnName } from '../settings-work/column-name';

/** A stage's colour, as its column on the leads board has it. */
const DOT: Record<ReturnType<typeof stageTone>, string> = {
  new: 'bg-stage-new',
  contacted: 'bg-stage-contacted',
  qualified: 'bg-stage-qualified',
  quoted: 'bg-stage-quoted',
  won: 'bg-stage-won',
  lost: 'bg-stage-lost',
};

/** One pipeline as it is: its stages with what each needs and its open leads, then its times. */
export function PipelineView({
  view: { pipeline, stages },
  label,
  leads,
  only,
}: {
  view: PipelineSettingsViewDto;
  label: string;
  /** Open leads by stage id; null for a person who may not read leads. */
  leads: Readonly<Record<string, number>> | null;
  /** Whose leads they are, when it is not every company that uses the pipeline. */
  only: string | undefined;
}) {
  const t = useTranslations('pipelineSettings');
  const fieldName = useTranslations('pipelineSettings.stageField');
  const format = useFormatter();
  return (
    <>
      <PlainTable<StageSettingsDto>
        caption={t('stagesOf', { name: label })}
        rows={stages}
        rowKey={(s) => s.id}
        columns={[
          {
            id: 'stage',
            header: t('stage'),
            primary: true,
            cell: (s) => (
              <span className="flex items-center gap-2.5 font-medium">
                <span
                  aria-hidden
                  className={cn(
                    'size-2 shrink-0 rounded-full forced-color-adjust-none',
                    DOT[stageTone(s)],
                  )}
                />
                <span className="min-w-0 break-words">{s.name}</span>
              </span>
            ),
          },
          {
            id: 'needs',
            header: <ColumnName short={t('needsShort')}>{t('needs')}</ColumnName>,
            cell: (s) => (
              <span className="text-text-muted">
                {s.kind !== 'open'
                  ? t('closing')
                  : s.requiredFields.length === 0
                    ? t('needsNothing')
                    : listed(s.requiredFields.map((f) => fieldName(f)))}
              </span>
            ),
          },
          ...(leads === null
            ? []
            : [
                {
                  id: 'leads',
                  header:
                    only === undefined ? (
                      t('openLeads')
                    ) : (
                      <ColumnName short={t('openLeads')}>
                        {t('openLeadsOf', { company: only })}
                      </ColumnName>
                    ),
                  align: 'end' as const,
                  numeric: true,
                  // A closing stage holds none, which is a dash for the eye and the words aloud.
                  cell: (s: StageSettingsDto) =>
                    s.kind === 'open' ? (
                      <span data-dynamic>{format.number(leads[s.id] ?? 0)}</span>
                    ) : (
                      <>
                        <span aria-hidden className="text-text-muted">
                          {'–'}
                        </span>
                        <span className="sr-only">{t('noOpenLeads')}</span>
                      </>
                    ),
                },
              ]),
        ]}
      />
      <Section title={t('times')}>
        <div className="max-w-md">
          <Facts
            items={[
              {
                id: 'sla',
                label: t('slaFact'),
                value:
                  pipeline.firstContactSlaMinutes === null
                    ? t('noLimit')
                    : t('minutes', { count: pipeline.firstContactSlaMinutes }),
                numeric: true,
              },
              {
                id: 'lock',
                label: t('lockFact'),
                value: t('hours', { count: pipeline.lockHours }),
                numeric: true,
              },
              { id: 'name', label: t('nameFact'), value: pipeline.name },
            ]}
          />
        </div>
      </Section>
    </>
  );
}
