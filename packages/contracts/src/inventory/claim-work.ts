import { z } from 'zod';
import { EntityIdSchema, IdSchema } from '../ids';
import { BinKindSchema } from './enums';
import { WorkSearchSchema } from './return-work';
import { TabCountSchema } from './stock-work';
import {
  WarrantyClaimStateSchema,
  WarrantySettlementSchema,
  type WarrantyClaimState,
} from './warranty';

/**
 * The Warranty claims list, its tabs, the products a claim is started on and a claim's log
 * (vs-returns). A list reads the company it is given, or every company of the request when it is
 * given none. No DTO here carries a cost: a claim's costs are `WarrantyClaimCostsDto` alone.
 */

/** The tabs, by who has the next move: us, the vendor, or nobody. */
export const CLAIM_WORK_VIEWS = ['with_us', 'with_vendor', 'finished'] as const;
export const ClaimWorkViewSchema = z.enum(CLAIM_WORK_VIEWS);
export type ClaimWorkView = z.infer<typeof ClaimWorkViewSchema>;

/** The states each tab holds. */
export const CLAIM_VIEW_STATES = {
  with_us: ['raised', 'serial_identified', 'replacement_issued'],
  with_vendor: ['rma_raised'],
  finished: ['closed', 'rejected'],
} as const satisfies Record<ClaimWorkView, readonly WarrantyClaimState[]>;

export const ListClaimWorkInput = z
  .object({
    /** One company; left out, every company of the request. */
    entityId: EntityIdSchema.optional(),
    view: ClaimWorkViewSchema,
    /** Only the claims of the view in this state. */
    state: WarrantyClaimStateSchema.optional(),
    /** The customer, the serial number of one of its products, or the claim's number. */
    q: WorkSearchSchema.optional(),
    cursor: z.string().max(512).optional(),
    limit: z.number().int().min(1).max(100).default(50),
  })
  .strict()
  .refine(
    (v) =>
      v.state === undefined ||
      (CLAIM_VIEW_STATES[v.view] as readonly WarrantyClaimState[]).includes(v.state),
    { path: ['state'] },
  );
export type ListClaimWorkInput = z.input<typeof ListClaimWorkInput>;

/**
 * What a claim waits for: the failed product to be found, a replacement to be given, the failed
 * one to go to the vendor, or the vendor's answer.
 */
export const CLAIM_WAITS = ['product', 'replacement', 'send_to_vendor', 'vendor_answer'] as const;
export const ClaimWaitSchema = z.enum(CLAIM_WAITS);
export type ClaimWait = z.infer<typeof ClaimWaitSchema>;

export const ClaimWorkRowDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    claimNo: z.string(),
    state: WarrantyClaimStateSchema,
    /** Whose claim it is: every person who reads the claims is told. */
    customerName: z.string().nullable(),
    village: z.string().nullable(),
    itemName: z.string().nullable(),
    serialNo: z.string().nullable(),
    reportedFault: z.string(),
    vendorName: z.string().nullable(),
    supplierRmaRef: z.string().nullable(),
    settlement: WarrantySettlementSchema.nullable(),
    /** The product the vendor sent in its place, when one ended the claim. */
    supplierSerialNo: z.string().nullable(),
    rejectedReason: z.string().nullable(),
    /** Null once it is finished. */
    waitsFor: ClaimWaitSchema.nullable(),
    /** When it was raised (with us), sent (with the vendor) or ended (finished). */
    since: z.iso.datetime(),
    /** The days in India from then to today; null once it is finished. */
    days: z.number().int().min(0).nullable(),
    /** It has waited so long for the vendor's answer that a person has to ask for it. */
    askVendor: z.boolean(),
  })
  .strict();
export type ClaimWorkRowDto = z.infer<typeof ClaimWorkRowDto>;

export const ClaimWorkPageDto = z
  .object({ items: z.array(ClaimWorkRowDto), nextCursor: z.string().nullable() })
  .strict();
export type ClaimWorkPageDto = z.infer<typeof ClaimWorkPageDto>;

/** The numbers beside the tabs, without a filter. */
export const ReadClaimTabsInput = z.object({ entityId: EntityIdSchema.optional() }).strict();
export type ReadClaimTabsInput = z.input<typeof ReadClaimTabsInput>;

export const ClaimTabsDto = z
  .object({
    withUs: TabCountSchema,
    withVendor: TabCountSchema,
    finished: TabCountSchema,
    /** Those with the vendor that a person has to ask after. */
    askVendor: TabCountSchema,
  })
  .strict();
