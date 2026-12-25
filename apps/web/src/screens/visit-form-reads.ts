import type { CrewListItemDto, ProjectPeopleDto } from '@shakti/contracts';
import { listCrews, suggestScheduleSlots } from '../actions/schedule';
import { listProjectPeople } from '../actions/projects';
import { withOwn, type Assignees, type OwnAssignee } from './schedule';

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

/**
 * Who the form offers: the engineers who may go, the crews on the board, the visit's own person or
 * crew, and whoever it was dropped on. Its own is marked once it can go on no other visit; a place
 * of the board that can take no visit is not chosen, so somebody else is picked.
 */
export function visitAssignees({
  people,
  crews,
  own,
  droppedOn,
}: {
  people: ProjectPeopleDto['people'];
  crews: readonly Pick<CrewListItemDto, 'id' | 'name'>[];
  /** The visit's own, by `whoOf()`, and the name its page gives it. */
  own?: { who: string; name: string } | undefined;
  /** Whoever the visit was dropped on, by `whoOf()`. */
  droppedOn?: string | undefined;
}): { assignees: Assignees; names: Record<string, string>; offers: (who: string) => boolean } {
  const engineers = people.filter((one) => one.standing === 'goes');
  const going = new Map(engineers.map((one) => [one.id, one.name]));
  const crewNames = new Map(crews.map((one) => [one.id, one.name]));
  const stands = (who: string) => (who.startsWith('c:') ? crewNames : going).get(who.slice(2));
  const added: OwnAssignee[] = [];
  if (own !== undefined && own.who.length > 2) {
    const person = people.find((one) => one.id === own.who.slice(2));
    const gone = own.who.startsWith('c:')
      ? 'archived'
      : person?.standing === 'no_sign_in'
        ? 'no_sign_in'
        : 'left';
    added.push(stands(own.who) === undefined ? { ...own, gone } : own);
  }
  if (droppedOn !== undefined) {
    const name = stands(droppedOn);
    if (name !== undefined) added.push({ who: droppedOn, name });
  }
  const assignees = withOwn(
    {
      engineers: engineers
        .filter((one) => one.roleKey === 'field_engineer')
        .map(({ id, name }) => ({ id, name })),
      crews: crews.map(({ id, name }) => ({ id, name })),
    },
    added,
  );
  return {
    assignees,
    names: Object.fromEntries([...people, ...assignees.engineers].map((one) => [one.id, one.name])),
    offers: (who) =>
      (who.startsWith('c:') ? assignees.crews : assignees.engineers).some(
        (one) => one.id === who.slice(2),
      ),
  };
}
