import {
  ConsentDto,
  DomainError,
  hasGrant,
  TagDto,
  TaskDto,
  type Account360Dto,
  type CustomerTaskDto,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, asc, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { accountSalesOrders } from '../sales/list-orders';
import { accountQuotes } from '../sales/list-quotes';
import {
  accountOrdersWithoutPrices,
  seesOrdersWithoutPrices,
} from '../sales/orders-without-prices';
import { requestCoversAllCompanies } from '../tax/tax-settings';
import { phoneOnDndSql } from '../calls/consent';
import { unreviewedSizings } from './latest-sizing';

/*
 * What a customer's page is made of, each part a read of its own under the caller's policies, for
 * the page as a whole (`loadAccount360()`) and for its views one at a time (`customer-page.ts`).
 * Each query checks that the caller may read customers first; nothing here does.
 */

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/** The orders a customer's page is told of. */
const ORDERS_SHOWN = 20;

/** The customer as one company deals with them. */
export interface CustomerHere {
  entityId: number;
  ownerId: string | null;
  ownerName: string | null;
  teamId: string | null;
  account: {
    id: string;
    name: string;
    type: string;
    gstin: string | null;
    billingStateCode: string | null;
    tierId: string | null;
  };
  tierName: string | null;
}

/**
 * The customer in the company asked for, or else the first where the caller reads them, with the
 * other companies of the request that deal with them too. One the caller cannot read there is not
 * found, whether or not there is one.
 */
export async function customerIn(
  ctx: Ctx,
  input: { accountId: string; entityId?: number | undefined },
): Promise<{ here: CustomerHere; otherEntityIds: number[] }> {
  const a = schema.accounts;
  const ae = schema.accountEntities;
  const p = schema.principals;
  const relationships = await ctx.tx
    .select({
      entityId: ae.entityId,
      ownerId: ae.ownerId,
      ownerName: p.displayName,
      teamId: ae.teamId,
      account: {
        id: a.id,
        name: a.name,
        type: a.type,
        gstin: a.gstin,
        billingStateCode: a.billingStateCode,
        tierId: a.tierId,
      },
      tierName: schema.priceTiers.name,
    })
    .from(ae)
    .innerJoin(a, eq(a.id, ae.accountId))
    .leftJoin(schema.priceTiers, eq(schema.priceTiers.id, a.tierId))
    .leftJoin(p, eq(p.id, ae.ownerId))
    .where(
      and(
        eq(ae.accountId, input.accountId),
        inArray(ae.entityId, [...ctx.entityIds]),
        isNull(a.archivedAt),
      ),
    )
    .orderBy(asc(ae.entityId));
  const here =
    input.entityId === undefined
      ? relationships[0]
      : relationships.find((r) => r.entityId === input.entityId);
  if (here === undefined) {
    throw new DomainError('not_found', `account ${input.accountId} is not visible`, {
      reason: 'account_missing',
    });
  }
  return {
    here,
    otherEntityIds: relationships.map((r) => r.entityId).filter((e) => e !== here.entityId),
  };
}

/** The tier's name for a caller who reads the price tiers (`pricing.read`); null otherwise. */
export const tierNameOf = (ctx: Ctx, here: CustomerHere): string | null =>
  hasGrant(ctx.principal.permissions, 'pricing.read', 'own') ? here.tierName : null;

/** What the caller may do with the customer here; the commands check it again. */
export async function customerRights(
  ctx: Ctx,
  here: CustomerHere,
): Promise<
  Pick<
    Account360Dto,
    | 'canEdit'
    | 'canWorkLeads'
    | 'canManageTags'
    | 'canArchiveGroupTags'
    | 'canSetTier'
    | 'canChangeDealer'
    | 'readsLeads'
    | 'canQuote'
    | 'canOrder'
  >
> {
  const coversGroup = await requestCoversAllCompanies(ctx);
  const perms = ctx.principal.permissions;
  const covers = (key: 'crm.account.write' | 'sales.order.create') =>
    hasGrant(perms, key, 'entity') ||
    (hasGrant(perms, key, 'team') &&
      here.teamId !== null &&
      here.teamId === ctx.principal.teamId) ||
    (hasGrant(perms, key, 'own') && here.ownerId === ctx.principal.id);
  const canEdit = covers('crm.account.write');
  const canManageTags = hasGrant(perms, 'crm.lead.assign', 'own');
  return {
    canEdit,
    canWorkLeads: hasGrant(perms, 'crm.lead.write', 'own'),
    canManageTags,
    canArchiveGroupTags: canManageTags && coversGroup,
    // A tier decides every price the customer is quoted: an Executive's (`crm.account.tier.set`).
    canSetTier: hasGrant(perms, 'pricing.write', 'all') && canEdit,
    // Whether a customer is a dealer decides their credit check: the Executive's (owner, 13-10-2026).
    canChangeDealer: hasGrant(perms, 'sales.credit.write', 'entity') && canEdit,
    readsLeads: hasGrant(perms, 'crm.lead.read', 'own'),
    canQuote: hasGrant(perms, 'sales.quote.create', 'own'),
    canOrder: here.account.type === 'dealer' && covers('sales.order.create'),
  };
}

/**
 * The customer's newest quotes in this company, read with their leads, and their orders, read with
 * their leads or, for a dealer's own order, with the dealer; for whoever sends them without reading
 * every one, without a price.
 */
export async function salesWith(
  ctx: Ctx,
  here: CustomerHere,
): Promise<Pick<Account360Dto, 'quotes' | 'orders' | 'ordersWithoutPrices'>> {
  const { entityId } = here;
  const accountId = here.account.id;
  const readsLeads = hasGrant(ctx.principal.permissions, 'crm.lead.read', 'own');
  const quotes = readsLeads ? await accountQuotes(ctx, accountId, entityId) : [];
  if (!seesOrdersWithoutPrices(ctx.principal)) {
    const orders = await accountSalesOrders(ctx, accountId, entityId, ORDERS_SHOWN);
    return { quotes, orders, ordersWithoutPrices: null };
  }
  const ordersWithoutPrices = await accountOrdersWithoutPrices(ctx, {
    entityId,
    accountId,
    limit: ORDERS_SHOWN,
  });
  return { quotes, orders: [], ordersWithoutPrices };
}

/** The people of the customer, the owner first, each with their numbers. */
export async function contactsWith(ctx: Ctx, accountId: string) {
  const ac = schema.accountContacts;
  const c = schema.contacts;
  const ph = schema.contactPhones;
  const contacts = await ctx.tx
    .select({
      id: c.id,
      role: ac.role,
      name: c.name,
      email: c.email,
      preferredLanguage: c.preferredLanguage,
    })
    .from(ac)
    .innerJoin(c, eq(c.id, ac.contactId))
    .where(and(eq(ac.accountId, accountId), isNull(c.archivedAt)))
    .orderBy(sql`${ac.role} <> 'owner'`, asc(c.name));
  const phones = await ctx.tx
    .select({
      id: ph.id,
      contactId: ph.contactId,
      e164: ph.e164,
      isPrimary: ph.isPrimary,
      isWhatsapp: ph.isWhatsapp,
      isDnd: phoneOnDndSql(ph.id),
    })
    .from(ph)
    .innerJoin(ac, eq(ac.contactId, ph.contactId))
    .where(eq(ac.accountId, accountId))
    .orderBy(desc(ph.isPrimary), asc(ph.createdAt), asc(ph.id));
  return contacts.map((contact) => ({
    ...contact,
    phones: phones
      .filter((phone) => phone.contactId === contact.id)
      .map(({ id, e164, isPrimary, isWhatsapp, isDnd }) => ({
        id,
        e164,
        isPrimary,
        isWhatsapp,
        isDnd,
      })),
  }));
}

/** The customer's places, the oldest first. */
export async function sitesOf(ctx: Ctx, accountId: string) {
  const cs = schema.customerSites;
  const sites = await ctx.tx
    .select()
    .from(cs)
    .where(and(eq(cs.accountId, accountId), isNull(cs.archivedAt)))
    .orderBy(asc(cs.createdAt), asc(cs.id));
  return sites.map((s) => ({
    id: s.id,
    type: s.type,
    address: s.address,
    village: s.village,
    tehsil: s.tehsil,
    district: s.district,
    pin: s.pin,
    pinNeedsReview: s.pinNeedsReview,
    stateCode: s.stateCode,
    lat: s.lat === null ? null : Number(s.lat),
    lng: s.lng === null ? null : Number(s.lng),
  }));
}

/** The customer's leads here with their tags, the newest change first. */
export async function leadsWith(ctx: Ctx, here: CustomerHere) {
  const o = schema.opportunities;
  const pl = schema.pipelines;
  const ps = schema.pipelineStages;
  const p = schema.principals;
  const cs = schema.customerSites;
  const ot = schema.opportunityTags;
  const tg = schema.tags;
  const leads = await ctx.tx
    .select({
      id: o.id,
      pipelineName: pl.name,
      stageName: ps.name,
      state: o.state,
      ownerId: o.ownerId,
      ownerName: p.displayName,
      village: cs.village,
      createdAt: o.createdAt,
      updatedAt: o.updatedAt,
    })
    .from(o)
    .innerJoin(pl, eq(pl.id, o.pipelineId))
    .innerJoin(ps, eq(ps.id, o.stageId))
    .leftJoin(p, eq(p.id, o.ownerId))
    .leftJoin(cs, eq(cs.id, o.siteId))
    .where(
      and(eq(o.accountId, here.account.id), eq(o.entityId, here.entityId), isNull(o.archivedAt)),
    )
    .orderBy(desc(o.updatedAt), desc(o.id))
    .limit(50);
  const tags = await ctx.tx
    .select({ opportunityId: ot.opportunityId, id: tg.id, name: tg.name })
    .from(ot)
    .innerJoin(tg, eq(tg.id, ot.tagId))
    .innerJoin(o, eq(o.id, ot.opportunityId))
    .where(and(eq(o.accountId, here.account.id), eq(ot.entityId, here.entityId)))
    .orderBy(asc(tg.name));
  const unreviewed = await unreviewedSizings(
    ctx.tx,
    here.entityId,
    leads.map((l) => l.id),
  );
  return leads.map((l) => ({
    ...l,
    createdAt: l.createdAt.toISOString(),
    updatedAt: l.updatedAt.toISOString(),
    tags: tags.filter((x) => x.opportunityId === l.id).map(({ id, name }) => ({ id, name })),
    unreviewedSizings: unreviewed
      .filter((x) => x.opportunityId === l.id)
      .map(({ kind, why }) => ({ kind, why })),
  }));
}

/** The open tasks on the customer here, the soonest due first. */
export async function openTasksWith(ctx: Ctx, here: CustomerHere): Promise<CustomerTaskDto[]> {
  const t = schema.tasks;
  const p = schema.principals;
  const tasks = await ctx.tx
    .select({ task: t, assigneeName: p.displayName })
    .from(t)
    .leftJoin(p, eq(p.id, t.assigneeId))
    .where(
      and(eq(t.accountId, here.account.id), eq(t.entityId, here.entityId), eq(t.state, 'open')),
    )
    .orderBy(asc(t.dueAt), asc(t.id))
    .limit(50);
  return tasks.map((x) => ({ ...taskDto(x.task), assigneeName: x.assigneeName }));
}

/** What the people of the customer agreed to, the newest first. */
export async function consentsOf(ctx: Ctx, accountId: string): Promise<ConsentDto[]> {
  const con = schema.consents;
  const ac = schema.accountContacts;
  const consents = await ctx.tx
    .select({ consent: con, readableEvidence: schema.files.id })
    .from(con)
    .innerJoin(ac, eq(ac.contactId, con.contactId))
    // The proof file under the files policies: null when the caller may not open it.
    .leftJoin(schema.files, eq(schema.files.id, con.evidenceFileId))
    .where(eq(ac.accountId, accountId))
    .orderBy(desc(con.givenAt), desc(con.id));
  return consents.map((x) => consentDto(x.consent, x.readableEvidence));
}

/** The live tags that may go on a lead of the company: its own and the group's. */
export async function tagsFor(ctx: Ctx, entityId: number) {
  const t = schema.tags;
  const rows = await ctx.tx
    .select()
    .from(t)
    .where(and(isNull(t.archivedAt), or(eq(t.entityId, entityId), isNull(t.entityId))))
    .orderBy(asc(t.name))
    .limit(200);
  return rows.map((row) =>
    TagDto.parse({
      id: row.id,
      entityId: row.entityId,
      name: row.name,
      archivedAt: null,
    }),
  );
}

export function taskDto(row: typeof schema.tasks.$inferSelect): TaskDto {
  return TaskDto.parse({
    id: row.id,
    entityId: row.entityId,
    opportunityId: row.opportunityId,
    accountId: row.accountId,
    assigneeId: row.assigneeId,
    teamId: row.teamId,
    kind: row.kind,
    title: row.title,
    routedReason: row.routedReason,
    dueAt: row.dueAt.toISOString(),
    state: row.state,
    doneAt: row.doneAt?.toISOString() ?? null,
    updatedAt: row.updatedAt.toISOString(),
  });
}

function consentDto(
  row: typeof schema.consents.$inferSelect,
  readableEvidence: string | null,
): ConsentDto {
  return ConsentDto.parse({
    id: row.id,
    contactId: row.contactId,
    channel: row.channel,
    purpose: row.purpose,
    source: row.source,
    textVersion: row.textVersion,
    givenAt: row.givenAt.toISOString(),
    withdrawnAt: row.withdrawnAt?.toISOString() ?? null,
    hasEvidence: row.evidenceFileId !== null,
    evidenceFileId: readableEvidence,
  });
}
