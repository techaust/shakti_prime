import { Button } from '@shakti/ui';
import { Section } from '@shakti/ui/section';
import { TodoList } from '@shakti/ui/todo-list';
import type { HomeWaitingKind } from '@shakti/contracts';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { cache } from 'react';
import { homeWaitingList } from '../../actions/home-day';
import { sessionSectionEntities } from '../../actions/support';
import { DAY_SECTIONS } from '../../screens/home';
import { homeListHref, type HomeReach } from '../../screens/home-waiting';
import { firstFailure } from '../../screens/result';
import { FailedPart } from './home-part';
import { readNow } from './reads';
import { WaitingRecord } from './waiting';

// Home's own list of one kind (docs/runs/phase7/vs-home.md point 5): the rows of the very read that
// counted them, a page at a time in each company, until the area's own list can show just these.

/** The companies' first pages, or one company's page after a cursor. */
const readList = cache(async (kind: HomeWaitingKind, only: number | undefined, cursor?: string) => {
  const entityIds = only === undefined ? await sessionSectionEntities(...DAY_SECTIONS) : [only];
  const answers = await Promise.all(
    entityIds.map((entityId) =>
      homeWaitingList({ kind, entityId, ...(cursor === undefined ? {} : { cursor }) }),
    ),
  );
  // A company where the person may not see the kind has no part in the list.
  const seen = answers.filter((a) => a.ok || a.error !== 'forbidden');
  const failure = firstFailure(...(seen.length === 0 ? answers : seen));
  return failure === undefined
    ? { ok: true as const, data: seen.flatMap((a) => (a.ok ? [a.data] : [])) }
    : { ok: false as const, failure };
});

interface ListProps {
  kind: HomeWaitingKind;
  entityId: number | undefined;
  cursor: string | undefined;
}

type Say = (key: string, values?: Record<string, string | number>) => string;

/** The count in words, the same sentence the line on Home has. */
export async function ListTitle({ kind, entityId, cursor }: ListProps) {
  const say = (await getTranslations('home.waiting')) as unknown as Say;
  const t = await getTranslations('home.list');
  const list = await readList(kind, entityId, cursor);
  const count = list.ok ? list.data.reduce((n, p) => n + p.count, 0) : 0;
  return count === 0 ? t('title') : say(`kind.${kind}.many`, { count });
}

export async function WaitingRecords({
  kind,
  entityId,
  cursor,
  reach,
  companies,
}: ListProps & { reach: HomeReach; companies: Record<number, string> }) {
  const [list, now] = await Promise.all([readList(kind, entityId, cursor), readNow()]);
  if (!list.ok) return <FailedPart part="list" failure={list.failure} />;
  const t = await getTranslations('home.list');
  const parts = list.data.filter((p) => p.count > 0);
  if (parts.length === 0) return <p className="text-text-muted">{t('none')}</p>;
  const label = await getTranslations('home.waiting');
  return parts.map((part) => {
    const rows = (
      <TodoList label={companies[part.entityId] ?? label('label')}>
        {part.rows.map((row) => (
          <WaitingRecord
            key={row.id}
            kind={kind}
            row={{ ...row, entityId: part.entityId }}
            time={part.time}
            reach={reach}
            now={now}
          />
        ))}
      </TodoList>
    );
    const pages =
      part.next === null && cursor === undefined ? null : (
        <div className="flex flex-wrap gap-2">
          {cursor === undefined ? null : (
            <Button asChild size="sm" variant="secondary">
              <Link href={homeListHref(kind, { entityId: part.entityId })}>{t('first')}</Link>
            </Button>
          )}
          {part.next === null ? null : (
            <Button asChild size="sm" variant="secondary">
              <Link href={homeListHref(kind, { entityId: part.entityId, cursor: part.next })}>
                {t('next', { count: 50 })}
              </Link>
            </Button>
          )}
        </div>
      );
    return parts.length > 1 ? (
      <Section
        key={part.entityId}
        title={t('company', { company: companies[part.entityId] ?? '', count: part.count })}
      >
        {rows}
        {pages}
      </Section>
    ) : (
      <div key={part.entityId} className="flex flex-col gap-3">
        {rows}
        {pages}
      </div>
    );
  });
}
