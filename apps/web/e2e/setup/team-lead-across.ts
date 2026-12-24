// The people and customers of the journey of a Sales Team Lead with a team in each of two companies
// (`e2e/team-lead-across.spec.ts`), written by the seed on the host. The app has no screen that makes
// a team, so the teams come from here, as the calling team does (`./seed.ts`). The customers are made
// once, as rows and not through the commands: the journey only reads them, and sixty leads through
// `crm.lead.create` would each send the seed's workers their events. They are dated before every
// other lead, so the lists that show the newest first keep the other journeys' leads on their first
// page.
import { newId } from '@shakti/contracts';
import { asMigrator, testPhone } from '@shakti/db/testing';
import {
  ACROSS_COMPANIES,
  ACROSS_CUSTOMERS,
  ACROSS_PAIRS,
  ACROSS_SHARED,
  acrossCompanyOf,
  acrossCustomer,
} from '../team-lead-across-fixtures';

/** The team's name, in each company. */
const TEAM = 'Two-company team';
const MADE_AT = '2026-10-01T05:00:00Z';

type Side = keyof typeof ACROSS_COMPANIES;
const SIDES: readonly Side[] = ['one', 'two'];

export async function ensureTeamLeadAcross(ids: {
  lead: string;
  callers: Record<Side, string>;
}): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      const teams = {} as Record<Side, string>;
      for (const side of SIDES) {
        const { entityId } = ACROSS_COMPANIES[side];
        const [found] = await tx<{ id: string }[]>`
          select id from teams where entity_id = ${entityId} and name = ${TEAM}`;
        teams[side] = found?.id ?? newId();
        if (found === undefined) {
          await tx`insert into teams (id, entity_id, name) values (${teams[side]}, ${entityId}, ${TEAM})`;
        }
        await tx`update user_entity_roles set team_id = ${teams[side]}
                  where entity_id = ${entityId} and user_id in (${ids.lead}, ${ids.callers[side]})`;
        await tx`update users set status = 'active' where id = ${ids.callers[side]}`;
      }

      const [made] = await tx`select 1 from accounts
        where name = ${acrossCustomer(1)} and created_by = ${ids.callers.one}`;
      if (made !== undefined) return;

      const customers = new Map<number, string>();
      const relate = async (accountId: string, side: Side) => {
        const { entityId } = ACROSS_COMPANIES[side];
        const caller = ids.callers[side];
        await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
          values (${newId()}, ${accountId}, ${entityId}, ${caller}, ${teams[side]}, ${caller})`;
        await tx`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, owner_id,
                                            team_id, created_by, created_at)
          select ${newId()}, ${entityId}, ${accountId}, p.id, s.id, ${caller}, ${teams[side]}, ${caller}, ${MADE_AT}
            from pipelines p
            join lateral (select id from pipeline_stages
                           where pipeline_id = p.id and archived_at is null
                           order by position limit 1) s on true
           where p.key = 'farmer_pumps' and p.entity_id is null`;
      };
      for (let n = 1; n <= ACROSS_CUSTOMERS; n += 1) {
        const side = acrossCompanyOf(n);
        const caller = ids.callers[side];
        const name = acrossCustomer(n);
        const [accountId, contactId] = [newId(), newId()];
        customers.set(n, accountId);
        await tx`insert into accounts (id, type, name, created_by)
          values (${accountId}, 'farm', ${name}, ${caller})`;
        await tx`insert into contacts (id, name, created_by) values (${contactId}, ${name}, ${caller})`;
        await tx`insert into contact_phones (id, contact_id, e164, is_primary, created_by)
          values (${newId()}, ${contactId}, ${`+91${testPhone()}`}, true, ${caller})`;
        await tx`insert into account_contacts (account_id, contact_id, role, created_by)
          values (${accountId}, ${contactId}, 'owner', ${caller})`;
        await tx`insert into customer_sites (id, account_id, type, village, created_by)
          values (${newId()}, ${accountId}, 'borewell', 'Bagru', ${caller})`;
        await relate(accountId, side);
        if (n === ACROSS_SHARED) await relate(accountId, 'two');
      }
      for (const [a, b] of [ACROSS_PAIRS.theirs, ACROSS_PAIRS.managers]) {
        const [low, high] = [customers.get(a), customers.get(b)].sort();
        if (low === undefined || high === undefined) throw new Error('a pair names no customer');
        await tx`insert into duplicate_candidates (id, entity_id, kind, account_id, other_account_id,
                                                   reason, signals_json, confidence, created_by)
          values (${newId()}, ${ACROSS_COMPANIES.one.entityId}, 'customer', ${low}, ${high}, 'name_village',
                  ${tx.json(['same_village'])}, 60, ${ids.callers.one})`;
      }
    }),
  );
}
