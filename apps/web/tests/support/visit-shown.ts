import type { PlannedSlotAsRead, StepVisitsAsRead } from '@shakti/contracts';
import { asMigrator } from '@shakti/db/testing';

// What a page opened just now shows of the schedule, which a press sends back (`seen`).

interface Slot {
  id: string;
  starts_at: Date;
  ends_at: Date;
  engineer_id: string | null;
  crew_id: string | null;
  state: PlannedSlotAsRead['state'];
}

/** A visit, for whoever moves or cancels it. */
export async function visitShown(slotId: string): Promise<PlannedSlotAsRead> {
  const [slot] = await asMigrator(
    (m) => m<Slot[]>`select * from schedule_slots where id = ${slotId}`,
  );
  if (slot === undefined) throw new Error('no such visit');
  return {
    startsAt: slot.starts_at.toISOString(),
    endsAt: slot.ends_at.toISOString(),
    engineerId: slot.engineer_id,
    crewId: slot.crew_id,
    state: slot.state,
  };
}

/** The visits that stand for a step or a stage of a project, for whoever books another. */
export async function stepShown(projectId: string, step: string): Promise<StepVisitsAsRead> {
  const slots = await asMigrator(
    (m) => m<Slot[]>`select * from schedule_slots
                      where project_id = ${projectId} and state <> 'cancelled'
                        and ${step} in (milestone_id::text, subsidy_stage)
                      order by starts_at, id`,
  );
  return {
    visits: slots.map((slot) => ({
      id: slot.id,
      startsAt: slot.starts_at.toISOString(),
      engineerId: slot.engineer_id,
      crewId: slot.crew_id,
    })),
  };
}
