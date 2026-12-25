import type { CrewListItemDto, ProjectPeopleDto } from '@shakti/contracts';
import type { Assignees } from '../components/schedule/who-options';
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

/**
 * Who a visit's form offers: the engineers and the crews, the visit's own person or crew by the
 * name its page gives, though they are no engineer or the crew is archived since, and whoever it
 * was dropped on.
 */
export function visitAssignees({
  people,
  crews,
  own,
  droppedOn,
}: {
  people: ProjectPeopleDto['people'];
  crews: readonly Pick<CrewListItemDto, 'id' | 'name'>[];
  /** The visit's own, by `whoOf()`. */
  own?: { who: string; name: string } | undefined;
  /** Whoever the visit was dropped on, by `whoOf()`. */
  droppedOn?: string | undefined;
}): { assignees: Assignees; names: Record<string, string> } {
  const names = new Map(people.map((one) => [one.id, one.name]));
  const engineers = people.filter((one) => one.roleKey === 'field_engineer');
  const offered = {
    e: engineers.map(({ id, name }) => ({ id, name })),
    c: crews.map(({ id, name }) => ({ id, name })),
  };
  const dropped = droppedOn === undefined ? undefined : names.get(droppedOn.slice(2));
  for (const { who, name } of [
    ...(own === undefined ? [] : [own]),
    ...(droppedOn === undefined || dropped === undefined
      ? []
      : [{ who: droppedOn, name: dropped }]),
  ]) {
    const list = who.startsWith('c:') ? offered.c : offered.e;
    const id = who.slice(2);
    if (id !== '' && !list.some((one) => one.id === id)) list.push({ id, name });
  }
  return {
    assignees: { engineers: offered.e, crews: offered.c },
    names: Object.fromEntries([...names, ...offered.e.map((one) => [one.id, one.name] as const)]),
  };
}
