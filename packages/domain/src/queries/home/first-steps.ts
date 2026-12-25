import {
  DomainError,
  hasGrant,
  HOME_FIRST_STEPS,
  HomeFirstStepsDto,
  type HomeFirstStepDto,
  type HomeOwnLeadsDto,
  type PermissionKey,
  type Principal,
  type Scope,
  type Segment,
  type StaffListGap,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, eq, exists, isNull, sql, type SQL } from 'drizzle-orm';
import { offeredIn } from '../../hr/offered';
import { onStaffSql } from '../../hr/on-staff';
import { istCalendarDate } from '../../numbering/financial-year';
import { takesDeliveries, takesGoodsIn } from '../../procurement/delivery-hub';
import { inForceOn } from '../../tax/in-force';
import { WORKSHOP_DEFAULTS } from '../../workshop-defaults';
import { peopleWithoutTeam } from '../admin/teams';
import { itemHasCurve, itemHasRate, itemOnSale } from '../catalogue/on-sale';
import { listCallerProfiles } from '../crm/caller-profiles';
import { companyPaperGaps } from '../org/paper-gaps';
import { pricesOn } from '../pricing/live-list';
import { oneCompany, type HomeCtx } from './waiting';

// What a company lacks before its first quote, its first purchase and its first day at work
// (docs/runs/phase7/fu-first-morning.md). Every fact asks the condition the command itself asks
// (`takesDeliveries()`, `pricesOn()`, `itemHasRate()`, `offeredIn()`), so what this calls ready the
// command takes; `tests/queries/first-steps.test.ts` runs each command before and after.

type Grant = readonly [PermissionKey, Scope];

const holds = (principal: Principal, ...grants: Grant[]) =>
  grants.some(([key, scope]) => hasGrant(principal.permissions, key, scope));

/** The work a step stops, or that mends it: whoever holds one of its grants is told of it. */
function concerns(principal: Principal) {
  const quotes = holds(principal, ['sales.quote.create', 'own']);
  const buys = holds(principal, ['procurement.po.write', 'entity']);
  const taxes = holds(principal, ['tax.rates.write', 'entity']);
  const catalogue = holds(principal, ['catalogue.write', 'entity']);
  return {
    papers: holds(principal, ['admin.entities.write', 'all'], ['finance.proforma.write', 'entity']),
    tax: quotes || buys || taxes,
    // A split taxes what is sold with its installation: no purchase and no item waits for one.
    split: quotes || taxes,
    items: quotes || buys || catalogue,
    prices:
      holds(principal, ['pricing.read', 'entity']) &&
      (quotes || holds(principal, ['pricing.write', 'entity'])),
    pumps: quotes || catalogue,
    // Hubs and vendors are read with these grants alone.
    buying: buys && holds(principal, ['inventory.stock.read', 'own']),
    staff: holds(principal, ['hr.employee.write', 'all']),
    people: holds(principal, ['admin.users.write', 'all']),
    converters: holds(principal, ['crm.lead.assign', 'team']),
    sources: holds(principal, ['crm.sources.write', 'all']),
  };
}
type Concerns = ReturnType<typeof concerns>;

interface Facts {
  items: number;
  without_rate: number;
  any_rate: boolean;
  no_split: string[];
  pumps: number;
  pump_id: string | null;
  curve: boolean;
  lists: boolean;
  drafts: number;
  tiers_without: string[];
  hub: boolean;
  vendor: boolean;
  shift: boolean;
  leave_type: boolean;
  staff: boolean;
  source: boolean;
  own_staff: boolean;
  is_converter: boolean;
  presence: string;
}

/** A fact only for whom it concerns: for anybody else nothing is read, and nothing is missing. */
const forWhom = (concerned: boolean, fact: SQL, otherwise: SQL): SQL =>
  concerned ? fact : otherwise;

const yes = sql`true`;
const none = sql`0`;

/** The numbers that bring leads in by themselves: what customers write to or call. */
const INCOMING = ['whatsapp', 'ivr', 'missed_call'];

