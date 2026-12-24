import { listCrews, suggestScheduleSlots } from '../actions/schedule';
import { listProjectPeople } from '../actions/projects';

/** The visit a form opens with looks an hour long, until somebody says otherwise. */
export const NEW_VISIT_MIN = 60;

/** Who may go, and the first free times from today on: what both visit forms are read with. */
export async function visitFormReads({
  entityId,
  projectId,
  slotId,
  today,
  durationMin = NEW_VISIT_MIN,
}: {
  entityId: number;
  projectId: string;
  /** The visit being moved, whose own time counts as free. */
  slotId: string | null;
  today: string;
  durationMin?: number;
}) {
  const [people, crews, free] = await Promise.all([
    listProjectPeople({ entityId }),
    listCrews({ entityId }),
    suggestScheduleSlots({ entityId, projectId, firstDay: today, durationMin, slotId }),
  ]);
  return { people, crews, free };
}