export type ClaimTabsDto = z.infer<typeof ClaimTabsDto>;

// --- Start a claim ---------------------------------------------------------------------------------

/** At most this many of a customer's products are offered, those in warranty first. */
export const CUSTOMER_PRODUCT_LIMIT = 200;

export const ListCustomerProductsInput = z
  .object({
    /** One company; left out, every company of the request. */
    entityId: EntityIdSchema.optional(),
    accountId: IdSchema,
    /** Only the products with this in their serial number or their name. */
    q: WorkSearchSchema.optional(),
  })
  .strict();
export type ListCustomerProductsInput = z.input<typeof ListCustomerProductsInput>;

/** Why a product cannot be chosen: its warranty ended, it has none, or a claim on it is open. */
export const PRODUCT_REFUSALS = ['warranty_ended', 'no_warranty', 'claim_open'] as const;
export const ProductRefusalSchema = z.enum(PRODUCT_REFUSALS);
export type ProductRefusal = z.infer<typeof ProductRefusalSchema>;

export const CustomerProductDto = z
  .object({
    serialId: IdSchema,
    entityId: EntityIdSchema,
    serialNo: z.string(),
    itemName: z.string(),
    /** The day it was delivered and the last day of its warranty, in India. */
    deliveredOn: z.iso.date().nullable(),
    warrantyUntil: z.iso.date().nullable(),
    /** Null when a claim can be started on it. */
    refusal: ProductRefusalSchema.nullable(),
    /** Its open claim, if it has one. */
    openClaim: z.object({ id: IdSchema, claimNo: z.string() }).strict().nullable(),
  })
  .strict();
export type CustomerProductDto = z.infer<typeof CustomerProductDto>;

export const CustomerProductsDto = z
  .object({
    accountId: IdSchema,
    /** The companies the customer deals with, of those asked for: a claim is one company's. */
    entityIds: z.array(EntityIdSchema),
    products: z.array(CustomerProductDto),
    /** There are more than are listed: a search finds the others. */
    more: z.boolean(),
  })
  .strict();
export type CustomerProductsDto = z.infer<typeof CustomerProductsDto>;

/** What a claim's forms choose from, as the person acts in the claim's company. */
export const ReadClaimChoicesInput = z.object({ entityId: EntityIdSchema }).strict();
export type ReadClaimChoicesInput = z.input<typeof ReadClaimChoicesInput>;

export const ReadClaimBinsInput = z.object({ entityId: EntityIdSchema, hubId: IdSchema }).strict();
export type ReadClaimBinsInput = z.input<typeof ReadClaimBinsInput>;

/** The bins in use of one hub, a bin of goods on their way left out. */
export const ClaimBinsDto = z
  .object({
    bins: z.array(z.object({ id: IdSchema, code: z.string(), kind: BinKindSchema }).strict()),
  })
  .strict();
export type ClaimBinsDto = z.infer<typeof ClaimBinsDto>;

/** The vendors a faulty product may go to, by name. */
export const ClaimVendorsDto = z
  .object({ vendors: z.array(z.object({ id: IdSchema, name: z.string() }).strict()) })
  .strict();
export type ClaimVendorsDto = z.infer<typeof ClaimVendorsDto>;

// --- A claim's page --------------------------------------------------------------------------------

export const ReadClaimLogInput = z.object({ entityId: EntityIdSchema, claimId: IdSchema }).strict();
export type ReadClaimLogInput = z.input<typeof ReadClaimLogInput>;

/** What is recorded with its time; the day the failed product was found is not. */
export const CLAIM_LOG_KINDS = [
  'raised',
  'replacement_given',
  'faulty_back',
  'sent_to_vendor',
  'settled',
  'turned_down',
] as const;
export const ClaimLogKindSchema = z.enum(CLAIM_LOG_KINDS);
export type ClaimLogKind = z.infer<typeof ClaimLogKindSchema>;

export const ClaimLogDto = z
  .object({
    claimId: IdSchema,
    /** What happened, the first first. */
    steps: z.array(z.object({ kind: ClaimLogKindSchema, at: z.iso.datetime() }).strict()),
    /** The delivery the failed product came with; null for one sold before the BOS. */
    delivery: z
      .object({
        dispatchId: IdSchema,
        dispatchNo: z.number().int().min(1),
        salesOrderId: IdSchema.nullable(),
        soNo: z.string().nullable(),
        deliveredAt: z.iso.datetime().nullable(),
      })
      .strict()
      .nullable(),
  })
  .strict();
export type ClaimLogDto = z.infer<typeof ClaimLogDto>;