/**
 * Every fact in one statement, unexecuted, so its plan can be read
 * (`tests/spike/first-steps-explain.ts`).
 */
export function firstStepFacts(ctx: HomeCtx, entityId: number, now: Date): SQL {
  const { tx } = ctx;
  const day = istCalendarDate(now);
  const c = concerns(ctx.principal);
  const i = schema.items;
  const pl = schema.priceLists;
  const pli = schema.priceListItems;
  const t = schema.priceTiers;
  const w = schema.warehouses;
  const b = schema.bins;
  const v = schema.vendors;
  const s = schema.shifts;
  const lt = schema.leaveTypes;
  const e = schema.employees;
  const src = schema.ingestSources;
  const ch = schema.entityChannels;
  const cp = schema.callerProfiles;
  const tr = schema.taxRates;
  const cr = schema.compositeSupplyRules;
  const one = { one: sql`1` };
  const segments = sql.join(
    WORKSHOP_DEFAULTS.tax.compositeSegments.map((segment) => sql`(${segment}::text)`),
    sql`, `,
  );
  const k = schema.kits;
  const pump = and(itemOnSale(), eq(i.category, 'pump'));
  // The list a tier's prices come from today, the company's own before the group's
  // (`livePriceList()`), and whether it prices anything on sale.
  const tiers = sql`
    select ${t.name} as name, l.id is not null as in_use,
           l.id is not null and exists (
             select 1 from ${pli}
               left join ${i} on ${i.id} = ${pli.itemId}
               left join ${k} on ${k.id} = ${pli.kitId}
              where ${pli.priceListId} = l.id
                and (${itemOnSale()} or (${k.isActive} and ${k.archivedAt} is null))) as prices
      from ${t}
      left join lateral (
        select ${pl.id} as id from ${pl}
         where ${pl.tierId} = ${t.id} and ${pricesOn(day)}
           and (${pl.entityId} is null or ${pl.entityId} = ${entityId})
         order by ${pl.entityId} nulls last limit 1) l on true
     where ${t.isActive} and ${t.archivedAt} is null`;
  const given = sql`exists (
    select 1 from accounts a join account_entities ae on ae.account_id = a.id
     where a.tier_id = ${t.id} and a.archived_at is null and ae.entity_id = ${entityId})`;
  return sql`
    select
      ${forWhom(c.tax || c.items, sql`(select count(*)::int from ${i} where ${itemOnSale()})`, none)} as items,
      ${forWhom(c.tax, sql`(select count(*)::int from ${i} where ${itemOnSale()} and not ${itemHasRate(tx, day)})`, none)} as without_rate,
      ${forWhom(c.tax, exists(tx.select(one).from(tr).where(inForceOn(tr, day))), yes)} as any_rate,
      ${forWhom(
        c.split,
        sql`(select coalesce(array_agg(g.segment order by g.segment), '{}') from (values ${segments}) g(segment)
              where not exists (select 1 from ${cr} where ${cr.segment} = g.segment and ${inForceOn(cr, day)}))`,
        sql`'{}'::text[]`,
      )} as no_split,
      ${forWhom(c.pumps, sql`(select count(*)::int from ${i} where ${pump})`, none)} as pumps,
      ${forWhom(c.pumps, sql`(select min(${i.id}::text) from ${i} where ${pump})`, sql`null`)} as pump_id,
      ${forWhom(c.pumps, sql`exists (select 1 from ${i} where ${pump} and ${itemHasCurve(tx)})`, yes)} as curve,
      ${forWhom(c.prices, sql`(select coalesce(bool_or(p.prices), false) from (${tiers}) p)`, yes)} as lists,
      ${forWhom(
        c.prices,
        sql`(select count(*)::int from ${pl}
              where ${pl.approvedAt} is null and ${pl.archivedAt} is null
                and (${pl.entityId} is null or ${pl.entityId} = ${entityId}))`,
        none,
      )} as drafts,
      ${forWhom(
        c.prices,
        sql`(select coalesce(array_agg(p.name order by p.name), '{}')
               from (${tiers} and ${given}) p where not p.in_use)`,
        sql`'{}'::text[]`,
      )} as tiers_without,
      ${forWhom(
        c.buying,
        sql`exists (select 1 from ${w} join ${b} on ${b.warehouseId} = ${w.id}
                     where ${takesDeliveries()} and ${takesGoodsIn()})`,
        yes,
      )} as hub,
      ${forWhom(c.buying, exists(tx.select(one).from(v).where(eq(v.isActive, true))), yes)} as vendor,
      ${forWhom(c.staff, exists(tx.select(one).from(s).where(offeredIn(s, entityId))), yes)} as shift,
      ${forWhom(c.staff, exists(tx.select(one).from(lt).where(offeredIn(lt, entityId))), yes)} as leave_type,
      ${forWhom(
        c.staff,
        exists(
          tx
            .select(one)
            .from(e)
            .where(and(eq(e.entityId, entityId), onStaffSql(e.leftOn))),
        ),
        yes,
      )} as staff,
      ${forWhom(
        c.sources,
        sql`(${exists(
          tx
            .select(one)
            .from(src)
            .where(and(eq(src.entityId, entityId), isNull(src.archivedAt))),
        )} or ${exists(
          tx
            .select(one)
            .from(ch)
            .where(
              and(
                eq(ch.entityId, entityId),
                eq(ch.isActive, true),
                sql`${ch.channel} = any(${`{${INCOMING.join(',')}}`}::text[])`,
              ),
            ),
        )})`,
        yes,
      )} as source,
      ${exists(
        tx
          .select(one)
          .from(e)
          .where(
            and(eq(e.entityId, entityId), eq(e.userId, ctx.principal.id), onStaffSql(e.leftOn)),
          ),
      )} as own_staff,
      coalesce(own.is_converter, false) as is_converter,
      coalesce(own.presence, 'away') as presence
    from (select 1) nothing
    left join lateral (
      select ${cp.isConverter} as is_converter, ${cp.presence} as presence from ${cp}
       where ${cp.userId} = ${ctx.principal.id} and ${cp.entityId} = ${entityId}) own on true`;
}

