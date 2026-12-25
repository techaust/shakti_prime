'use client';

import type { TeamOptionsDto } from '@shakti/contracts';
import { useEffect, useState } from 'react';
import { listTeamOptions } from '../../actions/teams';
import type { RoleChoices } from '../../screens/user-roles';
import { useQuery, type CommandFailure } from '../screens/use-command';

/** How many companies the form gives another role or team than it opened with. */
export function changedRoles(before: RoleChoices, now: RoleChoices): number {
  return Object.keys(now)
    .map(Number)
    .filter(
      (id) => now[id]?.roleKey !== before[id]?.roleKey || now[id]?.teamId !== before[id]?.teamId,
    ).length;
}

/** The row of `entityRoles` a failure is about (`entityRoles.1`), when it names one. */
export function failedRow(failure: CommandFailure | undefined): number | undefined {
  const row = /^entityRoles\.(\d+)/.exec(failure?.field ?? '')?.[1];
  return row === undefined ? undefined : Number(row);
}

/**
 * The teams to choose from, read again as the form opens and whenever its window comes back to the
 * front: they may have been made in another tab meanwhile. The page's own until the answer comes.
 */
export function useFreshTeams(fromPage: TeamOptionsDto): TeamOptionsDto {
  const [options, setOptions] = useState(fromPage);
  const { load } = useQuery<TeamOptionsDto>();
  useEffect(() => {
    const read = () => {
      load(() => listTeamOptions(), setOptions);
    };
    read();
    window.addEventListener('focus', read);
    return () => {
      window.removeEventListener('focus', read);
    };
  }, [load]);
  return options;
}
