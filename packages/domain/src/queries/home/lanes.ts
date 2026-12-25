import {
  HOME_LANE_MARKS_MAX,
  type HomeLaneDto,
  type HomeLaneKey,
  type HomeMarkDto,
  type HomePersonDto,
} from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import type { HomeCtx } from './waiting';

/** A mark before its words: what the lane's own statement selects. */
export interface LaneRow {
  id: string;
  starts_at: Date | string;
  done: boolean;
}

/** The rows of one lane at most `HOME_LANE_MARKS_MAX`, and how many the lane holds in all. */
interface LaneRows<Row extends LaneRow> {
  rows: Row[];
  total: number;
}

const byStart = (x: LaneRow, y: LaneRow) =>
  new Date(x.starts_at).getTime() - new Date(y.starts_at).getTime() || (x.id < y.id ? -1 : 1);

/**
 * One lane in one statement: `set` selects `id`, `starts_at`, `done` and any column the marks
 * need. A lane with more than its marks keeps what is still to do, the earliest first, and drops
 * what is done; the marks come back in the order of the day.
 */
export async function readLane<Row extends LaneRow>(
  ctx: HomeCtx,
  set: SQL,
): Promise<LaneRows<Row>> {
  const rows = (await ctx.tx.execute(sql`
    select s.*, (count(*) over ())::int as lane_total
      from (${set}) s
     order by s.done, s.starts_at, s.id
     limit ${HOME_LANE_MARKS_MAX}`)) as unknown as (Row & { lane_total: number })[];
  return { rows: [...rows].sort(byStart), total: rows[0]?.lane_total ?? 0 };
}

/** The lane as the day line takes it. */
export function lane(
  key: HomeLaneKey,
  entityId: number,
  marks: readonly HomeMarkDto[],
  total: number,
  person: HomePersonDto | null = null,
  late = 0,
): HomeLaneDto {
  return { lane: key, entityId, person, marks: [...marks], more: total - marks.length, late };
}

/** The fields a mark leaves out unless its lane has them. */
export const MARK: Omit<HomeMarkDto, 'id' | 'opens' | 'startsAt' | 'tone'> = {
  endsAt: null,
  allDay: false,
  number: null,
  name: null,
  place: null,
  who: null,
  step: null,
  accountId: null,
};
