import { z } from 'zod';
import { MoneySchema, SignedMoneySchema } from '../catalogue/enums';
import { DateOnlySchema, SemverSchema } from './common';
import { EntityCodeSchema } from './ingest';

/**
 * The Tally connector (docs/06-api.md §2, §3.5; docs/01-blueprint.md §8.8; ADR 0013). A Windows service
 * beside Tally reads vouchers and ledgers by AlterID and pushes them to the BOS; the BOS never
 * writes to Tally. Every call is signed; every batch carries an `Idempotency-Key`.
 */

// --- Signing -------------------------------------------------------------------------------

/** Accepted clock difference between the connector and the server, either way. */
export const CONNECTOR_CLOCK_SKEW_SECONDS = 5 * 60;

/** The three headers on every connector call. The timestamp is Unix seconds. */
export const ConnectorHeaders = z.object({
  'x-connector-id': z.uuid(),
  'x-timestamp': z.string().regex(/^\d{10}$/),
  'x-signature': z.string().regex(/^[0-9a-f]{64}$/),
});
export type ConnectorHeaders = z.infer<typeof ConnectorHeaders>;

/**
 * The string the connector signs with HMAC-SHA256 under its own key, as lowercase hex:
 * method, path with query, timestamp and the SHA-256 of the raw body (empty body hashed as the
 * empty string), one per line. Both sides build it with this function.
 */
export function connectorSigningString(parts: {
  method: string;
  pathWithQuery: string;
  timestamp: string;
  bodySha256Hex: string;
}): string {
  return [
    parts.method.toUpperCase(),
    parts.pathWithQuery,
    parts.timestamp,
    parts.bodySha256Hex.toLowerCase(),
  ].join('\n');
}

/** True when the header's time is within the skew window of `nowSeconds`. */
export function isConnectorTimestampFresh(timestamp: string, nowSeconds: number): boolean {
  if (!/^\d{10}$/.test(timestamp)) return false;
  return Math.abs(nowSeconds - Number(timestamp)) <= CONNECTOR_CLOCK_SKEW_SECONDS;
}

// --- Shapes shared by the routes -------------------------------------------------------------

/** A Tally company name as configured in the connector's mapping to an entity. */
export const TallyCompanySchema = z.string().trim().min(1).max(120);

/**
 * Tally's GUID for a voucher or ledger: the company's GUID and the record's master id in hex.
 * Stable across edits, it is the idempotency key of a row.
 */
export const TallyGuidSchema = z
  .string()
  .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-[0-9a-f]{1,8}$/i);

/** AlterID: Tally's per-company change counter; reads are incremental above the last one. */
export const AlterIdSchema = z.number().int().min(0);

/** GSTIN: state code, PAN, entity number, `Z`, check character. */
export const GstinSchema = z.string().regex(/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/);

/** Voucher types the BOS reads. Purchase and debit notes land in the restricted table. */
export const TALLY_VOUCHER_TYPES = [
  'sales',
  'receipt',
  'credit_note',
  'purchase',
  'debit_note',
] as const;
export const TallyVoucherTypeSchema = z.enum(TALLY_VOUCHER_TYPES);
export type TallyVoucherType = z.infer<typeof TallyVoucherTypeSchema>;

export const TallyLedgerEntry = z
  .object({
    ledgerName: z.string().min(1).max(200),
    amount: SignedMoneySchema,
  })
  .strict();

export const TallyInventoryEntry = z
  .object({
    stockItemName: z.string().min(1).max(200),
    quantity: z.string().regex(/^-?\d{1,9}(\.\d{1,3})?$/),
    unit: z.string().min(1).max(20).optional(),
    rate: z
      .string()
      .regex(/^\d{1,10}\.\d{2,4}$/)
      .optional(),
    amount: SignedMoneySchema,
    godown: z.string().max(120).optional(),
  })
  .strict();

/** One voucher as read from Tally. The raw XML never travels; this is the connector's reading. */
export const TallyVoucher = z
  .object({
    guid: TallyGuidSchema,
    alterId: AlterIdSchema,
    type: TallyVoucherTypeSchema,
    /** Tally's own voucher type name, which a company may have renamed. */
    typeName: z.string().min(1).max(100),
    voucherNo: z.string().max(60),
    date: DateOnlySchema,
    partyName: z.string().max(200).nullable(),
    partyGstin: GstinSchema.nullable(),
    /** "Buyer Order No.": the proforma or sales order number used for reconciliation. */
    buyerOrderNo: z.string().max(60).nullable(),
    amount: MoneySchema,
    isCancelled: z.boolean(),
    isOptional: z.boolean(),
    ledgerEntries: z.array(TallyLedgerEntry).min(1),
    inventoryEntries: z.array(TallyInventoryEntry),
  })
  .strict();
