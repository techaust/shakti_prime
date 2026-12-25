import {
  DomainError,
  newId,
  TallyBatchIngestDto,
  TallyBatchIngestInput,
  TallyHeartbeatRecordDto,
  TallyHeartbeatRecordInput,
  TallySnapshotConfirmDto,
  TallySnapshotConfirmInput,
  TallySnapshotRecordDto,
  TallySnapshotRecordInput,
  RecordTallyAlertDto,
  RecordTallyAlertInput,
  type MoneyChangeDto,
  type TallyHeldReason,
  type TallyHeldRow,
  type TallyReviewReason,
  type TallyLedgerBalance,
  type TallyVoucher,
} from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import { raced } from '../../command/raced';
import { principalNames } from '../../queries/finance/expense-approval';
import type { Actor } from '../../state-machines/define-machine';
import {
  tallyVoucherMachine,
  type TallyVoucherEvent,
  type TallyVoucherState,
} from '../../state-machines/machines/tally-voucher';
import { transition } from '../../state-machines/define-machine';
import {
  checkBatch,
  DEFAULT_SNAPSHOT_LIMITS,
  diffSnapshot,
  type StoredVoucher,
} from '../../tally/sync-rules';
import { readHeldEffect, readMarkedNow } from '../../queries/tally/connector';
import { isDebtorLedgerParent } from '../../tally/ledger-groups';
import { assertEntityInScope } from '../imports/shared';

// TC2 Tally ingest (docs/03-roadmap-appendix/phase5.md §6.3, docs/06-api.md §3.5, ADR 0013). The
// batch, snapshot and heartbeat commands run as a connector's own principal
// (`connector:tally:<id>`, role `system:tally_connector`), which holds only the platform-only
// `tally.connector.sync` and the companies mapped to it. They read and write nothing but through
// the definers of the TC2 migration, each of which checks the connector and its mapping again. The
// BOS stores what Tally says and never writes back.

/** The platform's actor for the machine: a connector's push is the platform's, not a person's. */
const CONNECTOR: Actor = { kind: 'system', job: 'tally-connector' };

/** Purchases and debit notes: the restricted table (`procurement.rate.read`). */
const RESTRICTED_TYPES: ReadonlySet<string> = new Set(['purchase', 'debit_note']);

const textArray = (values: readonly string[]) =>
  `{${values.map((v) => `"${v.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`).join(',')}}`;
const uuidArray = (ids: readonly string[]) => `{${ids.join(',')}}`;

interface KnownVoucher {
  guid: string;
  type: string;
  alter_id: string | number;
  state: TallyVoucherState;
  voucher_date: string;
  received_at: string | Date;
}

/** Of these GUIDs of a batch, those another company or Tally company holds. */
async function guidsElsewhere(
  ctx: CommandContext,
  entityId: number,
  company: string,
  kind: 'voucher' | 'ledger',
  guids: readonly string[],
): Promise<Set<string>> {
  if (guids.length === 0) return new Set();
  const rows = (await ctx.tx.execute(sql`
    select guid from app.tally_guids_elsewhere(${entityId}::smallint, ${company}::text,
                                               ${kind}::text, ${textArray(guids)}::text[]) as guid`)) as unknown as {
    guid: string;
  }[];
  return new Set(rows.map((r) => r.guid));
}

/** The field a held row is in conflict on, for the review queue. */
const HELD_FIELD: Record<TallyHeldReason, string> = {
  other_company: 'company',
  type_changed: 'type',
  not_debtor: 'parent',
};

/** The stored vouchers of a company with these GUIDs, or every one of them (null). */
async function knownVouchers(
  ctx: CommandContext,
  entityId: number,
  company: string,
  guids: readonly string[] | null,
): Promise<KnownVoucher[]> {
  return (await ctx.tx.execute(sql`
    select guid, type, alter_id, state, voucher_date::text as voucher_date, received_at
      from app.tally_vouchers_known(${entityId}::smallint, ${company}::text,
                                    ${guids === null ? null : textArray(guids)}::text[])`)) as unknown as KnownVoucher[];
}

/**
 * G5: of these vouchers of a batch, the GUIDs stored in an earlier reading of the company than its
 * cursor's (`app.tally_vouchers_reread`), each with whether it changed.
 */
