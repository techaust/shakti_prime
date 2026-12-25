import {
  DomainError,
  HomeWaitingDto,
  HomeWaitingInput,
  type HomePersonDto,
  type HomeWaitingKind,
  type HomeWaitingRowDto,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { isPerson } from '../../command/run-command';
import { istCalendarDate } from '../../numbering/financial-year';
import { addDays, istMidnight } from '../../projects/schedule';
import { cursorTime, CursorTimeSchema, microsecondText } from '../cursor-time';
import { decodeCursor, encodeCursor, parseQueryInput } from '../parse-input';

// What every read of Home's day shares (docs/runs/phase7/vs-home.md): the person and the one
// company it answers for, the day in India, and the waiting line, whose count, first time and page
// of rows come from one set of records, so the number on Home is the number its list opens on.

export type HomeCtx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/**
 * The one company a read of Home's day answers for. Home is for people, so an agent or the workers
 * are refused; and a request over several companies is refused rather than read across them, since
 * a person's role is another one in each: the page asks company by company.
 */
export function oneCompany(ctx: HomeCtx): number {
  if (!isPerson(ctx.principal)) {
    throw new DomainError('forbidden', 'the home page is for people, not agents or the system');
  }
  const [entityId, ...others] = ctx.entityIds;
  if (entityId === undefined || others.length > 0) {
    throw new DomainError('validation_failed', 'a read of the home day answers one company', {
      entityIds: [...ctx.entityIds],
    });
  }
  return entityId;
}

/** A day in India as its date and its bounds in time: `from` up to, not including, `to`. */
interface HomeToday {
  day: string;
  from: Date;
  to: Date;
}

export function homeToday(now: Date): HomeToday {
  const day = istCalendarDate(now);
  return { day, from: istMidnight(day), to: istMidnight(addDays(day, 1)) };
}

/** A time as a parameter Postgres reads as `timestamptz`. */
export const at = (when: Date): SQL => sql`${when.toISOString()}::timestamptz`;

export const isoOf = (value: Date | string): string => new Date(value).toISOString();

const uuids = (ids: readonly string[]): SQL => sql`${`{${ids.join(',')}}`}::uuid[]`;

/** Rows by `id`, in the order of `ids`, a row the reader may not name left out. */
export async function byId<T extends { id: string }>(
  ctx: HomeCtx,
  ids: readonly string[],
  select: (ids: SQL) => SQL,
): Promise<Map<string, T>> {
  if (ids.length === 0) return new Map();
  const rows = (await ctx.tx.execute(select(uuids(ids)))) as unknown as T[];
  return new Map(rows.map((r) => [r.id, r]));
}

/** Rows under the key `of` answers for each, in the order they came. */
export function groupRows<T>(rows: readonly T[], of: (row: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const group = groups.get(of(row));
    if (group === undefined) groups.set(of(row), [row]);
    else group.push(row);
  }
  return groups;
}

/** People by id, with the names the product shows. */
export async function peopleById(
  ctx: HomeCtx,
  ids: readonly (string | null)[],
): Promise<Map<string, HomePersonDto>> {
  const wanted = [...new Set(ids.filter((id): id is string => id !== null))];
  return byId<HomePersonDto>(
    ctx,
    wanted,
    (list) => sql`select p.id, p.display_name as name from principals p where p.id = any(${list})`,
  );
}

const Cursor = z.object({ t: CursorTimeSchema, id: z.uuid() }).strict();
type Page = z.output<typeof HomeWaitingInput> & { after: z.output<typeof Cursor> | undefined };

/** The page a waiting read is asked for. */
export function waitingPage(raw: unknown, query: string): Page {
  const input = parseQueryInput(HomeWaitingInput, raw, query);
  return {
    ...input,
    after: input.cursor === undefined ? undefined : decodeCursor(Cursor, input.cursor),
  };
}

/** A record of a set: which it is and when it began to wait, or lapses. */
interface SetRow {
  id: string;
  at: Date | string;
}

interface WaitingSet<Row extends SetRow, Also> {
  count: number;
  /** The first time of the whole set; null when it is empty. */
  at: string | null;
  rows: Row[];
  next: string | null;
  /** What `also` answered over the whole set. */
  also: Also;
}

/**
 * One statement over one set: how many records it holds, the first of its times, a page of them by
 * time then id and, with `also`, a further figure over the whole set `s`. `set` selects `id`, `at`
 * and any column the page needs, once for each record. The set is written once, so the count, the
 * figure and the rows can never disagree.
 */
export async function readSet<Row extends SetRow, Also = null>(
  ctx: HomeCtx,
  set: SQL,
  page: Pick<Page, 'limit' | 'after'>,
  also: SQL = sql`null::jsonb`,
): Promise<WaitingSet<Row, Also>> {
  const after =
    page.after === undefined
      ? sql`true`
      : sql`(s.at, s.id) > (${cursorTime(page.after.t)}, ${page.after.id}::uuid)`;
  const rows = (await ctx.tx.execute(sql`
    with s as materialized (${set})
    select w.set_count, w.set_at, w.set_also, p.*
      from (select count(*)::int as set_count, min(s.at) as set_at, (${also}) as set_also from s) w
      left join lateral (
        select s.*, ${microsecondText(sql`s.at`)} as set_key
          from s where ${after} order by s.at, s.id limit ${page.limit + 1}) p on true
     order by p.at, p.id`)) as unknown as (Row & {
    set_count: number;
    set_at: Date | string | null;
    set_also: Also;
    /** Null on the one row of an empty page. */
    set_key: string | null;
  })[];
  const [first] = rows;
  if (first === undefined) throw new DomainError('internal', 'a waiting set answered no row');
  const found = rows.filter((r) => r.set_key !== null);
  const shown = found.slice(0, page.limit);
  const last = shown.at(-1);
  return {
    count: first.set_count,
    at: first.set_at === null ? null : isoOf(first.set_at),
    rows: shown,
    next:
      found.length > page.limit && last !== undefined
        ? encodeCursor({ t: last.set_key, id: last.id })
        : null,
    also: first.set_also,
  };
}

/** The same answer over records already worked out in code (a step's clock, a person's day). */
export function readList<Row extends { id: string; at: Date }>(
  list: readonly Row[],
  page: Pick<Page, 'limit' | 'after'>,
): WaitingSet<Row, null> {
  const order = (x: { t: number; id: string }, y: { t: number; id: string }) =>
    x.t - y.t || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0);
  const keyed = list
    .map((row) => ({ row, t: row.at.getTime(), id: row.id }))
    .sort((x, y) => order(x, y));
  const { after } = page;
  const from =
    after === undefined
      ? keyed
      : keyed.filter((k) => order(k, { t: Date.parse(after.t), id: after.id }) > 0);
  const shown = from.slice(0, page.limit).map((k) => k.row);
  const last = shown.at(-1);
  return {
    count: list.length,
    at: keyed[0]?.row.at.toISOString() ?? null,
    rows: shown,
    next:
      from.length > page.limit && last !== undefined
        ? encodeCursor({ t: last.at.toISOString(), id: last.id })
        : null,
    also: null,
  };
}

