'use client';

import type { PeopleView, PersonNeed, PersonRowDto, UserPageDto } from '@shakti/contracts';
import { Button, EmptyState, type StatusTone } from '@shakti/ui';
import { PlainTable } from '@shakti/ui/plain-table';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState } from 'react';
import { listUsers } from '../../actions/admin';
import { formatDate } from '../../screens/format';
import { WrappingBadge } from '../screens/wrapping-badge';
import { rolesHeld, type PeopleFilters } from '../../screens/people';
import { personHref, rolesHref, shownStatus } from '../../screens/user-roles';
import { DateTime, momentValues } from '../date-time';
import { FailureMessage } from '../screens/failure';
import { useQuery } from '../screens/use-command';

const PAGE_SIZE = 50;

export const PERSON_STATUS_TONE: Record<PersonRowDto['status'], StatusTone> = {
  invited: 'info',
  active: 'neutral',
  suspended: 'warning',
  offboarded: 'neutral',
};

/** The pages added under the first, of the reading they were added to. */
interface Added {
  to: UserPageDto;
  rows: PersonRowDto[];
  nextCursor: string | null;
}
const nothingAdded = (to: UserPageDto): Added => ({ to, rows: [], nextCursor: to.nextCursor });

/** A page of a view of the people, with the rest a page at a time; a row opens the person. */
export function PeopleTable({
  view,
  filters,
  initial,
  selfId,
  companyNames,
  teamNames,
  saysNobody = true,
}: {
  view: PeopleView;
  filters: PeopleFilters;
  initial: UserPageDto;
  selfId: string;
  companyNames: Record<number, string>;
  teamNames: Record<string, string>;
  /** False where the page names people above the list, which then says nothing when it is empty. */
  saysNobody?: boolean;
}) {
  const t = useTranslations('users');
  const common = useTranslations('common');
  // What Load more added is of the page it was added to: read again after a change, by an act above
  // the list or on a person's page, the list starts again, and no row says what is no longer so.
  const [added, setAdded] = useState<Added>(() => nothingAdded(initial));
  const { rows: more, nextCursor } = added.to === initial ? added : nothingAdded(initial);
  const { load, pending, failure } = useQuery<UserPageDto>();
  const rows = [...initial.items, ...more];

  if (rows.length === 0) {
    if (!saysNobody) return null;
    const filtered = Object.keys(filters).length > 0;
    return <EmptyState message={t(`none.${filtered ? 'filtered' : view}`)} />;
  }
  return (
    <div className="flex flex-col gap-4">
      <PlainTable
        caption={t('caption')}
        rows={rows}
        rowKey={(person) => person.id}
        columns={[
          {
            id: 'person',
            header: t('columns.person'),
            primary: true,
            cell: (person) => (
              <>
                <Link
                  href={personHref(person.id)}
                  className="font-semibold underline-offset-4 hover:underline"
                >
                  {person.id === selfId
                    ? t('you', { name: person.displayName })
                    : person.displayName}
                </Link>
                <RolesInWords person={person} companyNames={companyNames} teamNames={teamNames} />
              </>
            ),
          },
          {
            id: 'about',
            header: t('columns.about'),
            phonePlace: 'own',
            phoneLabel: null,
            cell: (person) => <About person={person} companyNames={companyNames} />,
          },
          {
            id: 'lastHere',
            header: t('columns.lastHere'),
            align: 'end',
            numeric: true,
            cell: (person) =>
              person.lastLoginAt === null ? t('notYet') : <DateTime value={person.lastLoginAt} />,
          },
        ]}
      />
      <FailureMessage failure={failure} />
      {nextCursor === null ? null : (
        <Button
          variant="secondary"
          className="self-center"
          pending={pending}
          onClick={() => {
            load(
              () => listUsers({ limit: PAGE_SIZE, view, ...filters, cursor: nextCursor }),
              (page) => {
                setAdded({
                  to: initial,
                  rows: [
                    ...more,
                    ...page.items.filter((p) => !rows.some((row) => row.id === p.id)),
                  ],
                  nextCursor: page.nextCursor,
                });
              },
            );
          }}
        >
          {common('loadMore')}
        </Button>
      )}
    </div>
  );
}

