import {
  HomeWaitingDto,
  HomeWaitingInput,
  type HomeWaitingKind,
  type HomeWaitingRowDto,
} from '@shakti/contracts';
import { parseQueryInput } from '../parse-input';

// A waiting line that is another area's own list (docs/runs/phase7/vs-home-work.md): its count, its
// rows and its cursor go through as that list has them, so a line of Home and the list it opens
// cannot say two numbers.

/** The words of a row, beside its id and its time. */
export type AreaWords = Omit<Partial<HomeWaitingRowDto>, 'id' | 'at'>;

/** The page asked for, its cursor left to the list it belongs to. */
export function areaPage(raw: unknown, query: string): { limit: number; cursor?: string } {
  const { limit, cursor } = parseQueryInput(HomeWaitingInput, raw, query);
  return { limit, ...(cursor === undefined ? {} : { cursor }) };
}

/**
 * The line of a page of an area's list. `at` is the time of its first row: on Home, the first of
 * all; on a later page of the list, the first of that page.
 */
export function areaWaiting(
  kind: HomeWaitingKind,
  entityId: number,
  list: {
    count: number;
    rows: readonly ({ id: string; at: string } & AreaWords)[];
    next: string | null;
  },
): HomeWaitingDto {
  return HomeWaitingDto.parse({
    kind,
    entityId,
    count: list.count,
    at: list.rows[0]?.at ?? null,
    time: 'since',
    rows: list.rows,
    next: list.next,
  });
}
