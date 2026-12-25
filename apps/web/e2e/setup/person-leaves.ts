// The people of `e2e/person-leaves.spec.ts` whose sign-in the night closed, written by the seed on
// the host: per project one person with a role in two companies whose last day at the first was
// yesterday. The night's own command closes their sign-in, as the platform's principal; then the
// staff list has them back, as after a slip, so an Executive has a sign-in to open again. Done anew
// on every run.
import { newId, SYSTEM_WORKERS_PRINCIPAL_ID } from '@shakti/contracts';
import { asMigrator, principalFor } from '@shakti/db/testing';
import { closeLeftSignIns, executeCommand } from '@shakti/domain';
import { PERSON_LEAVES_JOURNEY, PROJECTS, type ProjectName } from '../support/users';

const { entityId } = PERSON_LEAVES_JOURNEY.company;

/** `people`: the user of each project, by the seed, with a role in both companies. */
export async function ensurePersonLeavesJourney(
  people: Readonly<Record<ProjectName, string>>,
  by: string,
): Promise<void> {
  const ids = PROJECTS.map((project) => people[project]);
  await asMigrator(async (m) => {
    for (const project of PROJECTS) {
      const userId = people[project];
      await m`insert into employees (id, entity_id, user_id, name, joined_on, created_by)
              select ${newId()}, ${entityId}, ${userId}, ${PERSON_LEAVES_JOURNEY.closed[project]},
                     '2024-04-01', ${by}
               where not exists (select 1 from employees
                                  where entity_id = ${entityId} and user_id = ${userId})`;
    }
    await m`update users set status = 'invited' where id = any (${ids}::uuid[])`;
    await m`update employees
               set active = false, left_on = (now() at time zone 'Asia/Kolkata')::date - 1
             where entity_id = ${entityId} and user_id = any (${ids}::uuid[])`;
  });
  const workers = {
    ...principalFor('system:workers', [entityId]),
    id: SYSTEM_WORKERS_PRINCIPAL_ID,
  };
  const { closedUserIds } = await executeCommand(
    workers,
    { entityIds: [entityId] },
    closeLeftSignIns,
    { entityId },
  );
  const open = ids.filter((id) => !closedUserIds.includes(id));
  if (open.length > 0) throw new Error(`the night left ${String(open.length)} sign-ins open`);
  await asMigrator(
    (m) => m`update employees set active = true, left_on = null
              where entity_id = ${entityId} and user_id = any (${ids}::uuid[])`,
  );
}
