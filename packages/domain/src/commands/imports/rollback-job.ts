import {
  DomainError,
  IMPORT_LIMITS,
  ImportJobDto,
  RollbackImportJobInput,
  type ImplementedImportKind,
} from '@shakti/contracts';
import { schema, type RequestTx } from '@shakti/db';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import { assertImportJobMove, notAtThisStep } from '../../imports/job-state';
import { rollbackChunks } from '../../imports/row-key';
import { restoreVendorUpdates } from '../../imports/vendor-restore';
import { lockVendors, undoVendorRows } from '../../imports/vendor-rows';
import { recheckSitePins } from '../../imports/commit-pin-codes';
import { reverseOpeningStock } from '../../imports/opening-stock';
import { undoInstalledBase } from '../../imports/installed-base';
import {
  assertEntityInScope,
  assertGroupImport,
  assertVendorImport,
  assertItemImport,
  assertInstalledBaseImport,
  assertJobCompaniesCovered,
  implementedKind,
  jobState,
  loadJob,
  toImportJobDto,
  updateJob,
} from './shared';

/** A record of the job the caller can no longer change stops the whole rollback. */
function blocked(): DomainError {
  return new DomainError('forbidden', 'a record of this import is out of reach', {
    reason: 'import_rollback_blocked',
  });
}

const NONE: ReadonlySet<string> = new Set();

/**
 * The customers of one chunk that are now in use in any company, which the rollback keeps
 * (`app.import_accounts_in_use`, which sees past the caller's companies). The helper first locks
 * the chunk's customers and their contacts until the transaction ends, so none is taken on, given
 * a lead or a consent between its answer and the archiving.
 */
async function accountsInUse(
  tx: RequestTx,
  jobId: string,
  ids: readonly string[],
): Promise<ReadonlySet<string>> {
  if (ids.length === 0) return NONE;
  const rows = (await tx.execute(
    sql`select app.import_accounts_in_use(${jobId},
          array(select jsonb_array_elements_text(${JSON.stringify(ids)}::jsonb)::uuid)) as id`,
  )) as unknown as { id: string }[];
  return new Set(rows.map((row) => row.id));
}

/**
 * The leads of one chunk that are now in use, which the rollback keeps (DOM-3): a lead with a
 * quote, an order or a call, or a sizing, a timeline row, a tag or a change by someone other than
 * the importer (`app.import_leads_in_use`, which sees past the caller's scope). The helper first
 * locks the chunk's leads until the transaction ends, so none is quoted, ordered or called between
 * its answer and the archiving.
 */
async function leadsInUse(
  tx: RequestTx,
  jobId: string,
  ids: readonly string[],
): Promise<ReadonlySet<string>> {
  if (ids.length === 0) return NONE;
  const rows = (await tx.execute(
    sql`select app.import_leads_in_use(${jobId},
          array(select jsonb_array_elements_text(${JSON.stringify(ids)}::jsonb)::uuid)) as id`,
  )) as unknown as { id: string }[];
  return new Set(rows.map((row) => row.id));
}

/**
 * Undoes one chunk of records, answering how many it archived or removed: leads and customers are
 * archived unless one is in use (`inUse`); the offices the job added to the PIN code master are
 * removed, and the sites with their PINs are checked again.
 */
async function undo(
  ctx: CommandContext,
  tx: RequestTx,
  kind: ImplementedImportKind,
  ids: readonly string[],
  inUse: ReadonlySet<string>,
): Promise<number> {
  if (ids.length === 0) return 0;
  const actor = ctx.principal.id;
  if (kind === 'leads') {
    const o = schema.opportunities;
    const free = ids.filter((id) => !inUse.has(id));
    if (free.length === 0) return 0;
    const visible = await tx.select({ id: o.id }).from(o).where(inArray(o.id, free)).for('update');
    if (visible.length !== free.length) throw blocked();
    const changed = await tx
      .update(o)
      .set({ archivedAt: ctx.now, updatedBy: actor })
      .where(and(inArray(o.id, free), isNull(o.archivedAt)))
      .returning({ id: o.id });
    return changed.length;
  }
  if (kind === 'accounts') {
    const a = schema.accounts;
    const free = ids.filter((id) => !inUse.has(id));
    if (free.length === 0) return 0;
    const visible = await tx.select({ id: a.id }).from(a).where(inArray(a.id, free)).for('update');
    if (visible.length !== free.length) throw blocked();
    const changed = await tx
      .update(a)
      .set({ archivedAt: ctx.now, updatedBy: actor })
      .where(and(inArray(a.id, free), isNull(a.archivedAt)))
      .returning({ id: a.id });
    return changed.length;
  }
  // H1 stock ledger: an opening stock job's movements are reversed, refused whole when any of
  // the stock has moved on since.
  if (kind === 'opening_stock') return reverseOpeningStock(tx, ids);
  // Items are taken out of sale through their command, never here (`undoItems`).
  if (kind === 'items') throw new DomainError('internal', 'items are undone through undoItems');
  const p = schema.pinCodes;
  const removed = await tx
    .delete(p)
    .where(inArray(p.id, [...ids]))
    .returning({ id: p.id, pin: p.pin });
  await recheckSitePins(
    tx,
    removed.map((office) => office.pin),
  );
  return removed.length;
}

