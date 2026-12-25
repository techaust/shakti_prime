import type { ProjectBoardRowDto, ProjectLaneDto } from '@shakti/contracts';
import { OpenIcon } from '@shakti/ui/icons';
import { Section } from '@shakti/ui/section';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { formatCount } from '../../screens/format-count';
import { laneHref } from '../../screens/project-list';
import { projectHref } from '../../screens/projects';
import { useProjectName } from './project-name';
import { useWaitingWords } from './use-waiting-words';

type Query = Readonly<Record<string, string | string[] | undefined>>;

/**
 * By step: the rooftops under PM Surya Ghar by their ten stages, and the pumps and other projects
 * by their steps, each with how many projects stand there, how many are late and the first of them
 * by name (docs/runs/phase7/vs-projects.md, point 5). A lane opens the list of its projects;
 * nothing is dragged, since a project moves only by its own actions.
 */
export function Lanes({
  lanes,
  first,
  query,
}: {
  lanes: readonly ProjectLaneDto[];
  /** The first projects of each lane, the latest first. */
  first: readonly ProjectBoardRowDto[];
  /** The address, whose filters the opened list keeps. */
  query: Query;
}) {
  const t = useTranslations('projects.lanes');
  return (
    // The columns follow the width the lanes have, in the reader's own text size.
    <div className="@container">
      <div className="grid grid-cols-1 items-start gap-x-10 gap-y-8 @4xl:grid-cols-2">
        {(['surya_ghar', 'standard'] as const).map((flow) => {
          const own = lanes.filter((lane) => lane.flow === flow);
          return (
            <Section
              key={flow}
              title={t(flow === 'surya_ghar' ? 'rooftops' : 'others')}
              note={t('count', { count: own.reduce((sum, lane) => sum + lane.count, 0) })}
            >
              {own.length === 0 ? (
                <p className="text-text-muted">{t('none')}</p>
              ) : (
                <ol className="@container flex flex-col">
                  {own.map((lane) => (
                    <Lane
                      key={lane.key ?? ''}
                      lane={lane}
                      first={first.filter((row) => row.flow === flow && row.step.key === lane.key)}
                      query={query}
                    />
                  ))}
                </ol>
              )}
            </Section>
          );
        })}
      </div>
    </div>
  );
}

function Lane({
  lane,
  first,
  query,
}: {
  lane: ProjectLaneDto;
  first: readonly ProjectBoardRowDto[];
  query: Query;
}) {
  const t = useTranslations('projects.lanes');
  const list = useTranslations('projects.list');
  const { placeName } = useWaitingWords();
  const nameOf = useProjectName();
  const name =
    placeName({ flow: lane.flow, step: { ...lane, number: 0, total: 0 } }) ??
    list(lane.flow === 'surya_ghar' ? 'stepsNotStarted' : 'stepsDone');
  const row =
    'border-border grid border-b py-2 @sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-x-3';
  const head = 'flex min-h-row max-md:min-h-control-phone items-center justify-between gap-3';
  const count = <span className="font-semibold tabular-nums">{formatCount(lane.count)}</span>;
  if (lane.count === 0) {
    return (
      <li className={row}>
        <span className={`${head} text-text-muted`}>
          <span className="min-w-0 break-words">{name}</span>
          {count}
        </span>
      </li>
    );
  }
  const more = lane.count - first.length;
  return (
    <li className={row}>
      <Link
        href={laneHref(lane, query)}
        className={`${head} hover:bg-surface-2 self-start rounded-sm`}
      >
        <span className="min-w-0 break-words">
          {name}
          {lane.late === 0 ? null : (
            <span className="text-danger text-body-dense block font-medium">
              {t('late', { count: lane.late })}
            </span>
          )}
        </span>
        {count}
      </Link>
      <ul className="flex min-w-0 flex-col gap-1.5">
        {first.map((project) => (
          <li key={project.id}>
            <Link
              href={projectHref(project.entityId, project.id, { from: 'steps' })}
              className={`min-h-row max-md:min-h-control-phone flex items-center justify-between gap-3 rounded-md px-2.5 py-1.5 hover:underline ${
                project.late ? 'bg-danger-soft' : 'bg-surface-2'
              }`}
            >
              <span className="min-w-0 break-words">{nameOf(project)}</span>
              <span
                className={`text-body-dense shrink-0 ${project.late ? 'text-danger' : 'text-text-muted'}`}
                data-dynamic
              >
                {project.daysWaited === 0
                  ? list('today')
                  : t(project.late ? 'daysLate' : 'days', { count: project.daysWaited })}
              </span>
            </Link>
          </li>
        ))}
        {more > 0 ? (
          <li>
            <Link
              href={laneHref(lane, query)}
              className="text-accent-text min-h-row max-md:min-h-control-phone flex items-center gap-1 px-2.5 hover:underline"
            >
              {t('more', { count: more, step: name })}
              <OpenIcon aria-hidden className="size-4 shrink-0" />
            </Link>
          </li>
        ) : null}
      </ul>
    </li>
  );
}
