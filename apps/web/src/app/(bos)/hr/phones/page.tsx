import type { PhonePersonDto } from '@shakti/contracts';
import { EmptyState } from '@shakti/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { listPhonePeople } from '../../../../actions/field';
import { PhonePeople } from '../../../../components/hr/phone-people';
import { StaffTabs } from '../../../../components/hr/staff-tabs';
import { GrowList } from '../../../../components/screens/grow-list';
import { ReadFailed } from '../../../../components/screens/read-failed';
import { ListFilters } from '../../../../components/shell/list-filters';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../screens/access';
import { readGrown, searchParam, stepsParam, withQuery } from '../../../../screens/grown-list';
import { firstFailure } from '../../../../screens/result';
import { PHONES_HREF } from '../../../../screens/staff';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('hr-phones'), (await getTranslations('hr.phones'))('title'));
}

/**
 * People › Phones (fu-phone-empty, docs/07-security.md §2, Mobile): the people who have signed in to
 * Shakti Field and their phones, for whoever may sign one out: the Executives, and a General Manager
 * or a Project Manager for the people of their own companies. It shows nothing else of a person's
 * account, which stays with Admin › People.
 */
export default async function PhonesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access, can } = await screenAccess(navRequires('hr-phones'));
  const query = await searchParams;
  const q = searchParam(query.q, 2);
  const steps = stepsParam(query.show);
  const [t, read] = await Promise.all([
    getTranslations('hr.phones'),
    readGrown<PhonePersonDto, { items: PhonePersonDto[]; nextCursor: string | null }>(
      steps,
      (page) => listPhonePeople({ ...page, ...(q === undefined ? {} : { q }) }),
    ),
  ]);
  const failure = firstFailure(read);
  const readsStaff = can('hr.leave.approve', 'team');
  return (
    <Page
      title={t('title')}
      description={t('intro')}
      tabs={
        <StaffTabs
          current="phones"
          settles={can('hr.employee.write', 'all')}
          readsStaff={readsStaff}
          readsPhones
        />
      }
    >
      <ListFilters
        label={t('filters')}
        startsOver={['show']}
        search={{ param: 'q', label: t('search'), least: 2 }}
        filters={[]}
      />
      {failure !== undefined ? (
        <ReadFailed title={t('failed')} failure={failure} />
      ) : read.ok ? (
        <>
          {read.data.items.length === 0 ? (
            <EmptyState message={q === undefined ? t('empty') : t('noMatch')} />
          ) : (
            <PhonePeople
              rows={read.data.items}
              companies={principal.entityIds.length > 1 ? companyNames(access) : undefined}
            />
          )}
          <GrowList
            shown={read.data.items.length}
            steps={steps}
            more={read.data.nextCursor !== null}
            href={withQuery(PHONES_HREF, { q, show: String(steps + 1) })}
          />
        </>
      ) : null}
    </Page>
  );
}
