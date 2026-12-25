import { z } from 'zod';
import { QuoteRowDto } from './quote';
import { OrderWithoutPricesRowDto } from './order-without-prices';
import { SalesOrderRowDto } from './sales-order';
import {
  AccountTypeSchema,
  ActivityTypeSchema,
  ContactRoleSchema,
  CustomerLanguageSchema,
  OpportunityStateSchema,
  SiteTypeSchema,
  type ActivityType,
} from '../crm/enums';
import { E164Schema } from '../crm/phone';
import { SizingKindSchema } from '../crm/sizing';
import { SizingReviewGapSchema } from './sizing';
import { EntityIdSchema, IdSchema } from '../ids';
import { ConsentDto } from '../commands/crm/customer';
import { TagDto } from '../commands/crm/tags';
import { TaskDto } from '../commands/crm/tasks';
import { pageOf } from './reads';
import { SearchTextSchema } from './search-text';

/** Account 360 (`/customers/[accountId]`): the customer as one company deals with them. */
export const LoadAccount360Input = z
  .object({ accountId: IdSchema, entityId: EntityIdSchema.optional() })
  .strict();
export type LoadAccount360Input = z.input<typeof LoadAccount360Input>;

export const ContactPhoneDto = z
  .object({
    id: IdSchema,
    e164: E164Schema,
    isPrimary: z.boolean(),
    isWhatsapp: z.boolean(),
    /** The number is on the do-not-disturb list, by whichever record says so (`app.phone_on_dnd()`). */
    isDnd: z.boolean(),
  })
  .strict();
export type ContactPhoneDto = z.infer<typeof ContactPhoneDto>;

export const CustomerContactDto = z
  .object({
    id: IdSchema,
    role: ContactRoleSchema,
    name: z.string(),
    email: z.string().nullable(),
    preferredLanguage: CustomerLanguageSchema,
    phones: z.array(ContactPhoneDto),
  })
  .strict();
export type CustomerContactDto = z.infer<typeof CustomerContactDto>;

export const CustomerSiteDto = z
  .object({
    id: IdSchema,
    type: SiteTypeSchema,
    address: z.string().nullable(),
    village: z.string().nullable(),
    tehsil: z.string().nullable(),
    district: z.string().nullable(),
    pin: z.string().nullable(),
    /** The PIN is not in the PIN code master: the site waits for someone to check it (CRM-02). */
    pinNeedsReview: z.boolean(),
    stateCode: z.string().nullable(),
    lat: z.number().nullable(),
    lng: z.number().nullable(),
  })
  .strict();
export type CustomerSiteDto = z.infer<typeof CustomerSiteDto>;