/**
 * `imports.job.rollback` (design §8): undoes what the job made, newest row first in batches of
 * 500, and marks those rows rolled back. Leads are archived, except one now in use (a quote, an
 * order or a call, or a sizing, a timeline row, a tag or a change by someone other than the
 * importer: `app.import_leads_in_use`, DOM-3), which is kept and counted as kept; the customers
 * they made stay in the shared customer master (ADR 0008), where another company or a later lead
 * may already use them. A customers file's new customers are archived, except one now in use in
 * any company (a live lead, a consent, a company that took the customer on since, an activity or a
 * lead's tag someone other than the importer added, a quote, an order, dealer terms or outstanding,
 * a call, or a change to the customer by someone else: `app.import_accounts_in_use`, DOM-V1),
 * asked chunk by chunk under a lock on the chunk's records, and seeing past the caller's
 * companies; a customer a row was
 * linked to keeps the companies the row added. The request must act for every company the rows name. The offices a PIN code file
 * added are removed and the sites with their PINs checked again; an office it corrected keeps the
 * correction. The vendors a vendor list added are removed, or archived when something names one or
 * somebody wrote in it since, which is counted as kept. The items an items file added are taken out of sale, except one a kit still sold
 * holds; the items it changed keep the change. Every row whose record, or whose change to one, is
 * kept because it is in use is marked (`import_rows.kept_in_use`), so the counts and the rows say
 * it stayed. A record the caller can no longer change stops the whole rollback, so nothing is half
 * undone. A job sent back to its check part way (`imports.job.commit_batch`) may be undone too; the
 * rows still waiting stay unadded.
 */
