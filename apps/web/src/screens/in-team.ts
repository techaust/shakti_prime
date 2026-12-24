import type { Principal } from '@shakti/contracts';

/**
 * Whether the caller is in a team in one of the companies given: without one, a role that reads at
 * team scope reaches nobody else's work, which an empty screen then says (`common.notInTeam`).
 */
export function isInTeam(principal: Principal, entityIds: readonly number[]): boolean {
  return (
    principal.entityTeams?.some((team) => entityIds.includes(team.entityId)) === true ||
    (principal.teamId !== undefined &&
      principal.entityIds.length === 1 &&
      entityIds.includes(principal.entityIds[0] ?? 0))
  );
}
