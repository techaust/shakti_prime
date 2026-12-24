import type { ChecklistsDto } from '@shakti/contracts';
import { PlainTable } from '@shakti/ui/plain-table';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import { CHECKLIST_ITEM_KINDS } from '../../screens/contract-values';
import { formatDate } from '../../screens/format';
import { kindCounts } from '../../screens/project-steps';
import { settingHref } from '../../screens/setting-address';
import { PageLink } from '../settings-work/page-link';
import { useStepName } from './use-step-name';

type Line = ChecklistsDto['segments'][number];

/** One business line's steps with what a person must tick, measure or photograph at each. */
export function ChecklistsOfLine({
  entityId,
  line: { segment, steps },
}: {
  entityId: number;
  line: Line;
}) {
  const t = useTranslations('checklists');
  const projects = useTranslations('projects');
  const stepName = useStepName();
  return (
    <PlainTable<Line['steps'][number]>
      caption={t('caption', { segment: projects(`segments.${segment}`) })}
      rows={steps}
      rowKey={(s) => s.key}
      columns={[
        {
          id: 'step',
          header: t('step'),
          primary: true,
          cell: (s) => (
            <PageLink
              href={
                settingHref('/settings/checklists/edit', {
                  company: entityId,
                  line: segment,
                  step: s.key,
                }) as Route
              }
              className="hover:text-accent-text max-md:min-h-control-phone inline-flex items-center font-medium break-words underline-offset-4 hover:underline"
            >
              {stepName(s)}
            </PageLink>
          ),
        },
        {
          id: 'asked',
          header: t('asked'),
          cell: (s) =>
            s.current === null ? (
              <span className="text-text-muted">{t('none')}</span>
            ) : (
              kindCounts(s.current.items, CHECKLIST_ITEM_KINDS)
                .map(({ kind, count }) => t(`count.${kind}`, { count }))
                .join(', ')
            ),
        },
        {
          id: 'changed',
          header: t('changed'),
          numeric: true,
          cell: (s) =>
            s.current === null ? (
              <span className="text-text-muted">{t('neverChanged')}</span>
            ) : (
              <span className="text-text-muted">{formatDate(s.current.publishedAt)}</span>
            ),
        },
      ]}
    />
  );
}
