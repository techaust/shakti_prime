import { newId } from '@shakti/contracts';
import { asMigrator } from '@shakti/db/testing';
import type { AnyCommand } from '../src/command/define-command';
import { asJustRead } from './as-just-read';

// A visit is moved, cancelled and booked, and a crew changed, only from a page that says what it
// showed (`seen`). A test that is not about that presses from a page opened just now.

type Row = Record<string, unknown>;
const iso = (at: unknown) => (at instanceof Date ? at.toISOString() : at);

async function visitNow(slotId: unknown): Promise<Row> {
  const [slot] = await asMigrator(
    (m) => m<Row[]>`select starts_at, ends_at, engineer_id::text, crew_id::text, state
                      from schedule_slots where id = ${String(slotId)}`,
  );
  // One that is not there: what a page still shows of it, so that the command itself refuses.
  if (slot === undefined) {
    const day = '2097-03-10T04:30:00.000Z';
    return { startsAt: day, endsAt: day, engineerId: newId(), crewId: null, state: 'proposed' };
  }
  return {
    startsAt: iso(slot.starts_at),
    endsAt: iso(slot.ends_at),
    engineerId: slot.engineer_id,
    crewId: slot.crew_id,
    state: slot.state,
  };
}

/** The visits that stand for a step, as `visitsOfStep()` reads them. */
async function stepNow(input: Row): Promise<Row> {
  const { milestoneId = null, subsidyStage = null } = input;
  const visits = await asMigrator(
    (m) => m<Row[]>`
      select id::text, starts_at, engineer_id::text, crew_id::text from schedule_slots
       where project_id = ${String(input.projectId)} and state <> 'cancelled'
         and milestone_id is not distinct from ${milestoneId as string | null}::uuid
         and subsidy_stage is not distinct from ${subsidyStage as string | null}::text
       order by starts_at, id`,
  );
  return {
    visits: visits.map((v) => ({
      id: v.id,
      startsAt: iso(v.starts_at),
      engineerId: v.engineer_id,
      crewId: v.crew_id,
    })),
  };
}

async function crewNow(crewId: unknown): Promise<Row> {
  const [crew] = await asMigrator(
    (m) => m<Row[]>`
      select c.name, c.lead_id::text, c.archived_at is not null as archived,
             array(select x.person_id::text from crew_members x where x.crew_id = c.id) as members
        from crews c where c.id = ${String(crewId)}`,
  );
  return crew === undefined
    ? { name: 'gone', leadId: newId(), memberIds: [], archived: false }
    : {
        name: crew.name,
        leadId: crew.lead_id,
        memberIds: crew.members,
        archived: crew.archived,
      };
}

/** The input with what a page opened now shows, unless the test says what its page showed. */
export async function asShownNow(command: AnyCommand, input: unknown): Promise<unknown> {
  const given = input as Row;
  if (given.seen !== undefined) return input;
  switch (command.name) {
    case 'projects.slot.move':
    case 'projects.slot.cancel':
      return { ...given, seen: await visitNow(given.slotId) };
    case 'projects.visit.book':
      return { ...given, seen: await stepNow(given) };
    case 'projects.crew.save':
      return (given.crewId ?? null) === null
        ? input
        : { ...given, seen: await crewNow(given.crewId) };
    default:
      return asJustRead(command.name, input);
  }
}
