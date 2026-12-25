// The team lead whose team people joined and left this month (`e2e/targets.spec.ts`), written by the
// seed on the host in the journeys' company, for its month on Home. Each person changed team in the
// first minutes of the month, so the month holds every change whatever the day the journeys run; the
// moments are dated in the record itself, since its one writer dates a change as it is saved. Each
// logged one call in every place they were, and the team counts only those made in it. Every figure
// is a test value for the journeys alone.
import { asMigrator, principalFor, testPhoneEnding, writeTeamHistory } from '@shakti/db/testing';
import { createLead, executeCommand, periodBounds, periodStartOn } from '@shakti/domain';
import { TEAM_DAY_JOURNEY } from '../support/users';

const { entityId: E, people, customer } = TEAM_DAY_JOURNEY;
/** Long before any period a page shows: who was there all along has no day of joining. */
export const LONG_AGO = '2026-01-01T00:00:00+05:30';

export interface TeamDaySeed {
  leadId: string;
  /** The team of the journey, and the one some of its people came from or went to. */
  team: string;
  otherTeam: string;
  /** The person of a name with this role and team, made when missing. */
  ensurePerson: (key: string, name: string, teamId: string | null) => Promise<string>;
  /** The same id for the same label on every run. */
  stableId: (label: string) => string;
}

/** The lead's own lead, which every call here is on; made once and found again by name. */
async function ensureLead(leadId: string, teamId: string): Promise<string> {
  const [held] = await asMigrator(
    (m) => m<{ id: string }[]>`
      select o.id from opportunities o join accounts a on a.id = o.account_id
       where o.entity_id = ${E} and a.name = ${customer.name} limit 1`,
  );
  if (held !== undefined) return held.id;
  const made = await executeCommand(
    principalFor('sales_team_lead', [E], { id: leadId, teamId }),
    { entityIds: [E] },
    createLead,
    {
      entityId: E,
      pipelineKey: 'farmer_pumps',
      contact: { name: customer.name, phone: testPhoneEnding(customer.phoneEnding) },
      account: { type: 'farm', name: customer.name },
      site: { type: 'borewell', village: 'Phulera', pin: '303338' },
      sourceCode: 'walk_in',
    },
  );
  return made.id;
}

export async function ensureTeamDayJourney(seed: TeamDaySeed): Promise<void> {
  const { team, otherTeam, ensurePerson, stableId } = seed;
  const month = periodStartOn('month', new Date());
  const start = periodBounds('month', month).from.getTime();
  const minute = (n: number) => new Date(start + n * 60_000);
  const opportunityId = await ensureLead(seed.leadId, team);
  // Who was where, and since when: each stay of the month begins on an even minute.
  const stays = {
    here: [{ teamId: team, from: LONG_AGO }],
    joined: [
      { teamId: otherTeam, from: LONG_AGO },
      { teamId: team, from: minute(2) },
    ],
    left: [
      { teamId: team, from: LONG_AGO },
      { teamId: otherTeam, from: minute(2) },
    ],
    passing: [
      { teamId: otherTeam, from: LONG_AGO },
      { teamId: team, from: minute(2) },
      { teamId: null, from: minute(4) },
    ],
    back: [
      { teamId: team, from: LONG_AGO },
      { teamId: otherTeam, from: minute(2) },
      { teamId: team, from: minute(4) },
    ],
  } satisfies Record<keyof typeof people, { teamId: string | null; from: string | Date }[]>;
  const [outcome] = await asMigrator(
    (m) => m<{ id: string }[]>`
      select id from call_dispositions
       where entity_id is null and segment is null and archived_at is null
       order by position limit 1`,
  );
  if (outcome === undefined) throw new Error('no call outcome seeded');
  for (const key of Object.keys(people) as (keyof typeof people)[]) {
    const history = stays[key];
    const id = await ensurePerson(key, people[key], history.at(-1)?.teamId ?? null);
    // They have called, so they have signed in: Home says of the invited that they cannot yet.
    await asMigrator((m) => m`update users set status = 'active' where id = ${id}`);
    await writeTeamHistory(id, E, history);
    // One call in each place they were this month, a minute after they came to it.
    for (let place = 0; place < history.length; place += 1) {
      await asMigrator(
        (m) => m`insert into calls (id, entity_id, opportunity_id, caller_id, direction,
                                   number_series, disposition_id, attempt_no, started_at)
                 values (${stableId(`team-day:${key}:${month}:${String(place)}`)}, ${E},
                         ${opportunityId}, ${id}, 'outbound', 'manual', ${outcome.id}, 1,
                         ${minute(place * 2 + 1)})
                 on conflict (id) do nothing`,
      );
    }
  }
}
