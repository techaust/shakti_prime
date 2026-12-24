import type postgres from 'postgres';
import { newId } from '@shakti/contracts';
import { asMigrator, type MigratorTx } from './index';

/**
 * The record of who was in which team (`team_membership_changes`) for tests. Its one writer dates a
 * change as it is saved, so a test that needs a dated past writes it here, never by moving that
 * trigger's clock.
 */

/**
 * Takes the matching rows out of the record, for a fixture that removes its own people or teams:
 * the table is append-only and both are referenced from it. `where` is a condition on
 * `team_membership_changes`, written with the same transaction's tag.
 */
export async function clearTeamChanges(
  tx: MigratorTx,
  where: postgres.PendingQuery<postgres.Row[]>,
): Promise<void> {
  await tx`alter table team_membership_changes disable trigger team_membership_changes_append_only`;
  await tx`delete from team_membership_changes where ${where}`;
  await tx`alter table team_membership_changes enable trigger team_membership_changes_append_only`;
}

/** From a moment, the team a person is in, or null for none. */
export interface TeamChange {
  teamId: string | null;
  from: Date | string;
}

/**
 * Replaces a person's record in a company by these changes, oldest first. It leaves their role as
 * it stands: give them the last team there too, so that the page and the record agree.
 */
export async function writeTeamHistory(
  userId: string,
  entityId: number,
  changes: readonly TeamChange[],
): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await clearTeamChanges(tx, tx`user_id = ${userId} and entity_id = ${entityId}`);
      for (const change of changes) {
        await tx`insert into team_membership_changes (id, entity_id, user_id, team_id, from_at)
          values (${newId()}, ${entityId}, ${userId}, ${change.teamId}, ${change.from})`;
      }
    }),
  );
}
