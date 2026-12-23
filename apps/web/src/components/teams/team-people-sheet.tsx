'use client';

import type { TeamDto, TeamPersonDto } from '@shakti/contracts';
import {
  EmptyState,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  Skeleton,
  StatusBadge,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { listTeamPeople } from '../../actions/teams';
import { personHref } from '../../screens/user-roles';
import { FailureMessage } from '../screens/failure';
import { useQuery } from '../screens/use-command';

/** The people of one team, each leading to their row in Team members, where the team is changed. */
export function TeamPeopleSheet({ team }: { team: TeamDto }) {
  const t = useTranslations('teams.peopleSheet');
  const users = useTranslations('users');
  const roles = useTranslations('roles');
  const { load, failure } = useQuery<TeamPersonDto[]>();
  const [people, setPeople] = useState<TeamPersonDto[] | undefined>();

  useEffect(() => {
    load(() => listTeamPeople({ teamId: team.id }), setPeople);
  }, [load, team.id]);

  return (
    <>
      <SheetHeader>
        <SheetTitle>{t('title', { name: team.name })}</SheetTitle>
        <SheetDescription>{t('intro')}</SheetDescription>
      </SheetHeader>
      <FailureMessage failure={failure} />
      {people === undefined ? (
        failure === undefined ? (
          <div aria-busy="true" aria-label={t('loading')} className="flex flex-col gap-3">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : null
      ) : people.length === 0 ? (
        <EmptyState message={t('empty')} />
      ) : (
        <ul className="flex flex-col gap-3">
          {people.map((p) => (
            <li
              key={p.userId}
              className="border-border flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3"
            >
              <span className="flex min-w-0 flex-col">
                <Link
                  href={personHref(p.userId)}
                  className="text-accent-text font-medium break-words hover:underline"
                >
                  {p.displayName}
                </Link>
                <span className="text-text-muted text-sm">{roles(p.roleKey)}</span>
              </span>
              {p.status === 'active' ? null : (
                <StatusBadge tone={p.status === 'invited' ? 'info' : 'warning'}>
                  {users(`status.${p.status}`)}
                </StatusBadge>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
