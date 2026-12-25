'use client';

import type { ProjectBoardInput, ProjectBoardRowDto } from '@shakti/contracts';
import { WaitsIcon } from '@shakti/ui/icons';
import { TodoItem, TodoList } from '@shakti/ui/todo-list';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { loadProjectBoard } from '../../actions/project-board';
import { projectHref } from '../../screens/projects';
import { LoadMore } from './load-more';
import { useProjectName } from './project-name';
import { ResumeProject } from './resume-project';
import { useMoreRows } from './use-more-rows';
import { useWaitingWords } from './use-waiting-words';

/** Under Going on, the projects on hold: each with its reason and, for a manager, Resume. */
export function HeldList({
  first,
  cursor,
  read,
  companies,
}: {
  first: readonly ProjectBoardRowDto[];
  cursor: string | null;
  read: ProjectBoardInput;
  companies: Readonly<Record<number, string>> | undefined;
}) {
  const t = useTranslations('projects');
  const button = useTranslations('projects.waiting.button');
  const nameOf = useProjectName();
  const words = useWaitingWords();
  const list = useMoreRows({ rows: first, cursor }, async (after) => {
    const page = await loadProjectBoard({ ...read, view: 'held', cursor: after });
    return page.ok
      ? { ok: true, data: { rows: page.data.rows, cursor: page.data.nextCursor } }
      : page;
  });
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <TodoList label={t('onHold.label')}>
        {list.rows.map((row) => {
          const name = nameOf(row);
          const about = [
            row.projectNo,
            t(`segments.${row.segment}`),
            ...(companies === undefined ? [] : [companies[row.entityId] ?? '']),
          ].join(', ');
          return (
            <TodoItem
              key={row.id}
              icon={<WaitsIcon />}
              title={
                <Link
                  href={projectHref(row.entityId, row.id, { from: 'going' })}
                  className="hover:underline max-md:-my-3 max-md:inline-block max-md:py-3"
                >
                  {name}
                </Link>
              }
              detail={
                row.waiting.reason === null
                  ? about
                  : t('onHold.about', { about, reason: row.waiting.reason })
              }
              action={
                row.waiting.action === 'resume' ? (
                  <ResumeProject
                    size="sm"
                    variant="secondary"
                    label={button('named', { action: button('resume'), name })}
                    project={{
                      entityId: row.entityId,
                      id: row.id,
                      name,
                      step: words.placeName(row) ?? t('list.stepsDone'),
                    }}
                  />
                ) : undefined
              }
            />
          );
        })}
      </TodoList>
      <LoadMore list={list} />
    </div>
  );
}