async function rereadVouchers(
  ctx: CommandContext,
  entityId: number,
  company: string,
  vouchers: readonly TallyVoucher[],
): Promise<Map<string, boolean>> {
  if (vouchers.length === 0) return new Map();
  const rows = (await ctx.tx.execute(sql`
    select guid, changed
      from app.tally_vouchers_reread(${entityId}::smallint, ${company}::text,
        ${JSON.stringify(vouchers.map((v) => voucherRow(v, 'received')))}::jsonb)`)) as unknown as {
    guid: string;
    changed: boolean;
  }[];
  return new Map(rows.map((r) => [r.guid, r.changed]));
}

function fire(
  state: TallyVoucherState | null,
  event: TallyVoucherEvent,
  actor: Actor,
  now: Date,
  inSnapshot = true,
): TallyVoucherState {
  return transition(tallyVoucherMachine, { state, matchFound: false, inSnapshot }, event, {
    actor,
    now,
    params: {},
  }).to;
}

/** A voucher as the write definer reads it, with the state its machine gave it. */
function voucherRow(voucher: TallyVoucher, state: TallyVoucherState) {
  return {
    id: newId(),
    guid: voucher.guid,
    alter_id: voucher.alterId,
    type: voucher.type,
    type_name: voucher.typeName,
    voucher_no: voucher.voucherNo,
    voucher_date: voucher.date,
    party_name: voucher.partyName,
    party_gstin: voucher.partyGstin,
    buyer_order_no: voucher.buyerOrderNo,
    amount: voucher.amount,
    is_cancelled: voucher.isCancelled,
    is_optional: voucher.isOptional,
    payload: { ledgerEntries: voucher.ledgerEntries, inventoryEntries: voucher.inventoryEntries },
    state,
  };
}

/**
 * A review-queue row's reason for a row the connector could not carry. It names why the row waits
 * for Accounts, not an error a person meets, so it has no sentence in the error catalogue.
 */
const CONNECTOR_REFUSED: TallyReviewReason = 'connector_refused';

/**
 * `tally.batch.ingest`: one signed batch of one Tally company. Its `fromAlterId` must equal the
 * cursor the BOS holds (locked for the call), so a gap or an overlap answers `cursor_mismatch` and
 * the connector reads the cursor again; a resend under the same `Idempotency-Key` is answered from
 * the first call and applied once. `checkBatch` keeps the newest AlterID of each GUID; a voucher
 * already stored at that AlterID or later is left as it is. New vouchers are `ingest`ed, changed
 * ones `alter`ed (a tombstoned one keeps its state), purchases and debit notes go to the
 * restricted table, ledgers keep their newest AlterID, and the cursor moves forward to the batch's
 * `maxAlterId`.
 *
 * A row that cannot be stored as it is does not stop the batch, since the cursor could never pass
 * it: a GUID another company or Tally company holds, a voucher that moved between a purchase and a
 * sale, and a ledger under a group other than Sundry Debtors (`isDebtorLedgerParent`) are held back
 * for Accounts' review queue with their reason, beside the rows the connector refused, and the
 * answer lists them. One audit row per batch, on the company's cursor, with the counts only.
 */