export const rollbackImportJob = defineCommand({
  name: 'imports.job.rollback',
  permission: 'imports.write',
  minScope: 'entity',
  alsoRequires: [{ permission: 'crm.lead.write', minScope: 'own' }],
  input: RollbackImportJobInput,
  output: ImportJobDto,
  auditFields: [
    'state',
    'committedRows',
    'rolledBackRows',
    'archived',
    'kept',
    'batches',
    // U1: the vendors a vendor list's rollback removed, and those it restored (review M4, M5).
    'removed',
    'restored',
  ],
  async handler(ctx, input) {
    assertEntityInScope(ctx.entityIds, input.entityId);
    const loaded = await loadJob(ctx.tx, input.entityId, input.jobId, true);
    const before = jobState(loaded.job);
    // A job back at its check has something to undo only once some of its rows were added.
    if (before === 'previewed' && loaded.job.committedRows === 0) throw notAtThisStep(before);
    assertImportJobMove(before, 'rolled_back');
    const job = loaded.job;
    const kind = implementedKind(job);
    if (kind === 'pin_codes') await assertGroupImport(ctx);
    if (kind === 'vendors') assertVendorImport(ctx.principal);
    if (kind === 'items') await assertItemImport(ctx);
    if (kind === 'installed_base') assertInstalledBaseImport(ctx.principal);
    assertJobCompaniesCovered(ctx.entityIds, job);
    const actor = ctx.principal.id;
    const r = schema.importRows;

    const committed = await ctx.tx
      .select({ rowNo: r.rowNo, createdId: r.createdId, createdType: r.createdType })
      .from(r)
      .where(and(eq(r.jobId, job.id), eq(r.state, 'committed')));
    // A row linked to an existing customer, or one that updated an existing vendor (U1), made
    // nothing to undo.
    const recordOf = new Map(
      committed.map((row) => [
        row.rowNo,
        row.createdType === 'account_link' || row.createdType === 'vendor_update'
          ? null
          : row.createdId,
      ]),
    );
    const batches: { fromRow: number; toRow: number; rows: number }[] = [];
    let archived = 0;
    // The rows whose record, or whose change to one, the undo leaves because it is in use.
    const kept = new Set<number>();
    // U1: a vendor list's updated vendors are restored first, then its new vendors undone.
    let removed = 0;
    let restored = 0;
    if (kind === 'vendors') {
      await lockVendors(
        ctx.tx,
        committed.flatMap((row) => (row.createdId === null ? [] : [row.createdId])),
      );
      const done = await restoreVendorUpdates(ctx, ctx.tx, job.id);
      restored = done.restored;
      for (const rowNo of done.keptRows) kept.add(rowNo);
    }
    for (const chunk of rollbackChunks(
      committed.map((row) => row.rowNo),
      IMPORT_LIMITS.batchSize,
    )) {
      const ids = [
        ...new Set(
          chunk.flatMap((rowNo) => {
            const id = recordOf.get(rowNo);
            return id === null || id === undefined ? [] : [id];
          }),
        ),
      ];
      let inUse =
        kind === 'accounts'
          ? await accountsInUse(ctx.tx, job.id, ids)
          : kind === 'leads'
            ? await leadsInUse(ctx.tx, job.id, ids)
            : NONE;
      if (kind === 'vendors') {
        const done = await undoVendorRows(ctx.tx, job.entityId, job.id, ids);
        removed += done.removed;
        archived += done.archived;
        inUse = done.written;
      } else if (kind === 'items') {
        const items = await undoItems(ctx, ctx.tx, job.id, ids);
        archived += items.archived;
        inUse = items.kept;
      } else if (kind === 'installed_base') {
        // R3: a serial a claim or a movement has used since stays with its customer.
        const serials = await undoInstalledBase(ctx.tx, job.id, ids);
        removed += serials.removed;
        inUse = new Set(serials.kept);
      } else {
        archived += await undo(ctx, ctx.tx, kind, ids, inUse);
      }
      for (const rowNo of chunk) if (inUse.has(recordOf.get(rowNo) ?? '')) kept.add(rowNo);
      for (const keptInUse of [false, true]) {
        const these = chunk.filter((rowNo) => kept.has(rowNo) === keptInUse);
        if (these.length === 0) continue;
        await ctx.tx
          .update(r)
          .set({ state: 'rolled_back', keptInUse, updatedBy: actor })
          .where(and(eq(r.jobId, job.id), inArray(r.rowNo, these)));
      }
      batches.push({
        fromRow: chunk[0] ?? 0,
        toRow: chunk[chunk.length - 1] ?? 0,
        rows: chunk.length,
      });
    }

    const rolledBack = await updateJob(ctx.tx, loaded, { state: 'rolled_back', updatedBy: actor });
    ctx.audit({
      aggregateType: 'import_job',
      aggregateId: job.id,
      entityId: job.entityId,
      before: { state: before, committedRows: job.committedRows },
      after: {
        state: 'rolled_back',
        rolledBackRows: committed.length,
        archived,
        kept: kept.size,
        batches,
        ...(kind === 'vendors' ? { removed, restored } : {}),
        ...(kind === 'installed_base' ? { removed } : {}),
      },
    });
    ctx.emit({
      type: 'imports.job.rolled_back',
      entityId: job.entityId,
      aggregateType: 'import_job',
      aggregateId: job.id,
      payload: { kind, rolledBackRows: committed.length },
    });
    return toImportJobDto(rolledBack);
  },
});

/**
 * Takes the items an items file added out of sale (C5), one chunk at a time: the chunk's items
 * are locked first, so no kit takes one on meanwhile; an item a kit still sold holds is kept, and
 * one already out of sale is left as it is. Each item taken out names the job, which tells it from
 * one a person takes out (`items.archived_by_import`). The items a file changed keep the
 * change, whose before and after the Activity log holds. The job's own audit row counts what was archived and kept, as
 * a leads rollback does, rather than a row per item (a file of thousands of items in one
 * transaction). The write policies of `items` allow it only in a request for every company.
 */
async function undoItems(
  ctx: CommandContext,
  tx: RequestTx,
  jobId: string,
  ids: readonly string[],
): Promise<{ archived: number; kept: ReadonlySet<string> }> {
  if (ids.length === 0) return { archived: 0, kept: NONE };
  const i = schema.items;
  const visible = await tx
    .select({ id: i.id })
    .from(i)
    .where(inArray(i.id, [...ids]))
    .for('update');
  if (visible.length !== new Set(ids).size) throw blocked();
  const held = await tx
    .selectDistinct({ id: schema.kitComponents.itemId })
    .from(schema.kitComponents)
    .innerJoin(schema.kits, eq(schema.kits.id, schema.kitComponents.kitId))
    .where(and(inArray(schema.kitComponents.itemId, [...ids]), isNull(schema.kits.archivedAt)));
  const inKit = new Set(held.map((h) => h.id));
  const free = ids.filter((id) => !inKit.has(id));
  if (free.length === 0) return { archived: 0, kept: inKit };
  const changed = await tx
    .update(i)
    .set({
      isActive: false,
      archivedAt: ctx.now,
      archivedByImport: jobId,
      updatedBy: ctx.principal.id,
    })
    .where(and(inArray(i.id, free), isNull(i.archivedAt)))
    .returning({ id: i.id });
  return { archived: changed.length, kept: inKit };
}
