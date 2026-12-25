import { z } from 'zod';
import { AccountTypeSchema } from '../crm/enums';
import { EntityIdSchema, IdSchema } from '../ids';
import { ProjectStateSchema } from '../projects/enums';
import { CallBlockSchema } from './lead-list';
import { LeadWaitDto } from './lead-page';
import { listSortOf } from './list-sort';
import { SalesOrderStateSchema } from './sales-order';
import { SearchTextSchema } from './search-text';

/**
 * Customers: by name, which the `(name, id)` index serves. Other columns would need a join or an
 * index of their own to sort a large company's customers.
 */
export const CUSTOMER_SORT_COLUMNS = ['name'] as const;
export const CustomerSortSchema = listSortOf(CUSTOMER_SORT_COLUMNS);
export type CustomerSort = z.infer<typeof CustomerSortSchema>;

/** A customers search looks for a name, contact or village from three characters. */
export const CUSTOMER_SEARCH_MIN_CHARS = 3;

/** The most customers one search finds; the list says when a search found more. */
export const CUSTOMER_SEARCH_MAX = 200;

/** A view's customers are counted to this many; past it a screen says "more than". */
export const CUSTOMERS_COUNTED = 1000;

/**
 * The views of the customers list (vs-customers point 12). `with_work` holds the customers with
 * something open that the reader may see; `may_be_same` counts the pairs that may be one record
 * and opens their own page.
 */
export const CUSTOMER_VIEWS = ['with_work', 'dealers', 'all', 'may_be_same'] as const;
export const CustomerViewSchema = z.enum(CUSTOMER_VIEWS);
export type CustomerView = z.infer<typeof CustomerViewSchema>;

const customerFilters = {
  /** A name, a contact's name, a village or the last digits of a phone. */
  q: SearchTextSchema.min(CUSTOMER_SEARCH_MIN_CHARS).optional(),
  /** The person who looks after the customer in the company. */
  ownerId: IdSchema.optional(),
  /** The kind of customer; `dealer` is the view of dealers. */
  type: AccountTypeSchema.optional(),
};

/**
 * The customers list (`/customers`): the caller's customers in the request's companies, one row
 * per customer and company, by name.
 */
export const ListCustomersInput = z
  .object({
    ...customerFilters,
    cursor: z.string().max(512).optional(),
    limit: z.number().int().min(1).max(200).default(50),
    sort: CustomerSortSchema.optional(),
  })
  .strict();
export type ListCustomersInput = z.input<typeof ListCustomersInput>;

/** The customers with open work, what waits longest first. */
export const ListCustomersWithWorkInput = z
  .object({
    ...customerFilters,
    cursor: z.string().max(512).optional(),
    limit: z.number().int().min(1).max(100).default(50),
  })
  .strict();
export type ListCustomersWithWorkInput = z.input<typeof ListCustomersWithWorkInput>;

/**
 * One thing that is open with a customer and that the reader may see. `at` is when a call set on a
 * lead is due, else since when the thing waits: a lead from its enquiry, or from its last change
 * once it is Qualified; an order from its hold or its last step; a project from its last step done.
 */
const openWork = { id: IdSchema, at: z.iso.datetime() };
export const CustomerWorkDto = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('lead'),
      ...openWork,
      pipelineName: z.string(),
      stageName: z.string(),
      ownerName: z.string().nullable(),
      waitsFor: LeadWaitDto.nullable(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('order'),
      ...openWork,
      soNo: z.string(),
      state: SalesOrderStateSchema,
      creditHeld: z.boolean(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('project'),
      ...openWork,
      projectNo: z.string(),
      state: ProjectStateSchema,
    })
    .strict(),
]);
export type CustomerWorkDto = z.infer<typeof CustomerWorkDto>;

/** The newest of the last call logged with the customer and their last chat message to us. */
export const LastContactDto = z
  .object({ kind: z.enum(['call', 'message']), at: z.iso.datetime() })
  .strict();
export type LastContactDto = z.infer<typeof LastContactDto>;

/** A customer in the list: a phone shows only its last four digits here. */
export const CustomerRowDto = z
  .object({
    /** The customer's relationship with the company: one row per customer and company. */
    id: IdSchema,
    accountId: IdSchema,
    entityId: EntityIdSchema,
    name: z.string(),
    type: AccountTypeSchema,
    phoneLast4: z.string().length(4).nullable(),
    village: z.string().nullable(),
    ownerId: IdSchema.nullable(),
    ownerName: z.string().nullable(),
    /** The most pressing thing open, and how many are; null and 0 when nothing is. */
    open: CustomerWorkDto.nullable(),
    openCount: z.number().int().min(0),
    lastContact: LastContactDto.nullable(),
    /** Why their number cannot be called; null when it can. */
    callBlock: CallBlockSchema.nullable(),
    /** The open lead a call would be logged on; null when the reader may call for none. */
    callLeadId: IdSchema.nullable(),
  })
  .strict();
export type CustomerRowDto = z.infer<typeof CustomerRowDto>;

export const CustomerPageDto = z
  .object({
    items: z.array(CustomerRowDto),
    nextCursor: z.string().nullable(),
    /** The search found more than `CUSTOMER_SEARCH_MAX` customers; only the first are listed. */
    truncated: z.boolean(),
  })
  .strict();
export type CustomerPageDto = z.infer<typeof CustomerPageDto>;

/** The views' counts under the same filters, so that a figure is what its view then lists. */
export const CountCustomerViewsInput = z.object(customerFilters).strict();
export type CountCustomerViewsInput = z.input<typeof CountCustomerViewsInput>;

/** The views offered to the reader, in order, each with its count. */
export const CustomerViewCountsDto = z.array(
  z
    .object({
      view: CustomerViewSchema,
      count: z.number().int().min(0),
      /** There are more than `count`: customers are counted to `CUSTOMERS_COUNTED`. */
      more: z.boolean(),
    })
    .strict(),
);
export type CustomerViewCountsDto = z.infer<typeof CustomerViewCountsDto>;