export type TallyVoucher = z.infer<typeof TallyVoucher>;

export const TallyLedger = z
  .object({
    guid: TallyGuidSchema,
    alterId: AlterIdSchema,
    name: z.string().min(1).max(200),
    parent: z.string().min(1).max(200),
    gstin: GstinSchema.nullable(),
    openingBalance: SignedMoneySchema,
    closingBalance: SignedMoneySchema,
    asOf: DateOnlySchema,
  })
  .strict();
export type TallyLedger = z.infer<typeof TallyLedger>;

// --- Routes ---------------------------------------------------------------------------------

/**
 * Why the connector is not reading a company, reported with the heartbeat: Tally gives no usable
 * first day of the books (`no_books_from`, so the company is never read without a period), Tally's
 * counter is below the BOS's cursor (`tally_behind_bos`, a restored backup), or a batch of the
 * company waits because the BOS refused it or answered what the connector cannot read
 * (`waiting_on_bos`). G5: the daily snapshot would need more than `SNAPSHOT_MAX_PARTS` parts, so
 * it is not sent and removals in Tally are not seen (`snapshot_too_large`).
 */
export const TALLY_COMPANY_PROBLEMS = [
  'no_books_from',
  'tally_behind_bos',
  'waiting_on_bos',
  'snapshot_too_large',
] as const;
export const TallyCompanyProblemSchema = z.enum(TALLY_COMPANY_PROBLEMS);
export type TallyCompanyProblem = z.infer<typeof TallyCompanyProblemSchema>;

/**
 * TC4: why the connector did not install a release, reported with the heartbeat until a later
 * release installs:
 * - `bad_url`: the release is not on the repository's GitHub release page;
 * - `bad_signature`: the signature does not verify with the release key the connector holds;
 * - `download_failed`, `too_large`: the download failed, timed out or passed its size cap;
 * - `wrong_hash`: the file is not the one the signature covers;
 * - `folder_unsafe`: an account besides SYSTEM, the Administrators and the service may write the
 *   folder the connector runs from, or its executable, so nothing is downloaded or swapped there;
 * - `failed_to_start`, `no_heartbeat`: the new version stopped, or reached no BOS heartbeat, in its
 *   trial, so the connector kept the version it runs;
 * - `rolled_back`: the new version did not reach the BOS after the swap, and the last good version
 *   was put back.
 */
export const TALLY_UPDATE_PROBLEMS = [
  'bad_url',
  'bad_signature',
  'download_failed',
  'too_large',
  'wrong_hash',
  'folder_unsafe',
  'failed_to_start',
  'no_heartbeat',
  'rolled_back',
] as const;
export const TallyUpdateProblemSchema = z.enum(TALLY_UPDATE_PROBLEMS);
export type TallyUpdateProblem = z.infer<typeof TallyUpdateProblemSchema>;

/** `POST /connector/tally/heartbeat`, every 5 minutes; 30 minutes of silence raises an alert. */
export const ConnectorHeartbeatRequest = z
  .object({
    connectorVersion: SemverSchema,
    tallyVersion: z.string().min(1).max(40),
    companies: z
      .array(
        z
          .object({
            name: TallyCompanySchema,
            /** The BOS's cursor for the company, as the connector last heard it. */
            lastAlterId: AlterIdSchema,
            reachable: z.boolean(),
            /**
             * Tally's last AlterID for the company, as read in the connector's last cycle: the lag
             * is this less `lastAlterId`. Absent until Tally has answered once.
             */
            tallyLastAlterId: AlterIdSchema.optional(),
            problem: TallyCompanyProblemSchema.optional(),
          })
          .strict(),
      )
      .min(1),
    /** Batches waiting in the connector's local SQLite outbox. */
    queueDepth: z.number().int().min(0),
    /**
     * Outbox rows set aside in the last 7 days after the BOS refused them, or answered what the
     * connector cannot read, too many times; each is in the connector's log by key and code.
     */
    heldRows: z.number().int().min(0).optional(),
    /**
     * TC4: the connector's last self-update that failed, until a later one installs: the version
     * it tried and why it kept the version it runs. Absent: none failed.
     */
    update: z
      .object({ version: SemverSchema, problem: z.enum(TALLY_UPDATE_PROBLEMS) })
      .strict()
      .optional(),
  })
  .strict();
