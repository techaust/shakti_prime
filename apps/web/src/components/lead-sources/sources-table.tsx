import type { IngestKeyDto, IngestSourceDto } from '@shakti/contracts';
import { StatusBadge } from '@shakti/ui';
import { PlainTable } from '@shakti/ui/plain-table';
import { useTranslations } from 'next-intl';
import { sourceState } from '../../screens/lead-sources';
import { settingHref } from '../../screens/setting-address';
import { DateTime } from '../date-time';
import { ColumnName } from '../settings-work/column-name';
import { PageLink } from '../settings-work/page-link';

/** One company's lead forms and websites, each with where its leads go and whether they arrive. */
export function SourcesTable({
  entityId,
  sources,
  keys,
  lineOf,
}: {
  entityId: number;
  sources: readonly IngestSourceDto[];
  keys: readonly IngestKeyDto[];
  /** A pipeline's name, by its id. */
  lineOf: (pipelineId: string) => string;
}) {
  const t = useTranslations('leadSources');
  return (
    <PlainTable<IngestSourceDto>
      caption={t('sourcesHeading')}
      rows={sources}
      rowKey={(s) => s.id}
      columns={[
        {
          id: 'source',
          header: t('source'),
          primary: true,
          cell: (s) => (
            <span className="flex flex-col gap-0.5">
              <PageLink
                href={settingHref('/settings/lead-sources/edit', {
                  company: entityId,
                  source: s.id,
                })}
                className="hover:text-accent-text max-md:min-h-control-phone inline-flex max-md:-mt-2.75 max-md:-mb-1.5 items-center font-medium break-words underline-offset-4 hover:underline"
              >
                {s.name}
              </PageLink>
              <span className="text-text-muted text-body-dense font-normal">
                {t(`provider.${s.provider}`)}
              </span>
            </span>
          ),
        },
        {
          id: 'line',
          header: <ColumnName short={t('goesToShort')}>{t('goesTo')}</ColumnName>,
          cell: (s) => lineOf(s.pipelineId),
        },
        {
          id: 'last',
          header: t('lastLeadHeading'),
          cell: (s) =>
            s.lastLeadAt === null ? (
              <span className="text-text-muted">{t('noLeadYet')}</span>
            ) : (
              <DateTime value={s.lastLeadAt} />
            ),
        },
        {
          id: 'state',
          header: t('stateHeading'),
          cell: (s) => {
            const state = sourceState(s, keys);
            return (
              <span className="flex flex-col items-start gap-0.5">
                <StatusBadge
                  className="h-auto min-h-5 whitespace-normal"
                  tone={state === 'connected' ? 'success' : 'warning'}
                >
                  {t(`state.${state}`)}
                </StatusBadge>
                {state === 'connected' || state === 'keyOff' ? null : (
                  <span className="text-text-muted text-body-dense">{t(`missing.${state}`)}</span>
                )}
              </span>
            );
          },
        },
      ]}
    />
  );
}
