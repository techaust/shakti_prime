import {
  CHIEF_CHECK_KEYS,
  ChiefCheckDto,
  hasGrant,
  type ChiefCheckKey,
  type ChiefCheckTime,
  type PermissionKey,
  type Principal,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
import { moneyFromPaise, toPaise } from '../../money/paise';
import { istCalendarDate } from '../../numbering/financial-year';
import {
  heldOrdersSql,
  quotesLapsingSql,
  receivedBetweenSql,
  vouchersWaitingSql,
} from '../../queries/home/home';
import { LATEST_EWAY_VALID_UNTIL, lapsingDispatchWhere } from '../../queries/inventory/dispatch';
import { WORKSHOP_DEFAULTS } from '../../workshop-defaults';

// The Chief of Staff's six checks (AG3, docs/runs/phase6/ag3-chief-of-staff.md point 2): one
// deterministic module with two callers, the 08:00 run as `agent:chief` and the home card as its
// viewer. Each check answers, per company of the request, how many items wait, when the oldest
// began (or when the first lapses), whether a limit is set and how many are past it. A check runs
// only when the principal holds every grant it names at company scope or wider, so a check it may
// not run is absent, never zero; row security decides the rows. No check refuses a principal by
// kind. Each calls its owner's query or builder (RP1a's figures, D2's lapsing list) and copies
// none; the unassigned leads' figure is new and lives here.

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/** The grants each check needs, each at company scope or wider (point 2). */
export const CHECK_GRANTS: Readonly<Record<ChiefCheckKey, readonly PermissionKey[]>> = {
  leads_unassigned: ['crm.lead.read'],
  quotes_expiring: ['crm.lead.read'],
  orders_credit_held: ['crm.lead.read', 'crm.account.read'],
  eway_lapsing: ['inventory.stock.read'],
  vouchers_waiting: ['finance.read'],
  cash_received: ['finance.read'],
};

/** Whether `principal` may run `check`: every grant it names, at company scope or wider. */
export function mayRunCheck(principal: Principal, check: ChiefCheckKey): boolean {
  return CHECK_GRANTS[check].every((key) => hasGrant(principal.permissions, key, 'entity'));
}

const idList = (ids: readonly number[]) => sql`${`{${ids.join(',')}}`}::int[]`;

/** An open lead nobody owns, over the alias `o`. */
export const UNASSIGNED_LEAD = sql`o.state = 'open' and o.archived_at is null and o.owner_id is null`;

/**
 * Check 1: the open leads nobody owns per company, the oldest by when it came in, and those past
 * their pipeline's first-contact limit since they came in (`first_contact_sla_minutes`); whether
 * any pipeline of the company sets a limit at all. Served by `opportunities_entity_owner_idx`.
 */
export function unassignedLeadsSql(entityIds: readonly number[], now: Date) {
  const at = now.toISOString();
  return sql`
    select e.id as entity_id, s.n, s.at, s.past,
           exists (select 1 from pipelines p2
                    where p2.first_contact_sla_minutes is not null and p2.archived_at is null
                      and (p2.entity_id is null or p2.entity_id = e.id)) as limit_set
      from unnest(${idList(entityIds)}) as e(id)
      cross join lateral (
        select count(*)::int as n, min(o.created_at) as at,
               (count(*) filter (where pl.first_contact_sla_minutes is not null
                                   and o.created_at + make_interval(mins => pl.first_contact_sla_minutes)
                                       <= ${at}::timestamptz))::int as past
          from opportunities o
          join pipelines pl on pl.id = o.pipeline_id
         where o.entity_id = e.id and ${UNASSIGNED_LEAD}) s`;
}

/**
 * Check 4: the dispatches on the road whose latest e-way bill lapses within the warning hours, or
 * has lapsed (D2's lapsing list, `lapsingDispatchWhere`), per company, the first to lapse and
 * those already lapsed.
 */
export function ewayLapsingSql(entityIds: readonly number[], now: Date) {
  return sql`
    select l.entity_id, count(*)::int as n, min(l.valid_until) as at,
           (count(*) filter (where l.valid_until <= ${now.toISOString()}::timestamptz))::int as past
      from (select d.entity_id, ${LATEST_EWAY_VALID_UNTIL} as valid_until
              from dispatches d
             where d.entity_id = any(${idList(entityIds)}) and ${lapsingDispatchWhere(now)}) l
     group by l.entity_id`;
}

/** The seven whole days before today in India, as calendar dates (`from` up to the day before `to`). */
export function cashWindow(now: Date): { from: string; to: string } {
  const today = istCalendarDate(now);
  const [y = 0, m = 1, d = 1] = today.split('-').map(Number);
  const day = (offset: number) =>
    new Date(Date.UTC(y, m - 1, d + offset)).toISOString().slice(0, 10);
  return { from: day(-7), to: today };
}

/** The company's cash floor in paise, or null with none set (`WORKSHOP_DEFAULTS.briefing`). */
export function cashFloorPaise(entityId: number): bigint | null {
  const rupees = WORKSHOP_DEFAULTS.briefing.cashFloorRupeesByCompany[entityId];
  return rupees === undefined ? null : BigInt(Math.round(rupees)) * 100n;
}

interface Row {
  entity_id: number;
  n: number;
  at: Date | string | null;
  past?: number | null;
  limit_set?: boolean;
}

const iso = (v: Date | string | null | undefined): string | null =>
  v === null || v === undefined ? null : new Date(v).toISOString();

interface Shape {
  time: ChiefCheckTime;
  /** Whether the check has a limit at all; null when the row says (`limit_set`). */
  limit: boolean | null;
  query: (entityIds: readonly number[], now: Date) => SQL;
}

/** Checks 1 to 5: one query each over every company of the request. */
const COUNTED: Readonly<Record<Exclude<ChiefCheckKey, 'cash_received'>, Shape>> = {
  leads_unassigned: { time: 'since', limit: null, query: unassignedLeadsSql },
  // A quote's own validity is its limit: the figure counts those still open before it.
  quotes_expiring: {
    time: 'until',
    limit: true,
    query: (ids, now) => sql`select r.entity_id, r.n, r.at, 0 as past
                               from (${quotesLapsingSql(ids, now)}) r`,
  },
  orders_credit_held: {
    time: 'since',
    limit: false,
    query: (ids) => sql`select h.entity_id, h.held_orders as n, h.oldest_held_at as at
                          from (${heldOrdersSql(ids)}) h`,
  },
  eway_lapsing: { time: 'until', limit: true, query: ewayLapsingSql },
  vouchers_waiting: { time: 'since', limit: false, query: (ids) => vouchersWaitingSql(ids) },
};

function counted(
  check: Exclude<ChiefCheckKey, 'cash_received'>,
  shape: Shape,
  rows: readonly Row[],
  entityId: number,
): ChiefCheckDto {
  const r = rows.find((x) => x.entity_id === entityId);
  const limitSet = shape.limit ?? r?.limit_set === true;
  return ChiefCheckDto.parse({
    check,
    entityId,
    count: r?.n ?? 0,
    at: r !== undefined && r.n > 0 ? iso(r.at) : null,
    time: shape.time,
    limitSet,
    pastLimit: limitSet ? (r?.past ?? 0) : null,
    received: null,
    floor: null,
  });
}

/**
 * The checks `principal` may run, per company of the request, in the card's order; `only` keeps
 * to some of them (the Chief's narrative keeps to its own four). Read under the caller's own
 * grants and row security.
 */
export async function runChiefChecks(
  ctx: Ctx,
  now: Date,
  only: readonly ChiefCheckKey[] = CHIEF_CHECK_KEYS,
): Promise<ChiefCheckDto[]> {
  const out: ChiefCheckDto[] = [];
  for (const check of CHIEF_CHECK_KEYS) {
    if (!only.includes(check) || !mayRunCheck(ctx.principal, check)) continue;
    if (check === 'cash_received') {
      const { from, to } = cashWindow(now);
      const rows = (await ctx.tx.execute(
        receivedBetweenSql(ctx.entityIds, from, to),
      )) as unknown as {
        entity_id: number;
        received: string;
        receipts: number;
      }[];
      for (const entityId of ctx.entityIds) {
        const r = rows.find((x) => x.entity_id === entityId);
        const received = r?.received ?? '0.00';
        const floor = cashFloorPaise(entityId);
        const below = floor !== null && toPaise(received) < floor;
        out.push(
          ChiefCheckDto.parse({
            check,
            entityId,
            count: r?.receipts ?? 0,
            at: null,
            time: 'since',
            limitSet: floor !== null,
            pastLimit: floor === null ? null : below ? 1 : 0,
            received,
            floor: floor === null ? null : moneyFromPaise(floor),
          }),
        );
      }
      continue;
    }
    const shape = COUNTED[check];
    const rows = (await ctx.tx.execute(shape.query(ctx.entityIds, now))) as unknown as Row[];
    for (const entityId of ctx.entityIds) out.push(counted(check, shape, rows, entityId));
  }
  return out;
}