export type ConnectorHeartbeatRequest = z.infer<typeof ConnectorHeartbeatRequest>;

const heartbeatResponseShape = {
  serverTime: z.iso.datetime(),
  latestVersion: SemverSchema,
  updateAvailable: z.boolean(),
};
export const ConnectorHeartbeatResponse = z.object(heartbeatResponseShape).strict();
export type ConnectorHeartbeatResponse = z.infer<typeof ConnectorHeartbeatResponse>;

/** The most vouchers and ledgers one batch carries. */
export const CONNECTOR_BATCH_MAX_VOUCHERS = 500;
export const CONNECTOR_BATCH_MAX_LEDGERS = 2000;
/** The most rows of a batch's range the contract cannot carry, reported in `refused`. */
export const CONNECTOR_BATCH_MAX_REFUSED =
  CONNECTOR_BATCH_MAX_VOUCHERS + CONNECTOR_BATCH_MAX_LEDGERS;

/**
 * A voucher or ledger Tally gave in the batch's range that the contract cannot carry (for example a
 * cancelled voucher with no ledger lines, or a malformed GSTIN), by GUID and the first field
 * refused. The BOS queues it for Accounts: its earlier version, if any, is no longer current.
 */
export const TallyRefusedRow = z
  .object({
    kind: z.enum(['voucher', 'ledger']),
    /** As Tally gave it, which may be the field that was refused. */
    guid: z.string().trim().min(1).max(100),
    alterId: AlterIdSchema,
    field: z
      .string()
      .regex(/^[A-Za-z][A-Za-z0-9_]*$/)
      .max(60),
  })
  .strict();
export type TallyRefusedRow = z.infer<typeof TallyRefusedRow>;

/**
 * `POST /connector/tally/batches` with `Idempotency-Key`. `fromAlterId` must equal the cursor the
 * server holds for the company, so a gap or an overlap is refused (`conflict`, reason
 * `cursor_mismatch`) and the connector re-reads from `GET /connector/tally/cursor`.
 */
export const ConnectorBatchRequest = z
  .object({
    company: TallyCompanySchema,
    entityCode: EntityCodeSchema,
    fromAlterId: AlterIdSchema,
    maxAlterId: AlterIdSchema,
    vouchers: z.array(TallyVoucher).max(CONNECTOR_BATCH_MAX_VOUCHERS),
    ledgers: z.array(TallyLedger).max(CONNECTOR_BATCH_MAX_LEDGERS),
    refused: z.array(TallyRefusedRow).max(CONNECTOR_BATCH_MAX_REFUSED).optional(),
  })
  .strict()
  .refine((v) => v.maxAlterId >= v.fromAlterId, {
    message: 'maxAlterId is below fromAlterId',
    path: ['maxAlterId'],
  })
  .refine(
    (v) =>
      [...v.vouchers, ...v.ledgers, ...(v.refused ?? [])].every(
        (row) => row.alterId > v.fromAlterId && row.alterId <= v.maxAlterId,
      ),
    { message: 'a row lies outside the batch range', path: ['vouchers'] },
  )
  .refine((v) => new Set(v.vouchers.map((x) => x.guid)).size === v.vouchers.length, {
    message: 'a voucher appears twice',
    path: ['vouchers'],
  });
export type ConnectorBatchRequest = z.infer<typeof ConnectorBatchRequest>;

/**
 * TC2: why the BOS held a row of a batch back for Accounts instead of storing it, so the rest of
 * the batch applies and the cursor moves on: its GUID is held by another company or Tally company
 * (`other_company`), a voucher moved between a purchase and a sale (`type_changed`), or a ledger
 * sits under one of Tally's own groups other than Sundry Debtors (`not_debtor`).
 */
export const TALLY_HELD_REASONS = ['other_company', 'type_changed', 'not_debtor'] as const;
export const TallyHeldReasonSchema = z.enum(TALLY_HELD_REASONS);
export type TallyHeldReason = z.infer<typeof TallyHeldReasonSchema>;

