import {
  CHIEF_NARRATIVE_CHECKS,
  ChiefFactsDto,
  DomainError,
  type ChiefAge,
  type ChiefBriefingFacts,
  type ChiefCheckDto,
  type ChiefFactDto,
  type ChiefNarrativeCheck,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
import { istCalendarDate } from '../../numbering/financial-year';
import { HELD_FOR_CREDIT, quoteLapsingWhere } from '../../queries/home/home';
import { lapsingDispatchWhere } from '../../queries/inventory/dispatch';
import { AGENT_DEFAULTS } from '../agent-defaults';
import { runChiefChecks } from './checks';
import { offerableName } from './filter';

// What the Chief of Staff's model reads (AG3, docs/runs/phase6/ag3-chief-of-staff.md point 4),
// read as `agent:chief` in one company: for each check it may run there, its key, count, the
// oldest age in whole hours or days, whether a limit is set and how many are past it; the
// company's name; and, per check with an owner, up to `namesPerCheck` people with the most items.
// Never a customer's name, a phone, an address, an amount, a price, or anything of the two
// checks of `finance.read`, which the Chief does not hold.

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

const HOUR_MS = 3_600_000;

/** A whole number of hours as the model reads it: hours under two days, whole days beyond. */
export function ageOf(hours: number): ChiefAge {
  const h = Math.max(0, Math.floor(hours));
  return h < 48 ? { value: h, unit: 'hours' } : { value: Math.floor(h / 24), unit: 'days' };
}

/** A check's age as the facts give it, in whole hours, and what it means. */
export function checkAge(
  check: ChiefCheckDto,
  now: Date,
): { hours: number | null; means: ChiefFactDto['ageMeans'] } {
  if (check.at === null) return { hours: null, means: 'waiting' };
  const at = new Date(check.at).getTime();
  if (check.time === 'since') return { hours: (now.getTime() - at) / HOUR_MS, means: 'waiting' };
  return at > now.getTime()
    ? { hours: (at - now.getTime()) / HOUR_MS, means: 'lapses_in' }
    : { hours: (now.getTime() - at) / HOUR_MS, means: 'lapsed' };
}

/**
 * Who has the most items of each check with an owner: a quote's lead owner, the person who made a
 * held order or a dispatch. Each over its owner's own predicate, so the names count what the
 * check counts.
 */
const PEOPLE: Readonly<
  Partial<Record<ChiefNarrativeCheck, (entityId: number, now: Date) => SQL>>
> = {
  quotes_expiring: (entityId, now) => sql`
    select o.owner_id as person_id, count(*)::int as items
      from quotes q join opportunities o on o.id = q.opportunity_id
     where q.entity_id = ${entityId} and ${quoteLapsingWhere(now)} and o.owner_id is not null
     group by o.owner_id`,
  orders_credit_held: (entityId) => sql`
    select so.created_by as person_id, count(*)::int as items
      from sales_orders so
     where so.entity_id = ${entityId} and ${HELD_FOR_CREDIT}
     group by so.created_by`,
  eway_lapsing: (entityId, now) => sql`
    select d.created_by as person_id, count(*)::int as items
      from dispatches d
     where d.entity_id = ${entityId} and ${lapsingDispatchWhere(now)}
     group by d.created_by`,
};

async function peopleOf(
  ctx: Ctx,
  check: ChiefNarrativeCheck,
  entityId: number,
  now: Date,
): Promise<ChiefFactDto['people']> {
  const query = PEOPLE[check];
  if (query === undefined) return [];
  const rows = (await ctx.tx.execute(sql`
    select pr.display_name as name, p.items
      from (${query(entityId, now)}) p
      join principals pr on pr.id = p.person_id and pr.kind = 'user'
     order by p.items desc, p.person_id
     limit ${AGENT_DEFAULTS.chief.namesPerCheck}`)) as unknown as { name: string; items: number }[];
  // A display name that could carry anything but a name is left out (point 4).
  return rows
    .map((r) => ({ name: r.name.normalize('NFKC').trim(), items: r.items }))
    .filter((r) => offerableName(r.name));
}

/**
 * `readChiefFacts()`: one company's facts for the morning, read under the caller's own grants
 * (the Chief's, in its run). Only the four checks of the narrative are read; a check the caller
 * may not run is absent.
 */
export async function readChiefFacts(
  ctx: Ctx,
  input: { entityId: number; now: Date },
): Promise<ChiefFactsDto> {
  if (!ctx.entityIds.includes(input.entityId)) {
    throw new DomainError('forbidden', `company ${String(input.entityId)} is not in the request`);
  }
  const one = { ...ctx, entityIds: [input.entityId] };
  const [company] = (await ctx.tx.execute(
    sql`select brand_name as name from entities where id = ${input.entityId}`,
  )) as unknown as { name: string }[];
  if (company === undefined) {
    throw new DomainError('not_found', `company ${String(input.entityId)} not found`);
  }
  const checks = await runChiefChecks(one, input.now, CHIEF_NARRATIVE_CHECKS);
  const facts: ChiefFactDto[] = [];
  for (const c of checks) {
    const check = c.check as ChiefNarrativeCheck;
    const age = checkAge(c, input.now);
    facts.push({
      check,
      count: c.count,
      age: age.hours === null ? null : ageOf(age.hours),
      ageMeans: age.means,
      limitSet: c.limitSet,
      pastLimit: c.pastLimit,
      people: c.count === 0 ? [] : await peopleOf(one, check, input.entityId, input.now),
    });
  }
  return ChiefFactsDto.parse({
    entityId: input.entityId,
    companyName: company.name,
    briefingDate: istCalendarDate(input.now),
    checks: facts,
  });
}

/** What a briefing keeps of its facts: check keys and whole numbers only. */
export function briefingFacts(facts: ChiefFactsDto): ChiefBriefingFacts {
  const out: ChiefBriefingFacts = {};
  for (const c of facts.checks) {
    const hours =
      c.age === null ? null : c.age.unit === 'hours' ? c.age.value : c.age.value * 24;
    out[c.check] = { count: c.count, ageHours: hours, pastLimit: c.pastLimit };
  }
  return out;
}
