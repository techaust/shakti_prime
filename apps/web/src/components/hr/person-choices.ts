// What the form of a person offers for one company, read by its page and, when a new person joins
// another company, by the form.

import type { HrChoicesDto } from '@shakti/contracts';
import { listAttendanceSites } from '../../actions/attendance';
import { getHrChoices } from '../../actions/hr';
import type { ActionResult } from '../../actions/result';

/** Its shifts, its people, and the names of the places kept for check-in. */
export interface PersonChoices extends HrChoicesDto {
  offices: readonly string[];
}

export async function readPersonChoices(entityId: number): Promise<ActionResult<PersonChoices>> {
  const [choices, places] = await Promise.all([
    getHrChoices({ entityId }),
    listAttendanceSites({ entityId }),
  ]);
  if (!choices.ok) return choices;
  if (!places.ok) return places;
  const names = places.data.sites.filter((s) => s.archivedAt === null).map((s) => s.name);
  return { ok: true, data: { ...choices.data, offices: [...new Set(names)] } };
}