export const ingestTallyBatch = defineCommand({
  name: 'tally.batch.ingest',
  permission: 'tally.connector.sync',
  minScope: 'entity',
  input: TallyBatchIngestInput,
  output: TallyBatchIngestDto,
  auditFields: [
    'lastAlterId',
    'vouchersNew',
    'vouchersChanged',
    'vouchersUnchanged',
    'ledgers',
    'refused',
    'held',
  ],
  // A batch holds party names and amounts; the audit row keeps its range and sizes only.
  auditInput: (input) => ({
    entityId: input.entityId,
    company: input.batch.company,
    fromAlterId: input.batch.fromAlterId,
    maxAlterId: input.batch.maxAlterId,
    vouchers: input.batch.vouchers.length,
    ledgers: input.batch.ledgers.length,
    refused: input.batch.refused?.length ?? 0,
  }),
  constraintReasons: {
    tally_vouchers_guid_unique: 'tally_voucher_other_company',
    tally_ledgers_guid_unique: 'tally_voucher_other_company',
    tally_voucher_type_changed: 'tally_voucher_type_changed',
    tally_cursors_alter_id_check: 'cursor_mismatch',
  },
  async handler(ctx, input) {
    assertEntityInScope(ctx.entityIds, input.entityId);
    const { batch } = input;
    const [cursor] = (await ctx.tx.execute(sql`
      select id, last_alter_id
        from app.tally_cursor_lock(${input.entityId}::smallint, ${batch.company}::text,
                                   ${newId()}::uuid)`)) as unknown as {
      id: string;
      last_alter_id: string | number;
    }[];
    if (cursor === undefined) throw new DomainError('internal', 'the cursor answered nothing');
    const at = Number(cursor.last_alter_id);
    if (batch.fromAlterId !== at) {
      throw new DomainError('conflict', 'the batch does not start at the cursor', {
        reason: 'cursor_mismatch',
        lastAlterId: at,
      });
    }
    const checked = checkBatch(at, { maxAlterId: batch.maxAlterId, vouchers: batch.vouchers });
    if (!checked.ok) {
      throw new DomainError(
        checked.problem === 'batch_max_below_cursor' ? 'conflict' : 'validation_failed',
        `the batch was refused: ${checked.problem}`,
        {
          reason:
            checked.problem === 'batch_max_below_cursor'
              ? 'cursor_mismatch'
              : 'tally_batch_invalid',
        },
      );
    }
    const byGuid = new Map(batch.vouchers.map((v) => [v.guid, v]));
    const known = new Map(
      (
        await knownVouchers(
          ctx,
          input.entityId,
          batch.company,
          checked.outcome.fresh.map((v) => v.guid),
        )
      ).map((k) => [k.guid, k]),
    );
    const vouchersElsewhere = await guidsElsewhere(
      ctx,
      input.entityId,
      batch.company,
      'voucher',
      checked.outcome.fresh.map((v) => v.guid),
    );
    // G5 (question a): of the stored vouchers, those of an earlier reading of the company than the
    // cursor's (`tally.company.read_again` after a restored backup), and whether each changed.
    const reread = await rereadVouchers(
      ctx,
      input.entityId,
      batch.company,
      checked.outcome.fresh.flatMap((ref) => {
        const voucher = byGuid.get(ref.guid);
        return voucher !== undefined && known.has(ref.guid) ? [voucher] : [];
      }),
    );
    const held: TallyHeldRow[] = [];
    const hold = (
      kind: TallyHeldRow['kind'],
      row: { guid: string; alterId: number },
      reason: TallyHeldReason,
    ) => {
      held.push({ kind, guid: row.guid, alterId: row.alterId, reason });
    };
    const rows: ReturnType<typeof voucherRow>[] = [];
    let vouchersNew = 0;
    let vouchersChanged = 0;
    let vouchersUnchanged = checked.outcome.stale.length;
    for (const ref of checked.outcome.fresh) {
      const voucher = byGuid.get(ref.guid);
      if (voucher === undefined) continue;
      if (vouchersElsewhere.has(voucher.guid)) {
        hold('voucher', voucher, 'other_company');
        continue;
      }
      const stored = known.get(ref.guid);
      if (stored === undefined) {
        rows.push(voucherRow(voucher, fire(null, 'ingest', CONNECTOR, ctx.now)));
        vouchersNew += 1;
        continue;
      }
      const changedInReread = reread.get(ref.guid);
      if (changedInReread === undefined && Number(stored.alter_id) >= voucher.alterId) {
        vouchersUnchanged += 1;
        continue;
      }
      if (RESTRICTED_TYPES.has(stored.type) !== RESTRICTED_TYPES.has(voucher.type)) {
        hold('voucher', voucher, 'type_changed');
        continue;
      }
      if (changedInReread === false) {
        // Read again unchanged: stored under the new reading and AlterID, its link and state kept.
        rows.push(voucherRow(voucher, stored.state));
        vouchersUnchanged += 1;
        continue;
      }
      // A tombstoned voucher sent again keeps its state; the next snapshot lists it as reappeared.
      const state =
        stored.state === 'tombstoned' || stored.state === 'reversed'
          ? stored.state
          : fire(stored.state, 'alter', CONNECTOR, ctx.now);
      rows.push(voucherRow(voucher, state));
      vouchersChanged += 1;
    }
    if (rows.length > 0) {
      await ctx.tx.execute(sql`
        select app.tally_vouchers_write(${input.entityId}::smallint, ${batch.company}::text,
                                        ${JSON.stringify(rows)}::jsonb)`);
    }
    const ledgersElsewhere = await guidsElsewhere(
      ctx,
      input.entityId,
      batch.company,
      'ledger',
      batch.ledgers.map((l) => l.guid),
    );
    const kept = batch.ledgers.filter((l) => {
      if (!isDebtorLedgerParent(l.parent)) {
        hold('ledger', l, 'not_debtor');
        return false;
      }
      if (ledgersElsewhere.has(l.guid)) {
        hold('ledger', l, 'other_company');
        return false;
      }
      return true;
    });
    let ledgers = 0;
    if (kept.length > 0) {
      const [written] = (await ctx.tx.execute(sql`
        select app.tally_ledgers_write(${input.entityId}::smallint, ${batch.company}::text,
          ${JSON.stringify(
            kept.map((l) => ({
              id: newId(),
              guid: l.guid,
              alter_id: l.alterId,
              name: l.name,
              parent: l.parent,
              gstin: l.gstin,
              opening_balance: l.openingBalance,
              closing_balance: l.closingBalance,
              as_of: l.asOf,
            })),
          )}::jsonb) as n`)) as unknown as { n: number }[];
      ledgers = written?.n ?? 0;
    }
    // Rows of the range the connector could not carry, and those held back above, wait for
    // Accounts, and a stored earlier version of each is no longer current. One row per GUID.
    const refusedRows = batch.refused ?? [];
    const waiting = new Map<string, Record<string, unknown>>();
    for (const r of refusedRows) {
      waiting.set(`${r.kind}:${r.guid}`, {
        kind: r.kind,
        guid: r.guid,
        alter_id: r.alterId,
        reason: CONNECTOR_REFUSED,
        field: r.field,
      });
    }
    for (const h of held) {
      waiting.set(`${h.kind}:${h.guid}`, {
        kind: h.kind,
        guid: h.guid,
        alter_id: h.alterId,
        reason: h.reason,
        field: HELD_FIELD[h.reason],
      });
    }
    if (waiting.size > 0) {
      await ctx.tx.execute(sql`
        select app.tally_refused_write(${input.entityId}::smallint, ${batch.company}::text,
          ${JSON.stringify([...waiting.values()].map((w) => ({ id: newId(), ...w })))}::jsonb)`);
    }
    const lastAlterId = checked.outcome.cursor;
    await ctx.tx.execute(sql`
      select app.tally_cursor_move(${input.entityId}::smallint, ${batch.company}::text,
                                   ${lastAlterId}::bigint)`);
    // TC3 reconciliation: the platform matches the sales, receipts and credit notes stored here.
    const toReconcile = rows.filter((r) => !RESTRICTED_TYPES.has(r.type)).length;
    if (toReconcile > 0) {
      ctx.emit({
        type: 'tally.batch.ingested',
        entityId: input.entityId,
        aggregateType: 'tally_cursor',
        aggregateId: cursor.id,
        payload: { vouchers: toReconcile },
      });
    }
    const accepted = { vouchersNew, vouchersChanged, vouchersUnchanged, ledgers };
    ctx.audit({
      aggregateType: 'tally_cursor',
      aggregateId: cursor.id,
      entityId: input.entityId,
      before: { lastAlterId: at },
      after: { lastAlterId, ...accepted, refused: refusedRows.length, held: held.length },
    });
    return { company: batch.company, accepted, lastAlterId, held };
  },
});