interface LineOptions {
  time?: 'since' | 'until';
  limitSet?: boolean;
  late?: number;
  held?: number;
  shared?: number;
}

/** The parts of a waiting line, its rows named by `row`. */
export function waitingParts<Row extends SetRow>(
  kind: HomeWaitingKind,
  entityId: number,
  set: WaitingSet<Row, unknown>,
  row: (r: Row) => Omit<Partial<HomeWaitingRowDto>, 'id' | 'at'>,
  options: LineOptions = {},
) {
  return {
    kind,
    entityId,
    count: set.count,
    at: set.at,
    time: options.time ?? ('since' as const),
    limitSet: options.limitSet ?? null,
    late: options.late ?? null,
    held: options.held ?? null,
    shared: options.shared ?? 0,
    rows: set.rows.map((r) => ({ id: r.id, at: isoOf(r.at), ...row(r) })),
    next: set.next,
  };
}

/** A waiting line of its own. */
export function waiting<Row extends SetRow>(
  kind: HomeWaitingKind,
  entityId: number,
  set: WaitingSet<Row, unknown>,
  row: (r: Row) => Omit<Partial<HomeWaitingRowDto>, 'id' | 'at'>,
  options: LineOptions = {},
): HomeWaitingDto {
  return HomeWaitingDto.parse(waitingParts(kind, entityId, set, row, options));
}
