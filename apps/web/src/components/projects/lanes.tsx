import type { ProjectLaneDto } from '@shakti/contracts';
import { OpenIcon } from '@shakti/ui/icons';
import { Section } from '@shakti/ui/section';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { formatCount } from '../../screens/format';
import { laneHref } from '../../screens/project-list';
import { useWaitingWords } from './use-waiting-words';

/**
 * By step: the rooftops under PM Surya Ghar by their ten stages, and the pumps and other projects
 * by their steps, each with how many projects stand there and how many are late
 * (docs/runs/phase7/vs-projects.md, point 5). A lane opens the list of its projects; nothing is
 * dragged, since a project moves only by its own actions.
 */
export function Lanes({
  lanes,
  query,
}: {
  lanes: readonly ProjectLaneDto[];
  /** The address, whose filters the opened list keeps. */
  query: Readonly<Record<string, string | string[] | undefined>>;
}) {
  const t = useTranslations('projects.lanes');
  const of = (flow: ProjectLaneDto['flow']) => lanes.filter((lane) => lane.flow === flow);
  return (
    <div className="grid grid-cols-1 items-start gap-x-10 gap-y-8 lg:grid-cols-2">
      {(['surya_ghar', 'standard'] as const).map((flow) => {
        const own = of(flow);
        const total = own.reduce((sum, lane) => sum + lane.count, 0);
        return (
          <Section
            key={flow}
            title={t(flow === 'surya_ghar' ? 'rooftops' : 'others')}
            note={t('count', { count: total })}
          >
            {own.length === 0 ? (
              <p className="text-text-muted">{t('none')}</p>
            ) : (
              <ol className="flex flex-col">
                {own.map((lane) => (
                  <Lane key={lane.key ?? ''} lane={lane} query={query} />
                ))}
              </ol>
            )}
          </Section>
        );
      })}
    </div>
  );
}

function Lane({
  lane,
  query,
}: {
  lane: ProjectLaneDto;
  query: Readonly<Record<string, string | string[] | undefined>>;
}) {
  const t = useTranslations('projects.lanes');
  const list = useTranslations('projects.list');
  const { placeName } = useWaitingWords();
  const name =
    placeName({ flow: lane.flow, step: { ...lane, number: 0, total: 0 } }) ??
    list(lane.flow === 'surya_ghar' ? 'stepsNotStarted' : 'stepsDone');
  const line = (end: ReactNode) => (
    <>
      <span className="min-w-0 flex-1 basis-32 break-words">{name}</span>
      {lane.late === 0 ? null : (
        <span className="text-danger text-body-dense font-medium">
          {t('late', { count: lane.late })}
        </span>
      )}
      <span className="min-w-8 text-right font-semibold tabular-nums">
        {formatCount(lane.count)}
      </span>
      {end}
    </>
  );
  const look =
    'flex min-h-row max-md:min-h-control-phone flex-wrap items-center gap-x-3 gap-y-1 py-2';
  return (
    <li className="border-border border-b last:border-b-0">
      {lane.count === 0 ? (
        <span className={`${look} text-text-muted`}>
          {line(<span aria-hidden className="size-4 shrink-0" />)}
        </span>
      ) : (
        <Link href={laneHref(lane, query)} className={`${look} hover:bg-surface-2 rounded-sm`}>
          {line(<OpenIcon aria-hidden className="text-text-muted size-4 shrink-0" />)}
        </Link>
      )}
    </li>
  );
}