/**
 * The party ledgers' closing balances sent with a snapshot (or a part of it): a known ledger of
 * the company takes a later balance; an unknown GUID waits for its batch. Answers how many changed.
 */
async function writeBalances(
  ctx: CommandContext,
  entityId: number,
  snapshot: { company: string; ledgerBalances?: readonly TallyLedgerBalance[] | undefined },
): Promise<number> {
  const balances = snapshot.ledgerBalances ?? [];
  if (balances.length === 0) return 0;
  const [changed] = (await ctx.tx.execute(sql`
    select app.tally_ledger_balances_write(${entityId}::smallint, ${snapshot.company}::text,
      ${JSON.stringify(
        balances.map((b) => ({ guid: b.guid, closing_balance: b.closingBalance, as_of: b.asOf })),
      )}::jsonb) as n`)) as unknown as { n: number }[];
  return changed?.n ?? 0;
}

/** The GUIDs a snapshot over the limits would remove, for the person who confirms it. */
const NO_LIMITS = { maxShare: 1, alwaysAllow: Number.MAX_SAFE_INTEGER } as const;

/** The most GUIDs the connector is asked to send again in one answer (the contract's limit). */
const MISSING_SHOWN = 1000;

/**
 * Tombstones the stored vouchers of a snapshot: each through the machine's `tombstone` (gone from
 * the snapshot), then one definer call that marks them and appends their rows.
 */