/** TC2: a row of a batch the BOS held back for Accounts' review queue, with why. */
export const TallyHeldRow = z
  .object({
    kind: z.enum(['voucher', 'ledger']),
    guid: TallyGuidSchema,
    alterId: AlterIdSchema,
    reason: TallyHeldReasonSchema,
  })
  .strict();
export type TallyHeldRow = z.infer<typeof TallyHeldRow>;

const batchAcceptedShape = {
  vouchersNew: z.number().int().min(0),
  vouchersChanged: z.number().int().min(0),
  vouchersUnchanged: z.number().int().min(0),
  ledgers: z.number().int().min(0),
};
const batchResponseShape = {
  company: TallyCompanySchema,
  /** The cursor after this batch; the connector's next `fromAlterId`. */
  lastAlterId: AlterIdSchema,
};
export const ConnectorBatchResponse = z
  .object({
    ...batchResponseShape,
    accepted: z.object(batchAcceptedShape).strict(),
    /**
     * TC2: rows the BOS held back for Accounts (the batch applied without them); the connector
     * need not send them again. The BOS always answers it; absent, none.
     */
    held: z.array(TallyHeldRow).max(CONNECTOR_BATCH_MAX_REFUSED).optional(),
  })
  .strict();
export type ConnectorBatchResponse = z.infer<typeof ConnectorBatchResponse>;

/**
 * A party ledger's closing balance on the snapshot's day. A balance moves when a voucher posts,
 * without a new AlterID on the ledger, so batches cannot carry it; the daily snapshot does
 * (dealer outstanding, docs/03-roadmap-appendix/phase5.md §2 question 11). Signed as Tally gives it.
 */
export const TallyLedgerBalance = z
  .object({
    guid: TallyGuidSchema,
    name: z.string().min(1).max(200),
    closingBalance: SignedMoneySchema,
    asOf: DateOnlySchema,
  })
  .strict();
export type TallyLedgerBalance = z.infer<typeof TallyLedgerBalance>;

/**
 * `POST /connector/tally/snapshot`, daily: every voucher GUID Tally holds for the company up to
 * `asOf`. A GUID the BOS holds that is missing here becomes a tombstone for review. With it, the
 * closing balance of every party ledger under Sundry Debtors, each GUID once.
 */
/** TC2: the most parts one snapshot is sent in. */
export const SNAPSHOT_MAX_PARTS = 20;

export const ConnectorSnapshotRequest = z
  .object({
    company: TallyCompanySchema,
    entityCode: EntityCodeSchema,
    asOf: z.iso.datetime(),
    fromDate: DateOnlySchema,
    voucherGuids: z.array(TallyGuidSchema).max(500_000),
    ledgerBalances: z.array(TallyLedgerBalance).max(50_000).optional(),
    /**
     * TC2: a snapshot too large for one call (a function takes at most 4.5 MB, about 80,000 GUIDs)
     * is sent in parts under one `snapshotId`, part `part` of `parts`, each with the same
     * `asOf` and `fromDate`. The BOS keeps the parts and compares the snapshot once the last one
     * arrives; one still incomplete a day later is dropped. Absent: the whole snapshot in one call.
     */
    part: z
      .object({
        snapshotId: z.uuid(),
        part: z.number().int().min(1).max(SNAPSHOT_MAX_PARTS),
        parts: z.number().int().min(1).max(SNAPSHOT_MAX_PARTS),
      })
      .strict()
      .optional(),
  })
  .strict()
  .refine(
    (v) =>
      v.ledgerBalances === undefined ||
      new Set(v.ledgerBalances.map((l) => l.guid)).size === v.ledgerBalances.length,
    { message: 'a ledger appears twice', path: ['ledgerBalances'] },
  )
  .refine((v) => v.part === undefined || v.part.part <= v.part.parts, {
    message: 'a part beyond the snapshot',
    path: ['part'],
  });
export type ConnectorSnapshotRequest = z.infer<typeof ConnectorSnapshotRequest>;

const snapshotResponseShape = {
  company: TallyCompanySchema,
  known: z.number().int().min(0),
  tombstoned: z.number().int().min(0),
  /**
   * GUIDs in the snapshot the BOS has not received yet. The connector cannot send them again (a
   * batch carries only rows above the cursor); the BOS reports them for Accounts.
   */
  missingOnServer: z.array(TallyGuidSchema).max(1000),
};
export const ConnectorSnapshotResponse = z.object(snapshotResponseShape).strict();
export type ConnectorSnapshotResponse = z.infer<typeof ConnectorSnapshotResponse>;

