import { z } from 'zod';
import { EntityIdSchema, IdSchema } from '../../ids';

// The anonymisation of unqualified leads idle for the retention period (BLUEPRINT §7.9,
// docs/03-roadmap-appendix/phase1.md §10): the nightly job looks at one company's leads a batch
// at a time, oldest last change first, and removes the personal details of those that never went
// ahead. A dry run counts them and changes nothing.

/**
 * Why the retention job keeps a lead (`opportunities.retention_kept_reason`), so its window passes
 * the lead by. A customer is judged together with every customer joined into it: what keeps one of
 * them keeps them all. The lead won or reached Qualified; or one of them has a quote, an order or a
 * commission, a product with a serial number or a warranty claim (`product`), a dealer's credit, a
 * referral partner's record, another lead that went ahead (`other_lead`), a company that knows it
 * with no lead of any of them there (`customer`), or the type of a dealer or referral partner
 * (`dealer`, cleared when the type changes back). A join and its undoing clear every reason but the
 * lead's own two, `won` and `qualified`, since both change who is judged together.
 */
export const LEAD_RETENTION_KEPT_REASONS = [
  'won',
  'qualified',
  'quote',
  'order',
  'commission',
  'product',
  'dealer_credit',
  'referral_partner',
  'other_lead',
  'customer',
  'dealer',
] as const;
export type LeadRetentionKeptReason = (typeof LEAD_RETENTION_KEPT_REASONS)[number];

/**
 * Where the next batch starts: after the last lead the previous batch looked at, by the time of
 * its last change (exact to the microsecond, as the database writes it) and its id.
 */
export const LeadRetentionCursorSchema = z
  .object({
    at: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}:\d{2})$/),
    id: IdSchema,
  })
  .strict();
export type LeadRetentionCursor = z.infer<typeof LeadRetentionCursorSchema>;

/**
 * `crm.lead.anonymise`, and its dry run `countStaleLeads`: one batch of one company's leads, from
 * the start (`after` null) or after the cursor the previous batch answered.
 */
export const AnonymiseStaleLeadsInput = z
  .object({
    entityId: EntityIdSchema,
    after: LeadRetentionCursorSchema.nullable().default(null),
  })
  .strict();
export type AnonymiseStaleLeadsInput = z.input<typeof AnonymiseStaleLeadsInput>;

const Count = z.number().int().min(0);

/**
 * What one batch of `crm.lead.anonymise` did: the leads it looked at, those it anonymised (each
 * customer with all its leads), the customers joined into theirs whose details went with them, the
 * leads it found kept for good (which the window passes by
 * from then on), the customers whose anonymisation failed (each changed nothing and is recorded
 * in `retention_runs`; the others went on), and where the next batch starts (null when the
 * company is done). The company's last batch also empties the WhatsApp chats matched to no customer
 * in which nobody wrote for the period: how many, and how many failed and wait for the next night.
 * `unsigned` counts the customers and chats passed by for the night because a number of theirs that
 * stopped WhatsApp messages could not be remembered yet.
 */
export const LeadAnonymiseBatchDto = z
  .object({
    entityId: EntityIdSchema,
    examined: Count,
    anonymised: Count,
    joinedCustomers: Count,
    kept: Count,
    failedCustomers: Count,
    chats: Count,
    failedChats: Count,
    unsigned: Count,
    next: LeadRetentionCursorSchema.nullable(),
  })
  .strict();
export type LeadAnonymiseBatchDto = z.infer<typeof LeadAnonymiseBatchDto>;

/**
 * What one batch of the dry run found: the leads it looked at, those the job would anonymise and,
 * with the company's last batch, the chats matched to no customer it would empty.
 */
export const StaleLeadCountDto = z
  .object({
    entityId: EntityIdSchema,
    examined: Count,
    stale: Count,
    chats: Count,
    next: LeadRetentionCursorSchema.nullable(),
  })
  .strict();
export type StaleLeadCountDto = z.infer<typeof StaleLeadCountDto>;