async function tombstone(
  ctx: CommandContext,
  snapshotId: string,
  vouchers: readonly { guid: string; state: TallyVoucherState }[],
  actor: Actor,
): Promise<number> {
  const guids: string[] = [];
  for (const voucher of vouchers) {
    if (voucher.state === 'tombstoned' || voucher.state === 'reversed') continue;
    fire(voucher.state, 'tombstone', actor, ctx.now, false);
    guids.push(voucher.guid);
  }
  if (guids.length === 0) return 0;
  const [done] = (await ctx.tx.execute(sql`
    select app.tally_tombstone(${snapshotId}::uuid, ${textArray(guids)}::text[],
                               ${uuidArray(guids.map(() => newId()))}::uuid[]) as n`)) as unknown as {
    n: number;
  }[];
  return done?.n ?? 0;
}

/**
 * `tally.snapshot.record`: the daily list of every voucher GUID Tally holds for a company from
 * `fromDate` up to `asOf`. `diffSnapshot` compares it with the stored vouchers of those dates:
 * one stored before the snapshot was taken and missing from it is deleted or cancelled in Tally
 * and becomes a tombstone; GUIDs never received are sent back for the connector to read again.
 * A snapshot that would remove more than the limits allow (`DEFAULT_SNAPSHOT_LIMITS`: a tenth of
 * the live vouchers and more than twenty) is far likelier a wrong company or an empty export: it
 * is held with the GUIDs it would remove until Accounts confirms it (`tally.snapshot.confirm`).
 */