/** `GET /connector/tally/cursor?company=`. */
export const ConnectorCursorQuery = z.object({ company: TallyCompanySchema }).strict();
export type ConnectorCursorQuery = z.infer<typeof ConnectorCursorQuery>;

const cursorResponseShape = {
  company: TallyCompanySchema,
  /** Zero before the first batch: the connector starts a full read. */
  lastAlterId: AlterIdSchema,
  updatedAt: z.iso.datetime().nullable(),
};
export const ConnectorCursorResponse = z.object(cursorResponseShape).strict();
export type ConnectorCursorResponse = z.infer<typeof ConnectorCursorResponse>;

/**
 * How the connector reads the BOS's answers: the response contracts' fields, with a field it does
 * not know dropped at every level instead of refused. An additive change (docs/06-api.md §7) then
 * never stops a connector already installed on an office PC, which cannot be updated until it
 * reads the heartbeat's answer. The BOS's own tests hold its answers to the strict contracts.
 */
export const ConnectorAnswers = {
  cursor: z.object(cursorResponseShape),
  heartbeat: z.object(heartbeatResponseShape),
  batch: z.object({
    ...batchResponseShape,
    accepted: z.object(batchAcceptedShape),
    // A reason added later still reads.
    held: z.array(z.object({ kind: z.string(), guid: z.string(), reason: z.string() })).optional(),
  }),
  snapshot: z.object(snapshotResponseShape),
  // TC4: read as loosely as the others; the connector checks every value itself before it trusts it.
  release: z.object({
    version: SemverSchema,
    url: z.string(),
    sha256: z.string(),
    signature: z.string(),
  }),
};
/** TC4: the latest release as the connector reads it, before it checks every value. */
export type ConnectorReleaseAnswer = z.infer<typeof ConnectorAnswers.release>;
/** A batch's answer as the connector reads it: `held` rows with any kind and reason. */
export type ConnectorBatchAnswer = z.infer<typeof ConnectorAnswers.batch>;

// --- Releases (TC4) -----------------------------------------------------------------------------

/** The repository whose GitHub releases carry the connector, and the one file a release installs. */
export const TALLY_CONNECTOR_RELEASE_REPOSITORY = 'techaust/shakti_prime';
export const TALLY_CONNECTOR_RELEASE_TAG_PREFIX = 'tally-connector-v';
export const TALLY_CONNECTOR_RELEASE_ASSET = 'shakti-tally-connector.exe';

/**
 * The only address a release of `version` is downloaded from: its asset on the repository's GitHub
 * release of the tag `tally-connector-v<version>` (docs/03-roadmap-appendix/phase5.md §9.2). The
 * BOS refuses any other when a release is published, and the connector downloads from no other.
 */
export function tallyConnectorReleaseUrl(version: string): string {
  return `https://github.com/${TALLY_CONNECTOR_RELEASE_REPOSITORY}/releases/download/${TALLY_CONNECTOR_RELEASE_TAG_PREFIX}${version}/${TALLY_CONNECTOR_RELEASE_ASSET}`;
}

/** A release's SHA-256, as lowercase hex. */
export const ReleaseSha256Schema = z.string().regex(/^[0-9a-f]{64}$/);
/** An Ed25519 signature (64 bytes) in base64. */
export const ReleaseSignatureSchema = z.string().regex(/^[A-Za-z0-9+/]{86}==$/);

/**
 * `GET /connector/tally/release`: the latest release, as an Executive published it from the GitHub
 * release page. The BOS only says where it is: the connector installs it only when `signature`, made
 * by CI with the release key, verifies over `version` and `sha256` with the public key the connector
 * was built with, the file it downloads from `url` has that SHA-256, and `version` is newer than the
 * one it runs.
 */
export const ConnectorReleaseResponse = z
  .object({
    version: SemverSchema,
    url: z.url({ protocol: /^https$/ }),
    sha256: ReleaseSha256Schema,
    signature: ReleaseSignatureSchema,
    publishedAt: z.iso.datetime(),
  })
  .strict();
export type ConnectorReleaseResponse = z.infer<typeof ConnectorReleaseResponse>;
