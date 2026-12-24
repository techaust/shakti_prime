import {
  ConverterDto,
  ConvertingTeamInput,
  DomainError,
  QUOTES_ENDING_DAYS,
  SegmentSchema,
  type ConvertingTeamDto,
  type Principal,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
import { checkPermission, isAgent } from '../../command/run-command';
import { sizeGap } from '../../sales/ready-to-quote';
import { SIZED_KIND } from '../../sizing/quote-facts';
import { readAcrossCompanies, type CompanyRead } from '../across-companies';
import { parseQueryInput } from '../parse-input';
import { listCallerProfiles } from './caller-profiles';
import { openLeadsByPerson } from './open-leads';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

const DAY_MS = 86_400_000;

/**
 * Converting as a team lead opens it (`/converting`): the people who are converters in their
 * profile, each with what their own board would show them (`loadConvertingBoard()`), the person
 * most behind first. The facts are counted by owner in the database, never by reading a board for
 * each person. A team lead of several companies is answered company by company, each with the team
 * they lead there (`readAcrossCompanies()`).
 */
export async function loadConvertingTeamAcross(
  principal: Principal,
  read: CompanyRead,
  rawInput: unknown = {},
  now: Date = new Date(),
): Promise<ConvertingTeamDto> {
  const { entityId } = parseQueryInput(ConvertingTeamInput, rawInput, 'crm.converting.team');
  const parts = await readAcrossCompanies(
    principal,
    ['calls.log', 'crm.lead.read'],
    entityId,
    read,
    (ctx) => convertersOf(ctx, now),
  );
  return { asOf: now.toISOString(), people: parts.flat().sort(mostBehindFirst) };
}

/** The most leads waiting first, then the longest wait, then by name and company. */
function mostBehindFirst(a: ConverterDto, b: ConverterDto): number {
  const behind = (p: ConverterDto) => p.late + p.held + p.unsized;
  const since = (p: ConverterDto) =>
    p.lateSince === null ? Number.POSITIVE_INFINITY : Date.parse(p.lateSince);
  const [x, y] = [since(a), since(b)];
  return (
    behind(b) - behind(a) ||
    (x === y ? 0 : x - y) ||
    a.name.localeCompare(b.name, 'en') ||
    a.entityId - b.entityId
  );
}

/** The converters of the request's companies the caller leads, with their counts. */
async function convertersOf(ctx: Ctx, now: Date): Promise<ConverterDto[]> {
  if (isAgent(ctx.principal)) {
    throw new DomainError('forbidden', 'the converter workspace is for people, not agents');
  }
  checkPermission(ctx.principal, 'calls.log', 'team');
  checkPermission(ctx.principal, 'crm.lead.read', 'own');
  // Whose profile a person reads is decided by the leads they may give out.
  checkPermission(ctx.principal, 'crm.lead.assign', 'team');

  // One transaction answers one statement at a time, so these run in turn.
  const converters = [];
  for (const entityId of ctx.entityIds) {
    const people = await listCallerProfiles(ctx, { entityId });
    converters.push(...people.filter((p) => p.isConverter).map((p) => ({ ...p, entityId })));
  }
  if (converters.length === 0) return [];
  const ownerIds = [...new Set(converters.map((c) => c.userId))];
  const open = await openLeadsByPerson(ctx, { ownerIds });
  const late = await countsOf(ctx, lateCallsSql(ownerIds, ctx.entityIds, now));
  const held = await countsOf(ctx, heldLeadsSql(ownerIds, ctx.entityIds));
  const ending = await countsOf(ctx, endingQuotesSql(ownerIds, ctx.entityIds, now));
  const unsized = await unsizedOf(ctx, ownerIds);
  const openOf = new Map(open.map((r) => [personIn(r.ownerId, r.entityId), r.leads]));

  return converters.map((c) => {
    const key = personIn(c.userId, c.entityId);
    return ConverterDto.parse({
      userId: c.userId,
      name: c.name,
      entityId: c.entityId,
      presence: c.presence,
      late: late.get(key)?.n ?? 0,
      lateSince: late.get(key)?.since ?? null,
      held: held.get(key)?.n ?? 0,
      unsized: unsized.get(key) ?? 0,
      quotesEnding: ending.get(key)?.n ?? 0,
      openLeads: openOf.get(key) ?? 0,
      maxOpen: c.maxOpen,
    });
  });
}

const personIn = (userId: string, entityId: number): string => `${userId}:${String(entityId)}`;

interface CountRow extends Record<string, unknown> {
  owner_id: string;
  entity_id: number;
  n: number;
  since: Date | string | null;
}

async function countsOf(
  ctx: Ctx,
  query: SQL,
): Promise<Map<string, { n: number; since: string | null }>> {
  const rows = (await ctx.tx.execute(query)) as unknown as CountRow[];
  return new Map(
    rows.map((r) => [
      personIn(r.owner_id, r.entity_id),
      { n: r.n, since: r.since === null ? null : new Date(r.since).toISOString() },
    ]),
  );
}

const uuids = (ids: readonly string[]) => sql`${`{${ids.join(',')}}`}::uuid[]`;
const numbers = (ids: readonly number[]) => sql`${`{${ids.join(',')}}`}::int[]`;

/** The open leads these people look after, as a condition on the alias `o`: the board's own. */
const boardLeads = (ownerIds: readonly string[], entityIds: readonly number[]) =>
  sql`o.owner_id = any(${uuids(ownerIds)}) and o.entity_id = any(${numbers(entityIds)})
      and o.state = 'open' and o.archived_at is null`;

/*
 * The counts as SQL, exported so the converting spike explains the very statements the view runs.
 */

/** Leads whose owner has a callback due on them, and since when the oldest is due. */
export function lateCallsSql(
  ownerIds: readonly string[],
  entityIds: readonly number[],
  now: Date,
): SQL {
  return sql`
    select o.owner_id, o.entity_id, count(distinct o.id)::int as n, min(t.due_at) as since
      from tasks t
      join opportunities o on o.id = t.opportunity_id and o.owner_id = t.assignee_id
     where t.assignee_id = any(${uuids(ownerIds)}) and t.state = 'open' and t.kind = 'callback'
       and t.due_at <= ${now.toISOString()}::timestamptz
       and ${boardLeads(ownerIds, entityIds)}
     group by o.owner_id, o.entity_id`;
}

/** Leads with an order the credit check holds. */
export function heldLeadsSql(ownerIds: readonly string[], entityIds: readonly number[]): SQL {
  return sql`
    select o.owner_id, o.entity_id, count(distinct o.id)::int as n, min(so.credit_held_at) as since
      from sales_orders so
      join opportunities o on o.id = so.opportunity_id
     where so.entity_id = any(${numbers(entityIds)}) and so.state = 'draft'
       and so.credit_held_at is not null
       and ${boardLeads(ownerIds, entityIds)}
     group by o.owner_id, o.entity_id`;
}

/** Leads whose live quote, the newest draft or sent one as the board picks it, runs out soon. */
export function endingQuotesSql(
  ownerIds: readonly string[],
  entityIds: readonly number[],
  now: Date,
): SQL {
  const until = new Date(now.getTime() + QUOTES_ENDING_DAYS * DAY_MS).toISOString();
  return sql`
    select o.owner_id, o.entity_id, count(*)::int as n, min(q.valid_until) as since
      from quotes q
      join opportunities o on o.id = q.opportunity_id
     where q.entity_id = any(${numbers(entityIds)}) and q.state in ('draft', 'sent')
       and q.valid_until > ${now.toISOString()}::timestamptz
       and q.valid_until <= ${until}::timestamptz
       and not exists (select 1 from quotes later
                        where later.opportunity_id = q.opportunity_id
                          and later.state in ('draft', 'sent')
                          and (later.created_at, later.id) > (q.created_at, q.id))
       and ${boardLeads(ownerIds, entityIds)}
     group by o.owner_id, o.entity_id`;
}

/**
 * The leads at Qualified or past it whose kind of work is quoted with a size, counted by what the
 * newest size a person recorded for that kind looks like. `sizeGap()` then says of each group
 * whether it lacks something, so the rule is not written a second time in SQL.
 */
export function sizeGroupsSql(ownerIds: readonly string[], entityIds: readonly number[]): SQL {
  const kindOf = sql.join(
    Object.entries(SIZED_KIND).map(([segment, kind]) => sql`(${segment}::text, ${kind}::text)`),
    sql`, `,
  );
  return sql`
    select o.owner_id, o.entity_id, pl.segment, z.engine_version, z.in_bounds,
           z.item_id is not null as has_item, count(*)::int as n
      from opportunities o
      join pipeline_stages ps on ps.id = o.stage_id
      join pipeline_stages f
        on f.pipeline_id = o.pipeline_id and f.key = 'qualified' and f.archived_at is null
       and ps.position >= f.position
      join pipelines pl on pl.id = o.pipeline_id
      join (values ${kindOf}) as k(segment, kind) on k.segment = pl.segment
      left join lateral (
        select s.engine_version, s.in_bounds, s.item_id
          from sizings s
         where s.opportunity_id = o.id and s.kind = k.kind
           and exists (select 1 from principals p where p.id = s.created_by and p.kind = 'user')
         order by s.created_at desc nulls last, s.id desc nulls last
         limit 1) z on true
     where ${boardLeads(ownerIds, entityIds)}
     group by o.owner_id, o.entity_id, pl.segment, z.engine_version, z.in_bounds,
              z.item_id is not null`;
}

interface SizeGroupRow extends Record<string, unknown> {
  owner_id: string;
  entity_id: number;
  segment: string;
  engine_version: string | null;
  in_bounds: boolean | null;
  has_item: boolean;
  n: number;
}

/** How many leads of each person need a size before their quote. */
async function unsizedOf(ctx: Ctx, ownerIds: readonly string[]): Promise<Map<string, number>> {
  const rows = (await ctx.tx.execute(
    sizeGroupsSql(ownerIds, ctx.entityIds),
  )) as unknown as SizeGroupRow[];
  const out = new Map<string, number>();
  for (const row of rows) {
    const gap = sizeGap({
      segment: SegmentSchema.parse(row.segment),
      size:
        row.engine_version === null
          ? null
          : {
              engineVersion: row.engine_version,
              inBounds: row.in_bounds === true,
              // The rule asks only whether a pump was chosen, not which.
              itemId: row.has_item ? 'chosen' : null,
            },
    });
    if (gap === null) continue;
    const key = personIn(row.owner_id, row.entity_id);
    out.set(key, (out.get(key) ?? 0) + row.n);
  }
  return out;
}