/** The steps that stand, in their order (`HOME_FIRST_STEPS`). */
function stepsOf(c: Concerns, f: Facts): HomeFirstStepDto[] {
  const steps: HomeFirstStepDto[] = [];
  const noSplit = f.no_split as Segment[];
  if (c.tax && (!f.any_rate || f.without_rate > 0 || noSplit.length > 0)) {
    steps.push({
      step: 'gst_rates',
      items: f.items,
      withoutRate: f.without_rate,
      anyRate: f.any_rate,
      noSplit,
    });
  }
  if (c.items && f.items === 0) steps.push({ step: 'items' });
  if (c.prices && (!f.lists || f.tiers_without.length > 0)) {
    steps.push({
      step: 'price_list',
      inUse: f.lists,
      drafts: f.drafts,
      tiersWithout: f.tiers_without,
    });
  }
  if (c.pumps && f.pumps > 0 && !f.curve) {
    steps.push({ step: 'pump_curve', pumps: f.pumps, itemId: f.pumps === 1 ? f.pump_id : null });
  }
  if (c.buying && !f.hub) steps.push({ step: 'hub' });
  if (c.buying && !f.vendor) steps.push({ step: 'vendor' });
  const missing: StaffListGap[] = [
    ...(f.shift ? [] : (['shift'] as const)),
    ...(f.leave_type ? [] : (['leave_type'] as const)),
    ...(f.staff ? [] : (['person'] as const)),
  ];
  if (c.staff && missing.length > 0) steps.push({ step: 'staff_list', missing });
  if (c.sources && !f.source) steps.push({ step: 'lead_sources' });
  return steps;
}