export const recordTallySnapshot = defineCommand({
  name: 'tally.snapshot.record',
  permission: 'tally.connector.sync',
  minScope: 'entity',
  input: TallySnapshotRecordInput,
  output: TallySnapshotRecordDto,
  auditFields: ['state', 'guidCount', 'tombstoned', 'missing', 'reappeared', 'ledgers'],
  auditInput: (input) => ({
    entityId: input.entityId,
    company: input.snapshot.company,
    asOf: input.snapshot.asOf,
    fromDate: input.snapshot.fromDate,
    guids: input.snapshot.voucherGuids.length,
    ledgerBalances: input.snapshot.ledgerBalances?.length ?? 0,
    part: input.snapshot.part ?? null,
  }),
  constraintReasons: { tally_snapshots_parts_check: 'tally_snapshot_part_mismatch' },
  async handler(ctx, input) {
    assertEntityInScope(ctx.entityIds, input.entityId);
    const { snapshot } = input;
    const asOf = new Date(snapshot.asOf);
    const ledgers = await writeBalances(ctx, input.entityId, snapshot);
    // A snapshot in parts is kept until its last part; then every part's GUIDs are compared.
    let id = newId();
    let voucherGuids = snapshot.voucherGuids;
    if (snapshot.part !== undefined) {
      const [part] = (await ctx.tx.execute(sql`
        select snapshot_id, complete, guids
          from app.tally_snapshot_part(${id}::uuid, ${input.entityId}::smallint,
            ${snapshot.company}::text, ${snapshot.asOf}::timestamptz, ${snapshot.fromDate}::date,
            ${snapshot.part.snapshotId}::uuid, ${snapshot.part.part}::smallint,
            ${snapshot.part.parts}::smallint,
            ${textArray(snapshot.voucherGuids)}::text[])`)) as unknown as {
        snapshot_id: string;
        complete: boolean;
        guids: string[];
      }[];
      if (part === undefined) throw new DomainError('internal', 'the part answered nothing');
      id = part.snapshot_id;
      if (!part.complete) {
        ctx.audit({
          aggregateType: 'tally_snapshot',
          aggregateId: id,
          entityId: input.entityId,
          after: { ledgers, state: 'receiving', guidCount: snapshot.voucherGuids.length },
        });
        return {
          snapshotId: id,
          state: 'receiving' as const,
          response: { company: snapshot.company, known: 0, tombstoned: 0, missingOnServer: [] },
        };
      }
      voucherGuids = part.guids;
    }
    const stored = (await knownVouchers(ctx, input.entityId, snapshot.company, null)).filter(
      // A voucher dated before the snapshot's first date is not in its list by design.
      (v) => v.voucher_date >= snapshot.fromDate,
    );
    const storedVouchers: StoredVoucher[] = stored.map((v) => ({
      guid: v.guid,
      receivedAt: new Date(v.received_at),
      tombstoned: v.state === 'tombstoned' || v.state === 'reversed',
    }));
    const list = { voucherGuids, asOf };
    const checked = diffSnapshot(storedVouchers, list, DEFAULT_SNAPSHOT_LIMITS);
    // Over the limits, the same diff without them names the GUIDs the person would confirm.
    const unlimited = checked.ok ? checked : diffSnapshot(storedVouchers, list, NO_LIMITS);
    if (!unlimited.ok)
      throw new DomainError('internal', 'the snapshot diff refused without limits');
    const { tombstones, missing, reappeared } = unlimited.diff;
    const state: 'applied' | 'held' = checked.ok ? 'applied' : 'held';
    const live = storedVouchers.filter((v) => !v.tombstoned).length;
    const guidCount = new Set(voucherGuids).size;
    await ctx.tx.execute(sql`
      select app.tally_snapshot_write(${id}::uuid, ${input.entityId}::smallint,
        ${snapshot.company}::text, ${snapshot.asOf}::timestamptz, ${snapshot.fromDate}::date,
        ${guidCount}::integer, ${live}::integer,
        ${state === 'applied' ? tombstones.length : 0}::integer, ${missing.length}::integer,
        ${reappeared.length}::integer, ${state}::text,
        ${textArray(state === 'held' ? tombstones : [])}::text[],
        ${textArray(missing.slice(0, MISSING_SHOWN))}::text[])`);
    let tombstoned = 0;
    if (state === 'applied' && tombstones.length > 0) {
      const states = new Map(stored.map((v) => [v.guid, v.state]));
      tombstoned = await tombstone(
        ctx,
        id,
        tombstones.map((guid) => ({ guid, state: states.get(guid) ?? 'received' })),
        CONNECTOR,
      );
    }
    // TC3 reconciliation: the platform undoes what the vouchers gone from Tally did.
    if (tombstoned > 0) {
      ctx.emit({
        type: 'tally.vouchers.tombstoned',
        entityId: input.entityId,
        aggregateType: 'tally_snapshot',
        aggregateId: id,
        payload: { count: tombstoned },
      });
    }
    ctx.audit({
      aggregateType: 'tally_snapshot',
      aggregateId: id,
      entityId: input.entityId,
      after: {
        ledgers,
        state,
        guidCount,
        tombstoned: state === 'held' ? tombstones.length : tombstoned,
        missing: missing.length,
        reappeared: reappeared.length,
      },
    });
    return {
      snapshotId: id,
      state,
      response: {
        company: snapshot.company,
        known: guidCount - missing.length,
        tombstoned,
        missingOnServer: missing.slice(0, MISSING_SHOWN),
      },
    };
  },
});

