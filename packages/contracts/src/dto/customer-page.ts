import { z } from 'zod';
import { ConsentDto } from '../commands/crm/customer';
import { TagDto } from '../commands/crm/tags';
import { AccountTypeSchema } from '../crm/enums';
import { EntityIdSchema, IdSchema } from '../ids';
import {
  Account360Dto,
  CustomerContactDto,
  CustomerLeadDto,
  CustomerSiteDto,
  CustomerTaskDto,
} from './customer';
import { CustomerWorkDto } from './customer-list';
import { CallBlockSchema } from './lead-list';

/*
 * A customer's page, a view at a time (vs-customers point 13): the header with every view, and the
 * view that is open. The papers, the loans and the projects are read where they were, and the
 * history is `ListTimelineInput`'s.
 */

/** Which customer, as which company deals with them. */
export const LoadCustomerInput = z
  .object({ accountId: IdSchema, entityId: EntityIdSchema.optional() })
  .strict();
export type LoadCustomerInput = z.input<typeof LoadCustomerInput>;

const whole = Account360Dto.shape;

/** Who the customer is, who looks after them, what waits, how to call, and what the reader may do. */
export const CustomerHeaderDto = z
  .object({
    accountId: IdSchema,
    entityId: EntityIdSchema,
    otherEntityIds: whole.otherEntityIds,
    name: z.string(),
    type: AccountTypeSchema,
    village: z.string().nullable(),
    owner: z.object({ id: IdSchema, name: z.string().nullable() }).strict().nullable(),
    /** The most pressing thing open, as their row of the list has it, and how many are. */
    open: CustomerWorkDto.nullable(),
    openCount: z.number().int().min(0),
    /** Why their number cannot be called; null when it can. */
    callBlock: CallBlockSchema.nullable(),
    /** The open lead a call would be logged on; null when the reader may call for none. */
    callLeadId: IdSchema.nullable(),
    erasureWaits: whole.erasureWaits,
    canEdit: whole.canEdit,
    canWorkLeads: whole.canWorkLeads,
    canSetTier: whole.canSetTier,
    canChangeDealer: whole.canChangeDealer,
    canManageTags: whole.canManageTags,
    canArchiveGroupTags: whole.canArchiveGroupTags,
    readsLeads: whole.readsLeads,
    canQuote: whole.canQuote,
    canOrder: whole.canOrder,
  })
  .strict();
export type CustomerHeaderDto = z.infer<typeof CustomerHeaderDto>;

/** What is open now, what waits longest first, with who to call and where. */
export const CustomerOpenDto = z
  .object({
    work: z.array(CustomerWorkDto),
    tasks: z.array(CustomerTaskDto),
    contact: z
      .object({ id: IdSchema, name: z.string(), phoneLast4: z.string().nullable() })
      .strict()
      .nullable(),
    site: CustomerSiteDto.nullable(),
    /** Every lead of theirs here, the closed ones too, the newest change first. */
    leads: z.array(CustomerLeadDto),
  })
  .strict();
export type CustomerOpenDto = z.infer<typeof CustomerOpenDto>;

/** Their quotes and orders; for a dispatcher, the orders without a price in place of both. */
export const CustomerSalesDto = z
  .object({
    quotes: whole.quotes,
    orders: whole.orders,
    ordersWithoutPrices: whole.ordersWithoutPrices,
  })
  .strict();
export type CustomerSalesDto = z.infer<typeof CustomerSalesDto>;

/** The people, the places, what was agreed to, and the customer's details. */
export const CustomerPeopleDto = z
  .object({
    contacts: z.array(CustomerContactDto),
    callOptOut: whole.callOptOut,
    sites: z.array(CustomerSiteDto),
    consents: z.array(ConsentDto),
    details: whole.account.pick({
      gstin: true,
      billingStateCode: true,
      tierId: true,
      tierName: true,
    }),
    /** Every lead of theirs here with its tags, the newest change first, and the tags that may go on one. */
    leads: z.array(
      CustomerLeadDto.pick({
        id: true,
        pipelineName: true,
        village: true,
        createdAt: true,
        tags: true,
      }),
    ),
    tags: z.array(TagDto),
  })
  .strict();
export type CustomerPeopleDto = z.infer<typeof CustomerPeopleDto>;
