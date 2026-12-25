import { Button } from '@shakti/ui';
import { Section } from '@shakti/ui/section';
import { TodoList } from '@shakti/ui/todo-list';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { cache } from 'react';
import { homeWaitingList } from '../../actions/home-day';
import {
  homeListHref,
  listBlocks,
  waitingLines,
  type HomeList,
  type HomeReach,
} from '../../screens/home-waiting';
import { firstFailure } from '../../screens/result';
import { FailedPart } from './home-part';
import { readNow } from './reads';
import { WaitingRecord } from './waiting';

// Home's own list of one kind (docs/runs/phase7/vs-home.md point 5): the rows of the very read that
// counted them, a page at a time in each company, until the area's own list can show just these.

/**
 * The companies' first pages, or one company's page after a cursor; no company at all when the
 * list is of no role of the person's. The page makes one `list` and hands the same to both parts.
 */
const readList = cache(async ({ kind, entityIds, cursor, personId }: HomeList) => {
  const answers = await Promise.all(
    entityIds.map((entityId) =>
      homeWaitingList({
        kind,
        entityId,
        ...(cursor === undefined ? {} : { cursor }),
        ...(personId === undefined ? {} : { personId }),
      }),
    ),
  );
  if (answers.every((a) => !a.ok && a.error === 'forbidden')) {
    return { ok: true as const, theirs: false, data: [] };
  }
  // A company where the person may not see the kind has no part in the list.
  const seen = answers.filter((a) => a.ok || a.error !== 'forbidden');
  const failure = firstFailure(...seen);
  return failure === undefined
    ? { ok: true as const, theirs: true, data: seen.flatMap((a) => (a.ok ? [a.data] : [])) }
    : { ok: false as const, failure };
});

type Say = (key: string, values?: Record<string, string | number>) => string;

/** The count in words, the same sentence the line on Home has. */
export async function ListTitle({ list: asked }: { list: HomeList }) {
  const say = (await getTranslations('home.waiting')) as unknown as Say;
  const t = await getTranslations('home.list');
  const list = await readList(asked);
  const count = waitingLines(list.ok ? list.data : [])[0]?.count ?? 0;
  return count === 0 ? t('title') : say(`kind.${asked.kind}.many`, { count });
}

export async function WaitingRecords({
  list: asked,
  reach,
  companies,
}: {
  list: HomeList;
  reach: HomeReach;
  companies: Record<number, string>;
}) {
  const { kind, cursor, personId } = asked;
  const [list, now] = await Promise.all([readList(asked), readNow()]);
  if (!list.ok) return <FailedPart part="list" failure={list.failure} />;
  const t = await getTranslations('home.list');
  if (!list.theirs) return <p className="text-text-muted">{t('notYours')}</p>;
  const parts = listBlocks(list.data);
  if (parts.length === 0) return <p className="text-text-muted">{t('none')}</p>;
  const label = await getTranslations('home.waiting');
  return parts.map((part) => {
    const { entityId } = part;
    const company = entityId === null ? t('group') : (companies[entityId] ?? '');
    const rows = (
      <TodoList label={company === '' ? label('label') : company}>
        {part.rows.map((row) => (
          <WaitingRecord
            key={row.id}
            kind={kind}
            row={row}
            time={part.time}
            reach={reach}
            now={now}
          />
        ))}
      </TodoList>
    );
    const pages =
      entityId === null || (part.next === null && cursor === undefined) ? null : (
        <div className="flex flex-wrap gap-2">
          {cursor === undefined ? null : (
            <Button asChild size="sm" variant="secondary">
              <Link href={homeListHref(kind, { entityId, personId })}>{t('first')}</Link>
            </Button>
          )}
          {part.next === null ? null : (
            <Button asChild size="sm" variant="secondary">
              <Link href={homeListHref(kind, { entityId, personId, cursor: part.next })}>
                {t('next', { count: 50 })}
              </Link>
            </Button>
          )}
        </div>
      );
    return parts.length > 1 ? (
      <Section key={entityId} title={t('company', { company, count: part.count })}>
        {rows}
        {pages}
      </Section>
    ) : (
      <div key={entityId} className="flex flex-col gap-3">
        {rows}
        {pages}
      </div>
    );
  });
}
