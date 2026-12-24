import { z } from 'zod';
import {
  ConnectorBatchRequest,
  ConnectorBatchResponse,
  ConnectorCursorResponse,
  ConnectorHeartbeatRequest,
  ConnectorSnapshotRequest,
  ConnectorSnapshotResponse,
  TALLY_HELD_REASONS,
  TallyCompanySchema,
  TallyVoucherTypeSchema,
  type TallyVoucherType,
} from '../../api/connector';
import { CursorSchema, PageLimitSchema } from '../../api/common';
import { EntityIdSchema, IdSchema } from '../../ids';

// TC2 Tally ingest (docs/03-roadmap-appendix/phase5.md §6.3, docs/06-api.md §3.5): what a
// connector's signed calls become once the route has verified the signature and found the company
// the Tally company name is mapped to. Each runs as the connector's own principal
// (`connector:tally:<id>`, `tally.connector.sync`) in that one company.

/** The states of a stored voucher (the `tally-voucher` machine's). */
export const TALLY_VOUCHER_STATES = [
  'received',
  'linked',
  'unlinked',
  'tombstoned',
  'reversed',
] as const;
export type TallyVoucherState = (typeof TALLY_VOUCHER_STATES)[number];

/** Which table a voucher type lands in: purchases and debit notes are restricted. */
export const TALLY_SALES_VOUCHER_TYPES = [
  'sales',
  'receipt',
  'credit_note',
] as const satisfies readonly TallyVoucherType[];
export const TALLY_PURCHASE_VOUCHER_TYPES = [
  'purchase',
  'debit_note',
] as const satisfies readonly TallyVoucherType[];

/**
 * A daily snapshot: receiving while it comes in parts, then applied at once, held for Accounts
 * when over the limits, confirmed by them, or superseded by a newer snapshot of the company while
 * it waited.
 */
export const TALLY_SNAPSHOT_STATES = [
  'receiving',
  'applied',
  'held',
  'confirmed',
  'superseded',
] as const;

/**
 * Why a row waits in `tally_refused_rows` for Accounts' review queue: the connector could not
 * carry it (a batch's `refused`), or the BOS held it back from its batch (`TALLY_HELD_REASONS`).
 */
export const TALLY_REVIEW_REASONS = ['connector_refused', ...TALLY_HELD_REASONS] as const;
export type TallyReviewReason = (typeof TALLY_REVIEW_REASONS)[number];

/** `tally.batch.ingest`: one batch of a company, its body exactly as the connector signed it. */
export const TallyBatchIngestInput = z
  .object({
    entityId: EntityIdSchema,
    batch: ConnectorBatchRequest,
  })
  .strict();
export type TallyBatchIngestInput = z.input<typeof TallyBatchIngestInput>;

export const TallyBatchIngestDto = ConnectorBatchResponse;
export type TallyBatchIngestDto = z.infer<typeof TallyBatchIngestDto>;

/**
 * `tally.snapshot.record`: the daily GUID snapshot of a company, with its ledger balances, whole
 * or one part of it.
 */
export const TallySnapshotRecordInput = z
  .object({
    entityId: EntityIdSchema,
    snapshot: ConnectorSnapshotRequest,
  })
  .strict();
export type TallySnapshotRecordInput = z.input<typeof TallySnapshotRecordInput>;

/**
 * What the snapshot did: `receiving` while parts are still to come, `held` when it would remove
 * more than the limits allow, and waits for Accounts; the connector's answer is the contract's
 * response beside it.
 */
export const TallySnapshotRecordDto = z
  .object({
    snapshotId: IdSchema,
    state: z.enum(['receiving', 'applied', 'held']),
    response: ConnectorSnapshotResponse,
  })
  .strict();
export type TallySnapshotRecordDto = z.infer<typeof TallySnapshotRecordDto>;

/**
 * One word for the records a held check would mark removed and the order each is matched to
 * (`markOf()` in the domain), over every record of the check the reader sees, listed or not.
 */
const HeldRecordsMark = z.string().regex(/^[\w-]{43}$/);

/**
 * `tally.snapshot.confirm`: Accounts confirms a held snapshot of a company it works for. When it
 * would no longer mark the records its page listed, change the orders it named, or undo as many
 * payments, nothing is marked (`tally_snapshot_changed`).
 */
export const TallySnapshotConfirmInput = z
  .object({
    entityId: EntityIdSchema,
    snapshotId: IdSchema,
    shown: z
      .object({
        recordsMarked: z.number().int().nonnegative(),
        paymentsUndone: z.number().int().nonnegative(),
        mark: HeldRecordsMark,
      })
      .strict(),
  })
  .strict();
export type TallySnapshotConfirmInput = z.input<typeof TallySnapshotConfirmInput>;

export const TallySnapshotConfirmDto = z
  .object({
    snapshotId: IdSchema,
    tombstoned: z.number().int().min(0),
  })
  .strict();