/** The refusal of a snapshot that no longer waits: with who confirmed it, when somebody did. */
async function notWaiting(ctx: CommandContext, snapshotId: string): Promise<DomainError> {
  const [snapshot] = (await ctx.tx.execute(sql`
    select state, confirmed_by::text as by from tally_snapshots
     where id = ${snapshotId}::uuid`)) as unknown as { state: string; by: string | null }[];
  const by = snapshot?.by ?? null;
  return new DomainError('conflict', 'the snapshot is not waiting', {
    reason: 'tally_snapshot_not_held',
    ...(snapshot?.state !== 'confirmed'
      ? {}
      : {
          changed: {
            what: 'check_confirmed',
            by: (await principalNames(ctx, [by])).get(by ?? '') ?? null,
          } satisfies MoneyChangeDto,
        }),
  });
}

/**
 * `tally.snapshot.confirm`: Accounts (`finance.recon.write`, a person) confirms a held snapshot of
 * a company of the request; the vouchers it would remove that are still live and were stored
 * before it was taken become tombstones, and the snapshot is confirmed. A snapshot a newer one
 * has superseded, or one already confirmed, is no longer waiting. It marks the records the person's
 * page listed, off the orders it named (`shown.mark`), and as many of each as it said, or nothing.
 */
export const confirmTallySnapshot = defineCommand({
  name: 'tally.snapshot.confirm',
  permission: 'finance.recon.write',
  minScope: 'entity',
  peopleOnly: true,
  input: TallySnapshotConfirmInput,
  output: TallySnapshotConfirmDto,
  auditFields: ['state', 'tombstoned'],
  // A digest of what the page showed: twelve digits in it are no identity number.
  unmaskedFields: ['shown.mark'],
  constraintReasons: { tally_snapshot_not_held: 'tally_snapshot_not_held' },
  async handler(ctx, input) {
    assertEntityInScope(ctx.entityIds, input.entityId);
    const [held] = (await ctx.tx.execute(sql`
      select entity_id, tally_company, as_of, state, held_guids
        from app.tally_snapshot_held(${input.snapshotId}::uuid)`)) as unknown as {
      entity_id: number;
      tally_company: string;
      as_of: Date | string;
      state: string;
      held_guids: string[];
    }[];
    if (held?.entity_id !== input.entityId) {
      throw new DomainError('not_found', 'no such snapshot', { reason: 'tally_snapshot_missing' });
    }
    if (held.state !== 'held') {
      throw await notWaiting(ctx, input.snapshotId);
    }
    // The records first, then what the page says of them, then the marking under their locks: a
    // record read from Tally again, or a payment matched, between any two of them shows as a
    // difference, and nothing is marked.
    ctx.heldToPage?.();
    const known = await knownVouchers(ctx, input.entityId, held.tally_company, held.held_guids);
    const asOf = new Date(held.as_of);
    const markable = known.filter(
      (v) => v.state !== 'tombstoned' && v.state !== 'reversed' && new Date(v.received_at) <= asOf,
    ).length;
    const { recordsMarked, paymentsUndone, mark } = input.shown;
    // What it would mark now; once it was marked here, which the refusal takes back, what was marked.
    const changed = (now: { recordsMarked: number; paymentsUndone: number } | undefined) =>
      new DomainError('conflict', 'the snapshot would mark other records than was shown', {
        reason: 'tally_snapshot_changed',
        ...(now === undefined
          ? {}
          : {
              changed: {
                what: 'check',
                records: now.recordsMarked,
                payments: now.paymentsUndone,
                sameCounts:
                  now.recordsMarked === recordsMarked && now.paymentsUndone === paymentsUndone,
              } satisfies MoneyChangeDto,
            }),
      });
    const effect = await readHeldEffect(ctx, input.snapshotId);
    if (
      effect?.recordsMarked !== recordsMarked ||
      effect.paymentsUndone !== paymentsUndone ||
      effect.mark !== mark
    ) {
      throw changed(effect);
    }
    // Two people at once: the second waits for the snapshot, and is told the first confirmed it.
    const tombstoned = await raced(
      ctx,
      'tally_snapshot_not_held',
      () =>
        tombstone(
          ctx,
          input.snapshotId,
          known.map((v) => ({ guid: v.guid, state: v.state })),
          { kind: 'principal', principal: ctx.principal },
        ),
      () => notWaiting(ctx, input.snapshotId),
    );
    const marked =
      tombstoned > 0 ? await readMarkedNow(ctx, input.snapshotId) : { paymentsUndone, mark };
    if (
      tombstoned !== markable ||
      marked.paymentsUndone !== paymentsUndone ||
      marked.mark !== mark
    ) {
      throw changed(
        tombstoned > 0
          ? { recordsMarked: tombstoned, paymentsUndone: marked.paymentsUndone }
          : await readHeldEffect(ctx, input.snapshotId),
      );
    }
    if (tombstoned === 0) {
      // Nothing left to remove: the snapshot is confirmed all the same.
      await ctx.tx.execute(sql`
        select app.tally_tombstone(${input.snapshotId}::uuid, '{}'::text[], '{}'::uuid[])`);
    } else {
      // TC3 reconciliation: the platform undoes what the vouchers gone from Tally did.
      ctx.emit({
        type: 'tally.vouchers.tombstoned',
        entityId: input.entityId,
        aggregateType: 'tally_snapshot',
        aggregateId: input.snapshotId,
        payload: { count: tombstoned },
      });
    }
    ctx.audit({
      aggregateType: 'tally_snapshot',
      aggregateId: input.snapshotId,
      entityId: input.entityId,
      before: { state: 'held' },
      after: { state: 'confirmed', tombstoned },
    });
    return { snapshotId: input.snapshotId, tombstoned };
  },
});

