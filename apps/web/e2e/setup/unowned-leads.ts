import { asMigrator, principalFor, testPhoneEnding } from '@shakti/db/testing';
import { createLead, executeCommand } from '@shakti/domain';
import { UNOWNED_LEADS } from '../support/users';

/** An open lead of a company with no owner, made once; a later run takes its owner off again. */
export async function ensureUnownedLead(
  executiveId: string,
  entityId: number,
  { customer, phoneEnding }: { customer: string; phoneEnding: string },
): Promise<void> {
  const [held] = await asMigrator(
    (m) => m<{ id: string }[]>`
      select o.id from opportunities o join accounts a on a.id = o.account_id
       where o.entity_id = ${entityId} and a.name = ${customer} and o.state = 'open'
         and o.archived_at is null
       limit 1`,
  );
  const id =
    held?.id ??
    (
      await executeCommand(
        principalFor('executive', [entityId], { id: executiveId }),
        { entityIds: [entityId] },
        createLead,
        {
          entityId,
          pipelineKey: 'farmer_pumps',
          contact: { name: customer, phone: testPhoneEnding(phoneEnding) },
          account: { type: 'farm', name: customer },
          site: { type: 'borewell', village: 'Phulera', pin: '303338' },
          sourceCode: 'walk_in',
        },
      )
    ).id;
  await asMigrator(
    (m) => m`update opportunities set owner_id = null, team_id = null where id = ${id}`,
  );
}

/** The lead each project's journey of the leads list gives out from its row (leads.spec.ts). */
export async function ensureUnownedLeads(executiveId: string): Promise<void> {
  for (const lead of Object.values(UNOWNED_LEADS.leads)) {
    await ensureUnownedLead(executiveId, UNOWNED_LEADS.entityId, lead);
  }
}
