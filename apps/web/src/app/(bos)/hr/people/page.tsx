import type { StaffMissing, StaffPageDto, StaffRowDto, StaffView } from '@shakti/contracts';
import { Button, EmptyState } from '@shakti/ui';
import { PageTab, PageTabs } from '@shakti/ui/page-tabs';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { listStaff } from '../../../../actions/hr';
import { ListPlace } from '../../../../components/finance/list-place';
import { StaffHere, StaffLeft, StaffMissingList } from '../../../../components/hr/staff';
import { GrowList } from '../../../../components/screens/grow-list';
import { ReadFailed } from '../../../../components/screens/read-failed';
import { ListFilters } from '../../../../components/shell/list-filters';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../screens/access';
import { istDate } from '../../../../screens/attendance';
import { companyParam } from '../../../../screens/customers';
import { formatCount } from '../../../../screens/format';
import { readGrown, stepsParam } from '../../../../screens/grown-list';
import { oneParam } from '../../../../screens/money-company';
import { firstFailure } from '../../../../screens/result';
import {
  newPersonHref,
  STAFF_LACKS,
  staffHref,
  staffPlace,
  staffViews,
} from '../../../../screens/staff';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('hr-people'), (await getTranslations('staff'))('title'));
}

const LISTS = { missing: StaffMissingList, here: StaffHere, left: StaffLeft } as const;

/**
 * Staff (docs/runs/phase7/vs-people.md point 18, PRD HR-01): the people the reader leads, or
 * everybody for HR and the Executive, by name and in three views: what is missing, with the button
 * that settles it, who works here and who has left; of every company, or of one (`?company=`).
 * Row security decides every row.
 */
export default async function StaffPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access, can } = await screenAccess(navRequires('hr-people'));
  const query = await searchParams;
  const settles = can('hr.employee.write', 'all');
  const q = oneParam(query.q)?.slice(0, 80);
  const steps = stepsParam(query.show);
  // Everybody's list, or one company's: the address names one of those the reader works in.
  const names = companyNames(access);
  const ids = principal.entityIds;
  const entityId = companyParam(query.company);
  if (entityId !== undefined && !ids.includes(entityId)) notFound();
  const company = entityId === undefined ? undefined : String(entityId);
  const asked = staffPlace(query, settles, q !== undefined);
  const [t, first] = await Promise.all([
    getTranslations('staff'),
    readStaff({ ...asked, entityId }, q, steps),
  ]);
  const nothingMissing =
    asked.unnamed && asked.view === 'missing' && first.ok && first.data.items.length === 0;
  const view = nothingMissing ? 'here' : asked.view;
  const read = nothingMissing ? await readStaff({ view, entityId }, q, steps) : first;
  const counts = read.ok ? read.data.counts : undefined;
  const missing = counts?.missing;
  const count = { missing: missing?.any, here: counts?.here, left: counts?.left };
  const failure = firstFailure(read);
  const List = LISTS[view];

  return (
    <Page
      title={t('title')}
      primary={
        settles ? (
          <Button asChild>
            <Link href={newPersonHref(company)}>{t('add')}</Link>
          </Button>
        ) : null
      }
      tabs={
        <PageTabs label={t('tabsLabel')}>
          {staffViews(settles).map((name) => (
            <PageTab
              key={name}
              asChild
              current={name === view}
              {...(count[name] === undefined ? {} : { count: formatCount(count[name]) })}
              {...(name === 'missing' && (missing?.any ?? 0) > 0
                ? { urgentText: t('urgent') }
                : {})}
            >
              <Link href={staffHref({ view: name, company, q })} scroll={false}>
                {t(`tabs.${name}`)}
              </Link>
            </PageTab>
          ))}
        </PageTabs>
      }
    >
      <ListFilters
        label={t('filters')}
        startsOver={['show']}
        search={{ param: 'q', label: t('search'), least: 2 }}
        filters={[
          ...(view === 'missing' && missing !== undefined
            ? [
                {
                  param: 'lacks',
                  label: t('lacks.label'),
                  all: t('lacks.all'),
                  options: STAFF_LACKS.map((lack) => ({
                    value: lack,
                    label: t(`lacks.${lack}`, { count: missing[lack] }),
                  })),
                },
              ]
            : []),
          ...(ids.length > 1
            ? [
                {
                  param: 'company',
                  label: t('company'),
                  all: t('allCompanies'),
                  options: ids.map((id) => ({ value: String(id), label: names[id] ?? String(id) })),
                },
              ]
            : []),
        ]}
      />
      {failure !== undefined ? (
        <ReadFailed title={t('failed')} failure={failure} />
      ) : read.ok ? (
        <ListPlace label={t(`caption.${view}`)}>
          {read.data.items.length === 0 ? (
            <EmptyState
              title={t(q === undefined ? `empty.${view}Title` : 'empty.foundTitle')}
              message={t(q === undefined ? `empty.${view}Note` : 'empty.foundNote')}
            />
          ) : (
            <List
              rows={read.data.items}
              companies={ids.length > 1 ? names : undefined}
              today={istDate(new Date().toISOString())}
            />
          )}
          <GrowList
            shown={read.data.items.length}
            steps={steps}
            more={read.data.nextCursor !== null}
            href={staffHref({ view, lacks: asked.lacks, company, q, show: String(steps + 1) })}
          />
        </ListPlace>
      ) : null}
    </Page>
  );
}

/** One view of the staff list, as long as the address asks for, with every view's count. */
const readStaff = (
  {
    view,
    lacks,
    entityId,
  }: { view: StaffView; lacks?: StaffMissing | undefined; entityId: number | undefined },
  q: string | undefined,
  steps: number,
) =>
  readGrown<
    StaffRowDto,
    { items: StaffRowDto[]; nextCursor: string | null; counts: StaffPageDto['counts'] }
  >(steps, async (page) => {
    const answer = await listStaff({
      view,
      ...(lacks === undefined ? {} : { lacks }),
      ...(entityId === undefined ? {} : { entityId }),
      ...(q === undefined ? {} : { q }),
      ...page,
    });
    if (!answer.ok) return answer;
    const { counts, rows, nextCursor } = answer.data;
    return { ok: true, data: { items: rows, nextCursor, counts } };
  });