/**
 * `tally.heartbeat.record`: the connector's version, Tally's, its outbox depth and each mapped
 * company's reach and last AlterID, every five minutes. A company it names that is not mapped to
 * it is left out. Written for Integration health and the silence alert; nothing is audited, since
 * a heartbeat changes no business record.
 */
export const recordTallyHeartbeat = defineCommand({
  name: 'tally.heartbeat.record',
  permission: 'tally.connector.sync',
  minScope: 'entity',
  input: TallyHeartbeatRecordInput,
  output: TallyHeartbeatRecordDto,
  auditFields: [],
  auditWhen: 'changed',
  async handler(ctx, input) {
    const { heartbeat } = input;
    const [row] = (await ctx.tx.execute(sql`
      select app.tally_heartbeat_write(${heartbeat.connectorVersion}::text,
        ${heartbeat.tallyVersion}::text, ${heartbeat.queueDepth}::integer,
        ${heartbeat.heldRows ?? null}::integer,
        ${JSON.stringify(
          heartbeat.companies.map((c) => ({
            name: c.name,
            last_alter_id: c.lastAlterId,
            reachable: c.reachable,
            tally_last_alter_id: c.tallyLastAlterId ?? null,
            problem: c.problem ?? null,
          })),
        )}::jsonb) as n`)) as unknown as { n: number }[];
    // TC4: the connector's last self-update that failed, or none, for Integration health.
    await ctx.tx.execute(sql`
      select app.tally_update_report_write(${heartbeat.update?.version ?? null}::text,
                                           ${heartbeat.update?.problem ?? null}::text)`);
    return { companies: row?.n ?? 0 };
  },
});

/**
 * `tally.connector.record_alert`: the hourly jobs check (`system:workers`, `platform.jobs.check`)
 * sent an alert about a connector, silent for thirty minutes or holding rows it could not send,
 * and records when, so each goes out once per stretch (`shouldAlertSilence`). Through one definer;
 * it reads nothing of any company.
 */
export const recordTallyAlert = defineCommand({
  name: 'tally.connector.record_alert',
  permission: 'platform.jobs.check',
  minScope: 'all',
  input: RecordTallyAlertInput,
  output: RecordTallyAlertDto,
  auditFields: ['alert'],
  async handler(ctx, input) {
    const [row] = (await ctx.tx.execute(sql`
      select app.tally_connector_alerted(${input.connectorId}::uuid, ${input.alert}::text) as ok`)) as unknown as {
      ok: boolean;
    }[];
    const recorded = row?.ok === true;
    if (recorded) {
      ctx.audit({
        aggregateType: 'tally_connector',
        aggregateId: input.connectorId,
        entityId: null,
        after: { alert: input.alert },
      });
    }
    return { recorded };
  },
});