export const CustomerLeadDto = z
  .object({
    id: IdSchema,
    pipelineName: z.string(),
    stageName: z.string(),
    state: OpportunityStateSchema,
    ownerId: IdSchema.nullable(),
    ownerName: z.string().nullable(),
    /** Where the lead's place is and when it came, which tell two of one kind of work apart. */
    village: z.string().nullable(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
    tags: z.array(z.object({ id: IdSchema, name: z.string() }).strict()),
    /** The kinds whose newest sizing is outside its limits with nobody to review it, and why. */
    unreviewedSizings: z.array(
      z.object({ kind: SizingKindSchema, why: SizingReviewGapSchema }).strict(),
    ),
  })
  .strict();
export type CustomerLeadDto = z.infer<typeof CustomerLeadDto>;

export const CustomerTaskDto = TaskDto.extend({ assigneeName: z.string().nullable() }).strict();
export type CustomerTaskDto = z.infer<typeof CustomerTaskDto>;

/** A value of a timeline row's payload: an id, a code, a count or a short label. */
export const ActivityValueSchema = z.union([z.string(), z.number(), z.boolean(), z.null()]);

export const ActivityDto = z
  .object({
    id: IdSchema,
    type: ActivityTypeSchema,
    opportunityId: IdSchema.nullable(),
    actorId: IdSchema,
    actorName: z.string().nullable(),
    payload: z.record(z.string(), ActivityValueSchema),
    body: z.string().nullable(),
    createdAt: z.iso.datetime(),
  })
  .strict();
export type ActivityDto = z.infer<typeof ActivityDto>;

export const TimelinePageDto = pageOf(ActivityDto);
export type TimelinePageDto = z.infer<typeof TimelinePageDto>;

/**
 * The kinds of row a customer's history is filtered by, each with the rows it holds; every type is
 * of one kind.
 */
export const TIMELINE_KINDS = {
  calls: ['call_logged'],
  notes: ['note'],
  tasks: ['task_created', 'task_done', 'task_rescheduled', 'task_cancelled'],
  leads: [
    'lead_created',
    'enquiry_repeated',
    'stage_moved',
    'assigned',
    'nurtured',
    'reopened',
    'won',
    'lost',
    'sizing_recorded',
    'tagged',
    'untagged',
    'leads_merged',
  ],
  details: [
    'customer_updated',
    'site_updated',
    'consent_recorded',
    'consent_withdrawn',
    'customers_merged',
    'customer_unmerged',
  ],
} as const satisfies Record<string, readonly ActivityType[]>;
export type TimelineKind = keyof typeof TIMELINE_KINDS;
export const TimelineKindSchema = z.enum(
  Object.keys(TIMELINE_KINDS) as [TimelineKind, ...TimelineKind[]],
);

/** A page of a customer's timeline in one company, or of one lead's, newest first. */
export const ListTimelineInput = z
  .object({
    entityId: EntityIdSchema,
    accountId: IdSchema.optional(),
    opportunityId: IdSchema.optional(),
    kind: TimelineKindSchema.optional(),
    /** Words in a note, a person's name, a call's outcome or a tag. */
    q: SearchTextSchema.optional(),
    cursor: z.string().max(512).optional(),
    limit: z.number().int().min(1).max(100).default(25),
  })
  .strict()
  .refine((v) => (v.accountId === undefined) !== (v.opportunityId === undefined), {
    error: 'name a customer or a lead',
  });
export type ListTimelineInput = z.input<typeof ListTimelineInput>;

export const Account360Dto = z
  .object({
    account: z
      .object({
        id: IdSchema,
        name: z.string(),
        type: AccountTypeSchema,
        gstin: z.string().nullable(),
        billingStateCode: z.string().nullable(),
        /** The price tier the customer's quotes are priced from (PRICE-1); null until set. */
        tierId: IdSchema.nullable(),
        /** Its name, for a caller who reads the price tiers (`pricing.read`). */
        tierName: z.string().nullable(),
      })
      .strict(),
    entityId: EntityIdSchema,
    /** The other companies of the request where the caller reads this customer. */
    otherEntityIds: z.array(EntityIdSchema),
    ownerId: IdSchema.nullable(),
    ownerName: z.string().nullable(),
    /** Whether the caller may change the customer (their customer write scope covers it). */
    canEdit: z.boolean(),
    /** Whether the caller may add tasks and tags on the customer's leads. */
    canWorkLeads: z.boolean(),
    /** Whether the caller may make tags (`crm.lead.assign`). */
    canManageTags: z.boolean(),
    /** Whether they may take a tag of the whole group off the list: in a request for every company. */
    canArchiveGroupTags: z.boolean(),
    /** Whether the caller may set the customer's price tier (`crm.account.tier.set`). */
    canSetTier: z.boolean(),
    /**
     * Whether the caller may make the customer a dealer, or a dealer another kind of customer
     * (`sales.credit.write` at company scope besides the customer write scope, DOM-1).
     */
    canChangeDealer: z.boolean(),
    /** Whether the caller reads leads, so the page names the customer's leads and quotes at all. */
    readsLeads: z.boolean(),
    /** Whether the caller may make a quote on the customer's leads (`sales.quote.create`). */
    canQuote: z.boolean(),
    /** The customer's newest quotes in this company (`sales.quote.*`, read with their leads). */
    quotes: z.array(QuoteRowDto),
    /**
     * Whether the caller may make a dealer's order without a quote here: the customer is a dealer
     * and the caller's `sales.order.create` scope covers the relationship.
     */
    canOrder: z.boolean(),
    /** The customer's newest orders in this company (read with their leads, or with the dealer). */
    orders: z.array(SalesOrderRowDto),
    /**
     * The same for whoever dispatches for the company and does not read every order's amounts:
     * their orders without a price, in place of `orders`, which is then empty; null for anyone else.
     */
    ordersWithoutPrices: z.array(OrderWithoutPricesRowDto).nullable(),
    contacts: z.array(CustomerContactDto),
    /**
     * Whether a contact of the customer has withdrawn consent to calls and given none since
     * (CRM-10): their numbers stay readable but are not offered for a call.
     */
    callConsentWithdrawn: z.boolean(),
    /**
     * Whether the customer's numbers may not be called by the dial rules (`app.call_opt_out()`,
     * design phase2 §5.2): `callConsentWithdrawn`, or anyone holding one of the numbers on another
     * customer withdrew consent to calls. The numbers are then never offered as a call link.
     */
    callOptOut: z.boolean(),
    /**
     * Whether an erasure of one of the customer's people waits for an open order
     * (`app.customer_erasure_waits()`): nothing new is written about them but what it needs.
     */
    erasureWaits: z.boolean(),
    sites: z.array(CustomerSiteDto),
    leads: z.array(CustomerLeadDto),
    tasks: z.array(CustomerTaskDto),
    consents: z.array(ConsentDto),
    /** The live tags that may go on the customer's leads in this company. */
    tags: z.array(TagDto),
    timeline: TimelinePageDto,
  })
  .strict();
export type Account360Dto = z.infer<typeof Account360Dto>;

/** The caller's open tasks, soonest due first. */
export const ListMyTasksInput = z
  .object({
    cursor: z.string().max(512).optional(),
    limit: z.number().int().min(1).max(100).default(50),
  })
  .strict();
export type ListMyTasksInput = z.input<typeof ListMyTasksInput>;

export const MyTaskDto = TaskDto.extend({ accountName: z.string() }).strict();
export type MyTaskDto = z.infer<typeof MyTaskDto>;

export const MyTaskPageDto = pageOf(MyTaskDto);
export type MyTaskPageDto = z.infer<typeof MyTaskPageDto>;