/** The people who have a role in the company besides the Executives, for whoever invites them. */
async function peopleStep(ctx: HomeCtx, entityId: number): Promise<HomeFirstStepDto[]> {
  const uer = schema.userEntityRoles;
  const u = schema.users;
  const r = schema.roles;
  const [row] = await ctx.tx
    .select({
      active: sql<number>`(count(distinct ${u.id}) filter (where ${u.status} = 'active'))::int`,
      invited: sql<number>`(count(distinct ${u.id}) filter (where ${u.status} = 'invited'))::int`,
    })
    .from(uer)
    .innerJoin(u, eq(u.id, uer.userId))
    .innerJoin(r, and(eq(r.id, uer.roleId), sql`${r.key} <> 'executive'`))
    .where(eq(uer.entityId, entityId));
  const { active, invited } = row ?? { active: 0, invited: 0 };
  // Someone whose work suffers without a team; a Store Manager may do without one.
  const alone = (await peopleWithoutTeam(ctx)).filter((p) => p.gap !== 'may_do_without');
  const withoutTeam = new Set(alone.map((p) => p.userId)).size;
  return active > 0 && withoutTeam === 0 ? [] : [{ step: 'people', active, invited, withoutTeam }];
}

/** The staff whose leads a converter takes over, or who take leads themselves. */
const GIVEN_LEADS = ['tele_caller_cc', 'tele_caller_lc', 'store_manager', 'sales_team_lead'];

/**
 * Whether a qualified lead reaches a Lead Converter: somebody is set to take them and has "Taking
 * new leads" on (`qualifiesAsConverter()`). Asked once somebody works on leads there; for the whole
 * company, or for their own team by whoever leads one, as the page Lead converters lists them.
 */
async function converterStep(ctx: HomeCtx, entityId: number): Promise<HomeFirstStepDto[]> {
  const people = await listCallerProfiles(ctx, { entityId });
  if (!people.some((p) => GIVEN_LEADS.includes(p.roleKey))) return [];
  const set = people.filter((p) => p.isConverter);
  if (set.some((p) => p.presence === 'present')) return [];
  // That everybody set is away is the team lead's to know, whom the leads then go to: at the end
  // of a day it is no one else's concern.
  if (set.length > 0 && hasGrant(ctx.principal.permissions, 'crm.lead.assign', 'entity')) return [];
  return [{ step: 'converter', off: set.map((p) => p.name) }];
}

/** Why no new lead comes to the person, where leads are theirs to be given. */
function ownLeads(principal: Principal, f: Facts): HomeOwnLeadsDto | null {
  const converts = principal.roleKey === 'tele_caller_lc';
  if (!converts && principal.roleKey !== 'tele_caller_cc' && !f.is_converter) return null;
  const off = f.presence !== 'present';
  const notSet = converts && !f.is_converter;
  return off || notSet ? { off, notSet } : null;
}

/**
 * What one company still lacks, for one person: the steps that stop their work or are theirs to
 * take, in order. A step is not in the answer once its command would go through, and not for
 * somebody whom it does not concern, for whom nothing of it is read either.
 */
export async function homeFirstSteps(
  ctx: HomeCtx,
  now: Date = new Date(),
): Promise<HomeFirstStepsDto> {
  const entityId = oneCompany(ctx);
  const c = concerns(ctx.principal);
  const [facts] = (await ctx.tx.execute(firstStepFacts(ctx, entityId, now))) as unknown as Facts[];
  if (facts === undefined) throw new DomainError('internal', 'the first steps answered no row');
  const papers = c.papers ? (await companyPaperGaps(ctx, entityId)).missing : [];
  const steps = [
    ...(papers.length === 0 ? [] : [{ step: 'company_details' as const, missing: papers }]),
    ...stepsOf(c, facts),
    ...(c.people ? await peopleStep(ctx, entityId) : []),
    ...(c.converters ? await converterStep(ctx, entityId) : []),
  ];
  const place = (s: HomeFirstStepDto) => HOME_FIRST_STEPS.indexOf(s.step);
  return HomeFirstStepsDto.parse({
    entityId,
    steps: steps.sort((x, y) => place(x) - place(y)),
    ownLeads: ownLeads(ctx.principal, facts),
    onStaffList: ctx.principal.roleKey === 'executive' ? null : facts.own_staff,
  });
}
