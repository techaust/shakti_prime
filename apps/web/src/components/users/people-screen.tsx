import type { PeopleView, UserCountsDto, UserPageDto } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { AddIcon, NotYoursIcon } from '@shakti/ui/icons';
import { PageTab, PageTabs } from '@shakti/ui/page-tabs';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { ReactNode } from 'react';
import type { PageCompany } from '../../screens/company-page';
import { PEOPLE_TABS, peopleHref, type PeopleFilters } from '../../screens/people';
import { ClosedLastNight, LeftSignIns } from '../leaving/leaving-lists';
import { ListFilters } from '../shell/list-filters';
import { Page } from '../shell/page';
import { PeopleTable } from './people-table';

/** What the list's page says and offers whatever is in it. */
function Frame({
  canOpenRoles,
  tabs,
  children,
}: {
  canOpenRoles: boolean;
  tabs?: ReactNode;
  children: ReactNode;
}) {
  const t = useTranslations('users');
  return (
    <Page
      title={t('title')}
      description={t('intro')}
      width="detail"
      primary={
        <Button asChild>
          <Link href="/admin/users?invite=1">
            <AddIcon aria-hidden />
            {t('invite')}
          </Link>
        </Button>
      }
      secondary={
        canOpenRoles ? (
          <Button variant="secondary" asChild>
            <Link href="/admin/roles">
              <NotYoursIcon aria-hidden />
              {t('rolesPage')}
            </Link>
          </Button>
        ) : undefined
      }
      tabs={tabs}
    >
      {children}
    </Page>
  );
}

export { Frame as PeopleFrame };

/**
 * Admin › People: everyone who can sign in to the companies being viewed, in views that open on who
 * needs somebody: first whoever left and can still sign in, and whose sign-in the night closed, in
 * the words of Home, then whoever lacks something. The views, the filters and what is typed are in the address, so the way back
 * from a person finds the list as it was.
 */
export function PeopleScreen({
  view,
  chosen,
  filters,
  counts,
  initial,
  selfId,
  companies,
  companyNames,
  roles,
  teamNames,
  canOpenRoles,
  canPutBack,
  notice,
}: {
  view: PeopleView;
  /** The view is the address's, not the one the page opened on by itself. */
  chosen: boolean;
  filters: PeopleFilters;
  counts: UserCountsDto;
  initial: UserPageDto;
  selfId: string;
  companies: readonly PageCompany[];
  companyNames: Record<number, string>;
  roles: readonly { value: string; label: string }[];
  teamNames: Record<string, string>;
  canOpenRoles: boolean;
  /** `hr.employee.write`: whoever the night closed is put back on the staff list. */
  canPutBack: boolean;
  /** Said over the list, as when the person of an old link is not to be found. */
  notice?: string | undefined;
}) {
  const t = useTranslations('users');
  const filtered = Object.keys(filters).length > 0;
  const { leftSignIns, nightClosed } = counts;
  const named = view === 'needs_you' && leftSignIns.people.length + nightClosed.length > 0;
  return (
    <Frame
      canOpenRoles={canOpenRoles}
      tabs={
        <PageTabs label={t('views.label')}>
          {(Object.keys(PEOPLE_TABS) as PeopleView[]).map((tab) => {
            const count = counts[PEOPLE_TABS[tab]];
            return (
              <PageTab
                key={tab}
                current={tab === view}
                count={count}
                {...(tab === 'needs_you' && count > 0
                  ? { urgentText: t('views.urgent', { count }) }
                  : {})}
                asChild
              >
                <Link href={peopleHref(tab, filters)}>{t(`views.${tab}`)}</Link>
              </PageTab>
            );
          })}
        </PageTabs>
      }
    >
      {notice === undefined ? null : <p role="status">{notice}</p>}
      <ListFilters
        label={t('filters.label')}
        search={{ param: 'q', label: t('filters.search'), least: 1 }}
        filters={[
          ...(companies.length > 1
            ? [
                {
                  param: 'company',
                  label: t('filters.company'),
                  all: t('filters.anyCompany'),
                  options: companies.map((c) => ({ value: String(c.id), label: c.name })),
                },
              ]
            : []),
          { param: 'role', label: t('filters.role'), all: t('filters.anyRole'), options: roles },
        ]}
      />
      {!chosen && counts.needsYou === 0 && notice === undefined && !filtered ? (
        <p className="text-text-muted">{t('nobodyNeeds')}</p>
      ) : null}
      {named ? (
        <>
          <LeftSignIns left={leftSignIns} companies={companyNames} selfId={selfId} />
          <ClosedLastNight
            closed={nightClosed}
            companies={companyNames}
            canPutBack={canPutBack}
            canOpen
          />
        </>
      ) : null}
      <PeopleTable
        // Another view or filter is another list: what Load more added to the last goes with it.
        key={JSON.stringify([view, filters])}
        view={view}
        filters={filters}
        initial={initial}
        selfId={selfId}
        companyNames={companyNames}
        teamNames={teamNames}
        // Whoever is named above is somebody who needs you.
        saysNobody={!named}
      />
    </Frame>
  );
}
