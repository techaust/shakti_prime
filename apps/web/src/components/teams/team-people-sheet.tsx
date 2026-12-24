'use client';

import type { TeamDto, TeamLeadsLeftDto, TeamPeopleDto } from '@shakti/contracts';
import {
  Button,
  EmptyState,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  Skeleton,
  StatusBadge,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { listTeamPeople } from '../../actions/teams';
import { personHref } from '../../screens/user-roles';
import { FailureMessage } from '../screens/failure';
import { useQuery } from '../screens/use-command';

/**
 * The people of one team, each leading to their row in Team members, where the team is changed;
 * and the open leads people who are not in it have left on it, moved from here: such a person may
 * work in another company now, and their row is then not in Team members of this one.
 */
export function TeamPeopleSheet({
  team,
  onMoveLeads,
}: {
  team: TeamDto;
  onMoveLeads: (from: { id: string; displayName: string }) => void;
}) {
  const t = useTranslations('teams.peopleSheet');
  const users = useTranslations('users');
  const roles = useTranslations('roles');
  const { load, pending, failure } = useQuery<TeamPeopleDto>();
  const [read, setRead] = useState<TeamPeopleDto | undefined>();

  const ask = useCallback(() => {
    load(() => listTeamPeople({ teamId: team.id }), setRead);
  }, [load, team.id]);
  useEffect(ask, [ask]);

  return (
    <>
      <SheetHeader>
        <SheetTitle>{t('title', { name: team.name })}</SheetTitle>
        <SheetDescription>{t('intro')}</SheetDescription>
      </SheetHeader>
      {read === undefined ? (
        failure === undefined ? (
          <div aria-busy="true" aria-label={t('loading')} className="flex flex-col gap-3">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : (
          <div className="flex flex-col items-start gap-3">
            <FailureMessage failure={failure} />
            <Button variant="secondary" pending={pending} onClick={ask}>
              {t('retry')}
            </Button>
          </div>
        )
      ) : (
        <>
          {read.people.length === 0 ? (
            <EmptyState message={t('empty')} />
          ) : (
            <ul className="flex flex-col gap-3">
              {read.people.map((p) => (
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
                    <span className="text-text-muted text-body">{roles(p.roleKey)}</span>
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
          <LeadsLeft left={read.leadsLeft} onMoveLeads={onMoveLeads} />
        </>
      )}
    </>
  );
}

/**
 * The open leads of people who are not in the team, with Move all leads for each of them; or that
 * they are not listed, for whoever does not see every lead.
 */
export function LeadsLeft({
  left,
  onMoveLeads,
}: {
  left: readonly TeamLeadsLeftDto[] | null;
  onMoveLeads: (from: { id: string; displayName: string }) => void;
}) {
  const t = useTranslations('teams.peopleSheet');
  if (left === null) return <p className="text-text-muted text-body mt-6">{t('leftNotSeen')}</p>;
  if (left.length === 0) return null;
  return (
    <section aria-labelledby="team-leads-left" className="mt-6 flex flex-col gap-3">
      <h3 id="team-leads-left" className="font-semibold">
        {t('leftHeading')}
      </h3>
      <p className="text-text-muted text-body">{t('leftIntro')}</p>
      <ul className="flex flex-col gap-3">
        {left.map(({ userId, displayName, openLeads }) => {
          const name = displayName ?? t('leftUnnamed');
          return (
            <li
              key={userId ?? 'nobody'}
              className="border-border flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3"
            >
              {userId === null ? (
                <>
                  <span className="min-w-0 text-body">{t('leftNobody', { count: openLeads })}</span>
                  <Button asChild variant="secondary" size="sm">
                    <Link href="/leads">{t('openLeads')}</Link>
                  </Button>
                </>
              ) : (
                <>
                  <span className="flex min-w-0 flex-col">
                    <span className="font-medium break-words">{name}</span>
                    <span className="text-text-muted text-body">
                      {t('leftBy', { count: openLeads })}
                    </span>
                  </span>
                  <Button
                    variant="secondary"
                    size="sm"
                    aria-label={t('moveLeadsOf', { name })}
                    onClick={() => {
                      onMoveLeads({ id: userId, displayName: name });
                    }}
                  >
                    {t('moveLeads')}
                  </Button>
                </>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