/** Each role with the companies it is held in, and the team there. */
function RolesInWords({
  person,
  companyNames,
  teamNames,
}: {
  person: PersonRowDto;
  companyNames: Record<number, string>;
  teamNames: Record<string, string>;
}) {
  const t = useTranslations('users');
  const roles = useTranslations('roles');
  return (
    <span className="text-text-muted text-body-dense block font-normal">
      {rolesHeld(person.entityRoles).map(({ roleKey, places }) => (
        <span key={roleKey} className="block">
          {t('rolePlaces', {
            role: roles(roleKey),
            places: places
              .map(({ entityId, teamId }) => {
                const company = companyNames[entityId] ?? '';
                const team = teamId === null ? undefined : teamNames[teamId];
                return team === undefined ? company : t('placeTeam', { company, team });
              })
              .join(', '),
          })}
        </span>
      ))}
    </span>
  );
}

/** What somebody is asked to look at about a person, or how they stand when that is nothing. */
function About({
  person,
  companyNames,
}: {
  person: PersonRowDto;
  companyNames: Record<number, string>;
}) {
  const t = useTranslations('users');
  // An invitation says so itself, and a suspension is why open leads are left.
  const said = person.needs.some(
    (need) => need.kind === 'never_signed_in' || need.kind === 'leaves_open_leads',
  );
  const gaps = person.needs.filter((need) => need.kind === 'needs_team');
  const status = shownStatus(person);
  return (
    <span className="flex flex-col items-start gap-1.5">
      {person.needs.map((need) =>
        need.kind === 'needs_team' ? null : <Need key={need.kind} need={need} person={person} />,
      )}
      {gaps.length === 0 ? null : (
        <NeedsTeam person={person} gaps={gaps} companyNames={companyNames} />
      )}
      {said || (person.status === 'active' && person.needs.length > 0) ? null : (
        <WrappingBadge tone={PERSON_STATUS_TONE[status]}>{t(`status.${status}`)}</WrappingBadge>
      )}
    </span>
  );
}

const DETAIL = 'text-text-muted text-body-dense block';

function Need({
  need,
  person,
}: {
  need: Exclude<PersonNeed, { kind: 'needs_team' }>;
  person: PersonRowDto;
}) {
  const t = useTranslations('users');
  const status = shownStatus(person);
  switch (need.kind) {
    case 'sign_in_refused':
      return (
        <span>
          <WrappingBadge tone="danger">{t('need.sign_in_refused')}</WrappingBadge>
          <span className={DETAIL}>
            {t.rich('need.sign_in_refusedDetail', momentValues(need.at))}
          </span>
        </span>
      );
    case 'leaves_open_leads':
      return (
        <span>
          <WrappingBadge tone={PERSON_STATUS_TONE[status]}>{t(`status.${status}`)}</WrappingBadge>
          <span className={DETAIL}>
            {t(person.status === 'active' ? 'need.leads_elsewhere' : 'need.leaves_open_leads', {
              count: need.leads,
            })}
          </span>
        </span>
      );
    case 'never_signed_in':
      return (
        <span>
          <WrappingBadge tone="info">
            {t('need.never_signed_in', { date: formatDate(need.since) })}
          </WrappingBadge>
          <span className={DETAIL}>{t('need.never_signed_inDetail')}</span>
        </span>
      );
  }
}

/** Where they need a team and why, with the one way to give them one. */
function NeedsTeam({
  person,
  gaps,
  companyNames,
}: {
  person: PersonRowDto;
  gaps: readonly Extract<PersonNeed, { kind: 'needs_team' }>[];
  companyNames: Record<number, string>;
}) {
  const t = useTranslations('users');
  return (
    <span>
      <WrappingBadge tone="warning">{t('need.needs_team')}</WrappingBadge>
      {gaps.map((need) => (
        <span key={need.entityId} className={DETAIL}>
          {t(`need.needs_teamDetail.${need.gap}`, { company: companyNames[need.entityId] ?? '' })}
        </span>
      ))}
      {person.canChangeAccess ? (
        <Link
          href={rolesHref(person.id)}
          aria-label={t('need.chooseTeamFor', { name: person.displayName })}
          className="text-accent-text text-body-dense max-md:min-h-control-phone inline-flex items-center font-medium underline-offset-4 hover:underline"
        >
          {t('need.chooseTeam')}
        </Link>
      ) : null}
    </span>
  );
}
