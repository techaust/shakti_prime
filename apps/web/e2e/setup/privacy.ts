// DP1's privacy journey fixtures (`e2e/privacy.spec.ts`), written by the seed on the host as the
// table owner: per project, a customer of company 1 with one person and a phone, whose cases the
// Executive logs; and a customer whose person the Executive erases, made again once a run has
// erased them (an erased person's name is empty, so the new one is the only one found). Every
// name and number is a test value.
import { newId } from '@shakti/contracts';
import { asMigrator } from '@shakti/db/testing';
import { PRIVACY_JOURNEY, PROJECTS, privacyJourneyOf } from '../support/users';

type Sql = Parameters<Parameters<typeof asMigrator>[0]>[0];

const ENTITY = PRIVACY_JOURNEY.entityId;

async function ensurePerson(
  m: Sql,
  farm: string,
  person: string,
  phone: string,
  by: string,
): Promise<void> {
  const [found] = await m<{ id: string }[]>`select id from contacts where name = ${person} limit 1`;
  if (found) return;
  const account = newId();
  const contact = newId();
  await m`insert into accounts (id, type, name, created_by) values (${account}, 'farm', ${farm}, ${by})`;
  await m`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
          values (${newId()}, ${account}, ${ENTITY}, ${by}, ${by})`;
  await m`insert into contacts (id, name, created_by) values (${contact}, ${person}, ${by})`;
  await m`insert into account_contacts (account_id, contact_id, role, created_by)
          values (${account}, ${contact}, 'owner', ${by})`;
  // A number no earlier run's erased person still holds: the erasure removed theirs.
  await m`delete from contact_phones where e164 = ${phone}`;
  await m`insert into contact_phones (id, contact_id, e164, is_primary, created_by)
          values (${newId()}, ${contact}, ${phone}, true, ${by})`;
}

/** Makes the privacy fixtures. */
export async function ensurePrivacyJourneys(executiveId: string): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      for (const [i, project] of PROJECTS.entries()) {
        const j = privacyJourneyOf(project);
        await ensurePerson(tx, j.farm, j.person, `+9198700001${String(i)}0`, executiveId);
        await ensurePerson(tx, j.eraseFarm, j.erasePerson, `+9198700001${String(i)}1`, executiveId);
      }
    }),
  );
}