export type TallySnapshotConfirmDto = z.infer<typeof TallySnapshotConfirmDto>;

/** `tally.heartbeat.record`: the connector's heartbeat, for every company it serves. */
export const TallyHeartbeatRecordInput = z
  .object({
    heartbeat: ConnectorHeartbeatRequest,
  })
  .strict();
export type TallyHeartbeatRecordInput = z.input<typeof TallyHeartbeatRecordInput>;

export const TallyHeartbeatRecordDto = z
  .object({
    /** The mapped companies the heartbeat named. */
    companies: z.number().int().min(0),
  })
  .strict();
export type TallyHeartbeatRecordDto = z.infer<typeof TallyHeartbeatRecordDto>;

/** The cursor read (`GET /connector/tally/cursor`), a query of the connector's own company. */
export const TallyCursorQuery = z
  .object({ entityId: EntityIdSchema, company: TallyCompanySchema })
  .strict();
export type TallyCursorQuery = z.infer<typeof TallyCursorQuery>;

export const TallyCursorDto = ConnectorCursorResponse;
export type TallyCursorDto = z.infer<typeof TallyCursorDto>;

/** The two alerts the hourly jobs check raises about a connector, each once per stretch. */
export const TALLY_CONNECTOR_ALERTS = ['silent', 'rows_held'] as const;
export const TallyConnectorAlertSchema = z.enum(TALLY_CONNECTOR_ALERTS);
export type TallyConnectorAlert = z.infer<typeof TallyConnectorAlertSchema>;

/** `tally.connector.record_alert`: the jobs check sent an alert about a connector. */
export const RecordTallyAlertInput = z
  .object({ connectorId: IdSchema, alert: TallyConnectorAlertSchema })
  .strict();
export type RecordTallyAlertInput = z.input<typeof RecordTallyAlertInput>;

export const RecordTallyAlertDto = z.object({ recorded: z.boolean() }).strict();
export type RecordTallyAlertDto = z.infer<typeof RecordTallyAlertDto>;

/**
 * A daily snapshot held because it would remove more than its limits allow, for Accounts to
 * confirm (Tally checks): its company, when Tally took it, how many records it would mark removed
 * against how many are live, and when it arrived.
 */
export const HeldTallySnapshotDto = z
  .object({
    snapshotId: IdSchema,
    entityId: EntityIdSchema,
    tallyCompany: TallyCompanySchema,
    asOf: z.iso.datetime(),
    wouldRemove: z.number().int().min(0),
    live: z.number().int().min(0),
    receivedAt: z.iso.datetime(),
  })
  .strict();
export type HeldTallySnapshotDto = z.infer<typeof HeldTallySnapshotDto>;

/** Tally checks: one page of the records a held snapshot would mark removed. */
export const HeldTallyVouchersQuery = z
  .object({
    snapshotId: IdSchema,
    cursor: CursorSchema.optional(),
    limit: PageLimitSchema,
  })
  .strict();
export type HeldTallyVouchersQuery = z.input<typeof HeldTallyVouchersQuery>;

/**
 * A record a held snapshot would mark removed, as Accounts check it in Tally: its number, date,
 * party and type, and the order it is matched to, which a confirmation changes. Never an amount: a
 * purchase's is a supplier rate.
 */
export const HeldTallyVoucherDto = z
  .object({
    guid: z.string().min(1),
    type: TallyVoucherTypeSchema,
    voucherNo: z.string(),
    voucherDate: z.iso.date(),
    partyName: z.string().nullable(),
    /**
     * The order marking the record removed changes; null when it changes none (matched to no order,
     * or left as it is because it is gone already or Tally sent it again). The order's number is
     * null when the caller does not read the order.
     */
    order: z.object({ id: IdSchema, soNo: z.string().nullable() }).strict().nullable(),
  })
  .strict();
export type HeldTallyVoucherDto = z.infer<typeof HeldTallyVoucherDto>;

/**
 * A page of them, newest first, with how many the viewer can see in all; a purchase or debit note
 * shows only to those who read supplier rates (`procurement.rate.read`). `recordsMarked` and
 * `paymentsUndone` are what confirming the check would do now: how many records it marks removed
 * (fewer than it was held for, once Tally sent one again), and how many of its receipts and credit
 * notes pay an order, whose payments are taken back; `mark` says which records and which orders
 * those are, in one word.
 */
export const HeldTallyVoucherPageDto = z
  .object({
    total: z.number().int().min(0),
    recordsMarked: z.number().int().min(0),
    paymentsUndone: z.number().int().min(0),
    mark: HeldRecordsMark,
    items: z.array(HeldTallyVoucherDto),
    nextCursor: z.string().nullable(),
  })
  .strict();
export type HeldTallyVoucherPageDto = z.infer<typeof HeldTallyVoucherPageDto>;
