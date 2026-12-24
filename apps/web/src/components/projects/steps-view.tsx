import type { ProjectSegment, ProjectStep, ProjectTemplatesDto } from '@shakti/contracts';
import { PlainTable } from '@shakti/ui/plain-table';
import { Section } from '@shakti/ui/section';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import { DEFAULT_PROJECT_STEPS } from '../../screens/contract-values';
import { formatDate } from '../../screens/format';
import type { StepAsks } from '../../screens/project-steps';
import { settingHref } from '../../screens/setting-address';
import { PageLink } from '../settings-work/page-link';
import { useStepName } from './use-step-name';

/**
 * One business line's steps, each with what it asks for: how many things its checklist holds and
 * how many papers wait at it, each leading to where that is set. A line nobody has set says that
 * its projects use the standard steps, which are listed all the same.
 */
export function StepsOfLine({
  entityId,
  line: { segment, current },
  asks,
}: {
  entityId: number;
  line: ProjectTemplatesDto['segments'][number];
  /** What each step asks for; null when it could not be read, and the page says so. */
  asks: ((segment: ProjectSegment, stepKey: string) => StepAsks) | null;
}) {
  const t = useTranslations('projectSteps');
  const projects = useTranslations('projects');
  const stepName = useStepName();
  const name = projects(`segments.${segment}`);
  const steps: ProjectStep[] =
    current?.steps ??
    DEFAULT_PROJECT_STEPS.map((key) => ({
      key,
      title: stepName({ key, title: null }),
      requires: [],
    }));
  const rows = steps.map((step, index) => ({ ...step, number: index + 1 }));
  return (
    <Section
      title={name}
      {...(current === null
        ? {}
        : {
            note: t('version', {
              version: current.version,
              date: formatDate(current.publishedAt),
            }),
          })}
      link={
        <PageLink
          href={
            settingHref('/settings/project-steps/edit', {
              company: entityId,
              line: segment,
            }) as Route
          }
          aria-label={t(current === null ? 'setLabel' : 'editLabel', { segment: name })}
        >
          {current === null ? t('set') : t('edit')}
        </PageLink>
      }
    >
      {current === null ? <p className="text-text-muted max-w-form">{t('none')}</p> : null}
      <PlainTable<(typeof rows)[number]>
        caption={t('stepsOf', { segment: name })}
        rows={rows}
        rowKey={(s) => s.key}
        columns={[
          {
            id: 'step',
            header: t('step'),
            primary: true,
            cell: (s) => (
              <span className="flex gap-3">
                <span className="text-text-muted w-4 shrink-0 font-normal tabular-nums">
                  {s.number}
                </span>
                <span className="min-w-0 font-medium break-words">{s.title}</span>
              </span>
            ),
          },
          ...(asks === null
            ? []
            : [
                {
                  id: 'asks',
                  header: t('asks'),
                  cell: (s: (typeof rows)[number]) => (
                    <StepAsksCell
                      entityId={entityId}
                      segment={segment}
                      stepKey={s.key}
                      asks={asks(segment, s.key)}
                    />
                  ),
                },
              ]),
        ]}
      />
    </Section>
  );
}

const link =
  'text-accent-text max-md:min-h-control-phone inline-flex items-center underline-offset-4 hover:underline';

function StepAsksCell({
  entityId,
  segment,
  stepKey,
  asks: { checks, papers },
}: {
  entityId: number;
  segment: ProjectSegment;
  stepKey: string;
  asks: StepAsks;
}) {
  const t = useTranslations('projectSteps');
  return (
    <span className="flex flex-wrap items-center gap-x-4 gap-y-0.5">
      {checks === 0 ? (
        <span className="text-text-muted">{t('noChecklist')}</span>
      ) : (
        <PageLink
          className={link}
          href={
            settingHref('/settings/checklists/edit', {
              company: entityId,
              line: segment,
              step: stepKey,
            }) as Route
          }
        >
          {t('checks', { count: checks })}
        </PageLink>
      )}
      {/* A step of the client's own is on no list of papers, so nothing is said of them. */}
      {papers === undefined ? null : papers === 0 ? (
        <span className="text-text-muted">{t('noPapers')}</span>
      ) : (
        <PageLink
          className={link}
          href={settingHref('/settings/document-requirements', { company: entityId }) as Route}
        >
          {t('papers', { count: papers })}
        </PageLink>
      )}
    </span>
  );
}
