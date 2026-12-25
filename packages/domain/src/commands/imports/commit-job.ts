import {
  CommitImportBatchInput,
  CommitImportJobInput,
  DomainError,
  hasGrant,
  ImportCheckAsRead,
  ImportJobDto,
  type ImplementedImportKind,
  type ImportCreatedType,
  type ImportRowErrorDto,
} from '@shakti/contracts';
import { schema, type RequestTx } from '@shakti/db';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { assertAsRead, lastChangeOf } from '../../command/as-read';
import type { CommandContext } from '../../command/context';
import { defineCommand, type Requirement } from '../../command/define-command';
import {
  IMPORT_BATCH_BUDGET_MS,
  importBatchSettings,
  ROW_BY_ROW_SLICE_MS,
  SET_BASED_MIN_MS,
} from '../../imports/batch-settings';
import { commitAccountBatch } from '../../imports/commit-accounts';
import { commitLeadBatch, RowByRowNeeded, type BatchRow } from '../../imports/commit-leads';
import { commitItemRow, ItemRowRefused } from '../../imports/commit-items';
import { commitPinCodeBatch } from '../../imports/commit-pin-codes';
import { commitOpeningStockBatch } from '../../imports/opening-stock';
import {
  commitInstalledBaseBatch,
  commitInstalledBaseRow,
  InstalledBaseRowRefused,
} from '../../imports/installed-base';
import { assertImportJobMove } from '../../imports/job-state';
import { importRowKey } from '../../imports/row-key';
import { isSuggested } from '../../imports/suggested-rows';
import { keepMappedCells, lockFileVendors } from '../../imports/vendor-rows';
import { commitVendorRow } from '../../imports/vendors';
import { createLead } from '../crm/create-lead';
import { addsPeopleOrVendors, checkJobRows, rowsMatchedSince } from './preview-job';
import {
  assertContentNotImported,
  assertEntityInScope,
  assertGroupImport,
  assertItemImport,
  assertInstalledBaseImport,
  assertJobCompaniesCovered,
  assertVendorImport,
  assertNotPurged,
  countRows,
  implementedKind,
  jobState,
  loadJob,
  lockAdding,
  parseMappingFor,
  parseStoredMapping,
  toImportJobDto,
  updateJob,
  type LoadedJob,
} from './shared';

/** The command's refusal of a customer a colleague looks after in the company (AUDIT M25). */
function isHeldByColleague(error: unknown): boolean {
  return (
    error instanceof DomainError &&
    error.code === 'conflict' &&
    error.details?.reason === 'customer_held_by_colleague'
  );
}

/** The finding a row set aside for a held customer carries, in the job's reconciliation. */
const HELD_BY_COLLEAGUE: ImportRowErrorDto = { field: 'phone', code: 'customer_held_by_colleague' };

/**
 * The refusals of one row that set the row aside with a reason of its own, the rest of the batch
 * going on: a customer a colleague looks after, a referral code no active partner of the company
 * has (a code stopped, or its partner archived, since the preview checked it), and a vendor a
 * person archived since then.
 */
function rowRefusal(error: unknown): ImportRowErrorDto | undefined {
  if (isHeldByColleague(error)) return HELD_BY_COLLEAGUE;
  // An items row the catalogue no longer takes as the preview found it (C5).
  if (error instanceof ItemRowRefused) return error.finding;
  // R3: an installed base row the database refused (a serial another company holds).
  if (error instanceof InstalledBaseRowRefused) return error.finding;
  if (error instanceof DomainError && error.details?.reason === 'referral_code_unknown') {
    return { field: 'referralCode', code: 'referral_code_unknown' };
  }
  if (error instanceof DomainError && error.details?.reason === 'vendor_archived') {
    return { field: 'gstin', code: 'vendor_archived' };
  }
  return undefined;
}

export { IMPORT_BATCH_BUDGET_MS, ROW_BY_ROW_SLICE_MS, SET_BASED_MIN_MS };

/** Why a batch skipped the set-based path: a fixed phrase for the log. */
const TOO_LITTLE_TIME = 'too little time for the set-based path';

/** The set-based try reached its deadline between statements. */
class DeadlinePassed extends Error {
  constructor() {
    super('the set-based try reached its deadline');
    this.name = 'DeadlinePassed';
  }
}

/**
 * SQLSTATEs that mean another transaction kept the batch waiting (`lock_not_available`) or a
 * statement ran out of time (`query_canceled`): no fault of the job, so the batch is not failed
 * but the error goes to the worker, whose route answers a retryable 503.
 */
const RETRYABLE_STATES = new Set(['55P03', '57014']);

/** The SQLSTATE an error carries, bare or as the runner's domain error. */
function databaseState(error: unknown): string | undefined {
  for (let e: unknown = error, depth = 0; e instanceof Error && depth < 5; depth += 1) {
    const state =
      e instanceof DomainError ? e.details?.sqlstate : (e as Error & { code?: unknown }).code;
    if (typeof state === 'string' && /^[0-9A-Z]{5}$/.test(state)) return state;
    e = e.cause;
  }
  return undefined;
}

/**
 * Why the set-based path gave the batch up, for the log: the fixed phrase of `RowByRowNeeded`, the
 * deadline, or the code of a refusal or a database error. Never an error message, which may carry
 * a value from the file.
 */
function setBasedReason(error: unknown): string {
  if (error instanceof RowByRowNeeded) return error.why;
  if (error instanceof DeadlinePassed) return 'the set-based deadline passed';
  if (error instanceof DomainError) return error.code;
  for (let e: unknown = error, depth = 0; e instanceof Error && depth < 4; depth += 1) {
    const code = (e as Error & { code?: unknown }).code;
    if (typeof code === 'string' && /^[0-9A-Z]{5}$/.test(code)) return `database_${code}`;
    e = e.cause;
  }
  return 'unknown';
}

/** Committing creates leads and customers, so it needs those rights as well (AUDIT L9). */
const LEAD_WRITE = [
  { permission: 'crm.lead.write', minScope: 'own' },
  { permission: 'crm.account.write', minScope: 'own' },
] as const satisfies readonly Requirement[];

/** How many rows of a job that are ready to add may already be on the list. */
export async function suggestedRows(tx: RequestTx, jobId: string): Promise<number> {
  const [row] = (await tx.execute(sql`
    select count(*)::int as rows from import_rows r
     where r.job_id = ${jobId} and ${isSuggested(sql`r.state`, sql`r.dedupe_json`)}`)) as unknown as {
    rows: number;
  }[];
  return row?.rows ?? 0;
}

/**
 * `imports.job.commit` (IMP-01): a previewed job with valid rows starts committing, unless a job of
 * another upload with the same content is adding its rows or has added them in the company
 * (`import_file_duplicate`, asked under the company's lock on that content, so two such jobs never
 * both commit). The customers and vendors its rows may be are looked up again first: when one has
 * come since the check, the whole check runs again and the job is answered still `previewed`, with
 * the new match on its row, for the person to see before they add it. A job its batches sent back
 * part way starts again the same way, with the rows that wait. The rows go in batch by batch
 * through `imports.job.commit_batch`, run by the import worker; asking again while the job commits
 * changes nothing, so the screen can ask the worker to carry on. The page sends the check it showed
 * (`seen`): another person may have matched the columns another way, or checked the rows again and
 * found some that may already be on the list.
 */
export const commitImportJob = defineCommand({
  name: 'imports.job.commit',
  permission: 'imports.write',
  minScope: 'entity',
  alsoRequires: LEAD_WRITE,
  input: CommitImportJobInput,
  output: ImportJobDto,
  auditFields: [
    'state',
    'validRows',
    'committedRows',
    'invalidRows',
    'skippedRows',
    'suggested',
    'linked',
    'companies',
  ],
  async handler(ctx, input) {
    assertEntityInScope(ctx.entityIds, input.entityId);
    const loaded = await loadJob(ctx.tx, input.entityId, input.jobId, true);
    const before = jobState(loaded.job);
    if (before === 'committing') {
      // Nothing is changed: the rows go in as whoever started them read them.
      ctx.heldToPage?.();
      return toImportJobDto(loaded);
    }
    assertImportJobMove(before, 'committing');
    // Only a job left before adding is purged with nowhere to go; a finished one says its state.
    assertNotPurged(loaded.job);
    assertJobCompaniesCovered(ctx.entityIds, loaded.job);
    if (implementedKind(loaded.job) === 'pin_codes') await assertGroupImport(ctx);
    if (implementedKind(loaded.job) === 'vendors') assertVendorImport(ctx.principal);
    if (implementedKind(loaded.job) === 'items') await assertItemImport(ctx);
    if (implementedKind(loaded.job) === 'installed_base') {
      assertInstalledBaseImport(ctx.principal);
    }
    // Another job of the same content may have been started beside this one, and committed since.
    const [content] = await ctx.tx
      .select({ id: schema.files.id, sha256: schema.files.sha256 })
      .from(schema.files)
      .where(eq(schema.files.id, loaded.job.fileId))
      .limit(1);
    if (!content) throw new DomainError('internal', 'an import job without its file');
    await assertContentNotImported(ctx.tx, input.entityId, content, true);
    const { validRows, committedRows, mappingJson } = loaded.job;
    await assertAsRead(ctx, {
      seen: input.seen,
      now: {
        readyRows: validRows - committedRows,
        mapping: mappingJson === null ? null : parseStoredMapping(mappingJson),
        suggested: await suggestedRows(ctx.tx, loaded.job.id),
      },
      dto: ImportCheckAsRead,
      by: lastChangeOf([loaded.job]),
    });
    // Of a job back at its check part way, the rows added are ready rows still.
    if (validRows <= committedRows) {
      throw new DomainError('validation_failed', 'no valid rows to import', {
        reason: 'import_nothing_to_commit',
      });
    }
    if ((await rowsMatchedSince(ctx.tx, loaded)).length > 0) {
      const checked = await checkJobRows(ctx, loaded);
      ctx.audit({
        aggregateType: 'import_job',
        aggregateId: loaded.job.id,
        entityId: input.entityId,
        before: { state: before },
        after: checked.found,
      });
      return toImportJobDto(checked.job);
    }
    // U1 review L9: once a vendor list is committed, its rows keep only the mapped columns' cells.
    if (implementedKind(loaded.job) === 'vendors') {
      const mapping = parseMappingFor('vendors', loaded.job.mappingJson);
      await keepMappedCells(ctx.tx, input.entityId, loaded.job.id, Object.values(mapping.columns));
    }
    const committing = await updateJob(ctx.tx, loaded, {
      state: 'committing',
      updatedBy: ctx.principal.id,
    });
    ctx.audit({
      aggregateType: 'import_job',
      aggregateId: loaded.job.id,
      entityId: input.entityId,
      before: { state: before },
      after: { state: 'committing', validRows: loaded.job.validRows },
    });
    return toImportJobDto(committing);
  },
});

/**
 * A dealer row is judged again by the person committing (DOM-1): someone without
 * `sales.credit.write` at company scope, who may commit a job an Executive previewed, sets every
 * valid row of the job that would make a dealer aside as invalid with `dealer_needs_executive`,
 * counted with the invalid rows, instead of failing the batch at it. Answers the job as it is now.
 */
async function refuseDealerRows(
  ctx: CommandContext,
  loaded: LoadedJob,
  kind: ImplementedImportKind,
): Promise<LoadedJob> {
  if (
    kind === 'pin_codes' ||
    kind === 'items' ||
    hasGrant(ctx.principal.permissions, 'sales.credit.write', 'entity')
  ) {
    return loaded;
  }
  const r = schema.importRows;
  const set = await ctx.tx
    .update(r)
    .set({
      state: 'invalid',
      heldBack: false,
      errorsJson: [{ field: 'accountType', code: 'dealer_needs_executive' }],
      updatedBy: ctx.principal.id,
    })
    .where(
      and(
        eq(r.jobId, loaded.job.id),
        eq(r.state, 'valid'),
        sql`${r.normalisedJson} #>> '{account,type}' = 'dealer'`,
      ),
    )
    .returning({ rowNo: r.rowNo });
  if (set.length === 0) return loaded;
  return updateJob(ctx.tx, loaded, {
    validRows: loaded.job.validRows - set.length,
    invalidRows: loaded.job.invalidRows + set.length,
    updatedBy: ctx.principal.id,
  });
}

/**
 * `imports.job.commit_batch` (design §8 and phase1 §6.3): the next valid rows of a committing
 * job, in file order, inside one savepoint: first set-based for the whole batch (leads as
 * `crm.lead.create` makes them, each with the idempotency key `import:{job}:{row}`; customers with
 * a relationship per company; offices of the PIN code master), then row by row when the batch
 * holds anything the set-based path does not handle or a row is refused, so the row at fault is
 * the one recorded. A row refused because a colleague looks after that customer in the company
 * (`customer_held_by_colleague`), or because a person archived its vendor since the check
 * (`vendor_archived`), is marked invalid with that reason, and the rest of the batch goes on. A row that may be a customer or vendor who came since the check is held back before any
 * is added (`rowsMatchedSince`), and the rest go on; the look is made under the lock that lets one
 * job at a time add in the company (`lockAdding`), kept until the batch commits, so of two files
 * with one new name the second sees what the first has added. When only rows held back are left,
 * they are checked again and the job goes back to `previewed` with their matches shown, for the
 * person to add or leave (`handBack`). Any other row that fails rolls the whole batch back, and the
 * job stops there as `failed` with the batch and the row recorded; the rows committed by earlier
 * batches stay until the job is rolled back.
 *
 * The batch keeps to the time of `importBatchSettings`: the set-based try has one deadline across
 * all its statements, each cut off at the time left until it (`statement_timeout`), and is not
 * made with less than `SET_BASED_MIN_MS` left; a row-by-row slice then runs for
 * `ROW_BY_ROW_SLICE_MS` at most, the rows done so far are the batch, and the rest wait for the
 * next. No number lock: `crm.lead.create` leaves it out for an import row (`inImportBatch`), so a
 * batch waits on no lead form; batches of one job still take turns on the job row. A lock wait that runs out (55P03) or a statement cut off (57014) outside the
 * set-based try fails nothing: the error goes to the worker to try the batch again, and the job
 * fails only after the queue's last retry (`imports.job.fail`). When no valid row is left the job
 * is `committed`. Each batch takes the next number from the job's count of batches, a batch whose
 * every row was refused included. One audit row per batch records the job, the row range and the
 * counts; the leads write no row of their own (design §8), and their events are stored only when
 * the batch commits.
 */
export const commitImportBatch = defineCommand({
  name: 'imports.job.commit_batch',
  permission: 'imports.write',
  minScope: 'entity',
  alsoRequires: LEAD_WRITE,
  input: CommitImportBatchInput,
  output: ImportJobDto,
  auditFields: [
    'state',
    'batch',
    'fromRow',
    'toRow',
    'rows',
    'committedRows',
    'failedBatch',
    'failedRow',
    'errorCode',
    'refusedRows',
    'heldBackRows',
    'validRows',
    'invalidRows',
    'skippedRows',
    'suggested',
    'linked',
    'companies',
  ],
  async handler(ctx, input) {
    // The batch's time runs from here: a wait for the job's row, held by another batch, counts.
    const settings = importBatchSettings;
    const started = settings.now();
    assertEntityInScope(ctx.entityIds, input.entityId);
    const found = await loadJob(ctx.tx, input.entityId, input.jobId, true);
    if (jobState(found.job) !== 'committing') return toImportJobDto(found);
    // The worker acts for the companies the preview found; a person who has lost one stops here.
    assertJobCompaniesCovered(ctx.entityIds, found.job);
    const kind = implementedKind(found.job);
    let loaded = await refuseDealerRows(ctx, found, kind);
    let job = loaded.job;
    if (kind === 'pin_codes') await assertGroupImport(ctx);
    if (kind === 'vendors') assertVendorImport(ctx.principal);
    if (kind === 'items') await assertItemImport(ctx);
    if (kind === 'installed_base') assertInstalledBaseImport(ctx.principal);
    const commit = KIND_COMMITS[kind];
    const actor = ctx.principal.id;
    const r = schema.importRows;
    const batchNo = job.batchCount + 1;

    const next = await ctx.tx
      .select({ rowNo: r.rowNo, input: r.normalisedJson })
      .from(r)
      .where(and(eq(r.jobId, job.id), eq(r.state, 'valid'), eq(r.heldBack, false)))
      .orderBy(asc(r.rowNo))
      .limit(input.batchSize);

    if (next.length === 0) {
      if ((await countRows(ctx.tx, job.id, 'valid')) > 0) {
        loaded = await handBack(ctx, loaded);
        job = loaded.job;
        if (jobState(job) === 'previewed') return toImportJobDto(loaded);
      }
      const committed = await updateJob(ctx.tx, loaded, { state: 'committed', updatedBy: actor });
      ctx.audit({
        aggregateType: 'import_job',
        aggregateId: job.id,
        entityId: job.entityId,
        before: { state: 'committing' },
        after: { state: 'committed', committedRows: job.committedRows },
      });
      ctx.emit({
        type: 'imports.job.committed',
        entityId: job.entityId,
        aggregateType: 'import_job',
        aggregateId: job.id,
        payload: { kind, committedRows: job.committedRows, batches: Math.max(job.batchCount, 1) },
      });
      return toImportJobDto(committed);
    }

    // Who came since the check is looked for now, with no other job adding until this batch ends.
    let held: number[] = [];
    if (addsPeopleOrVendors(kind)) {
      await lockAdding(ctx.tx, job, kind);
      held = await rowsMatchedSince(
        ctx.tx,
        loaded,
        next.map((row) => row.rowNo),
      );
      if (held.length > 0) {
        await ctx.tx
          .update(r)
          .set({ heldBack: true, updatedBy: actor })
          .where(and(eq(r.jobId, job.id), inArray(r.rowNo, held)));
      }
    }
    const heldRows = new Set(held);
    const rows = next.filter((row) => !heldRows.has(row.rowNo));
    if (kind === 'vendors') await lockFileVendors(ctx.tx, rows);

    // Every row the batch went through is committed; a row that made a record names it, of the
    // kind's type unless the row says otherwise (a customers row linked to an existing customer).
    const markCommitted = (sp: RequestTx, done: readonly number[], created: readonly Made[]) => {
      const made = new Map(created.map((c) => [c.rowNo, c]));
      const marks = done.map((rowNo) => ({
        rowNo,
        id: made.get(rowNo)?.id ?? null,
        type: made.get(rowNo)?.type ?? commit.createdType,
      }));
      return sp.execute(sql`
        update import_rows r
           set state = 'committed',
               created_type = case when x.id is null then null else x.type end,
               created_id = x.id, committed_batch = ${batchNo}, updated_by = ${actor}
          from jsonb_to_recordset(${JSON.stringify(marks)}::jsonb)
               as x("rowNo" int, id uuid, type text)
         where r.job_id = ${job.id} and r.row_no = x."rowNo"`);
    };

    const refuseRows = async (
      sp: RequestTx,
      rowNos: readonly number[],
      finding: (rowNo: number) => ImportRowErrorDto = () => HELD_BY_COLLEAGUE,
    ) => {
      const byFinding = new Map<string, { error: ImportRowErrorDto; rowNos: number[] }>();
      for (const rowNo of rowNos) {
        const error = finding(rowNo);
        const key = `${error.field}:${error.code}`;
        const group = byFinding.get(key) ?? { error, rowNos: [] };
        group.rowNos.push(rowNo);
        byFinding.set(key, group);
      }
      for (const { error, rowNos: these } of byFinding.values()) {
        await sp
          .update(r)
          .set({ state: 'invalid', errorsJson: [error], updatedBy: actor })
          .where(and(eq(r.jobId, job.id), inArray(r.rowNo, these)));
      }
    };

    let failedRow: number | undefined;
    // The rows refused for a customer a colleague looks after, or a referral code no partner has.
    let refused: number[] = [];
    // The rows this batch went through: all of them, unless the time ran out row by row.
    let done = rows;
    try {
      // Why the batch goes row by row, when it does.
      let rowByRow: { level: 'info' | 'warn'; reason: string } | undefined;
      // The set-based try ends here, leaving the row-by-row slice its time within the budget.
      const deadline = started + settings.budgetMs - settings.sliceMs;
      if (deadline - settings.now() < SET_BASED_MIN_MS) {
        rowByRow = { level: 'info', reason: TOO_LITTLE_TIME };
      } else {
        try {
          // The whole batch in a few statements (docs/04-architecture-appendix/import-scale.md), none of them
          // allowed past the deadline; the savepoint's end puts the timeout back.
          await ctx.savepoint(async (sp) => {
            const [prior] = (await sp.execute(
              sql`select current_setting('statement_timeout') as timeout`,
            )) as unknown as { timeout: string }[];
            const keep = async (tx: RequestTx) => {
              const left = Math.floor(deadline - settings.now());
              if (left <= 0) throw new DeadlinePassed();
              await tx.execute(
                sql`select set_config('statement_timeout', ${`${String(left)}ms`}, true)`,
              );
            };
            const result = await commit.setBased(ctx, sp, job.id, rows, keep);
            await sp.execute(
              sql`select set_config('statement_timeout', ${prior?.timeout ?? '0'}, true)`,
            );
            const refusedHere = new Set(result.refused);
            await markCommitted(
              sp,
              rows.flatMap((row) => (refusedHere.has(row.rowNo) ? [] : [row.rowNo])),
              result.created,
            );
            if (result.refused.length > 0) await refuseRows(sp, result.refused);
            refused = result.refused;
          });
        } catch (setBasedError) {
          // Another transaction kept a statement waiting past the lock wait: the worker tries
          // the batch again. A statement cut off at the deadline goes row by row like any other.
          if (databaseState(setBasedError) === '55P03') throw setBasedError;
          // Something in the batch is not plain, or a row was refused: the savepoint took the
          // batch back, and the rows run again one by one, which stops at the row at fault.
          refused = [];
          rowByRow = {
            level:
              setBasedError instanceof RowByRowNeeded || setBasedError instanceof DeadlinePassed
                ? 'info'
                : 'warn',
            reason: setBasedReason(setBasedError),
          };
        }
      }
      if (rowByRow !== undefined) {
        settings.logger.log(rowByRow.level, 'imports.batch_row_by_row', {
          requestId: ctx.requestId,
          jobId: job.id,
          batch: batchNo,
          rows: rows.length,
          reason: rowByRow.reason,
        });
        await ctx.savepoint(async (sp) => {
          const sliceStarted = settings.now();
          const created: Made[] = [];
          const went: number[] = [];
          const refusedRows: number[] = [];
          const findings = new Map<number, ImportRowErrorDto>();
          // At least one row, even after a set-based try that used the time up.
          for (const [index, row] of rows.entries()) {
            const now = settings.now();
            if (
              index > 0 &&
              (now - sliceStarted >= settings.sliceMs || now - started >= settings.budgetMs)
            ) {
              // The slice is over: the rows so far are this batch, the rest wait for the next.
              done = rows.slice(0, index);
              break;
            }
            failedRow = row.rowNo;
            // Each row in a savepoint of its own, so a refused row leaves nothing behind.
            let outcome: { id: string | null; type?: ImportCreatedType } | 'refused';
            try {
              outcome = await sp.transaction((rowSp) => commit.oneRow(ctx, rowSp, job.id, row));
            } catch (error) {
              const finding = rowRefusal(error);
              if (finding === undefined) throw error;
              findings.set(row.rowNo, finding);
              outcome = 'refused';
            }
            if (outcome === 'refused') {
              refusedRows.push(row.rowNo);
            } else {
              went.push(row.rowNo);
              if (outcome.id !== null) {
                created.push({ rowNo: row.rowNo, id: outcome.id, type: outcome.type });
              }
            }
          }
          failedRow = undefined;
          await markCommitted(sp, went, created);
          if (refusedRows.length > 0) {
            await refuseRows(sp, refusedRows, (rowNo) => findings.get(rowNo) ?? HELD_BY_COLLEAGUE);
          }
          refused = refusedRows;
        });
      }
    } catch (error) {
      // The savepoint is gone and the batch with it. A lock wait that ran out or a statement cut
      // off is no fault of the job: nothing is recorded, and the worker tries the batch again.
      const state = databaseState(error);
      if (state !== undefined && RETRYABLE_STATES.has(state)) throw error;
      // What is left is to record where it stopped.
      if (failedRow !== undefined) {
        await ctx.tx
          .update(r)
          .set({ errorsJson: [{ field: 'row', code: 'commit_failed' }], updatedBy: actor })
          .where(and(eq(r.jobId, job.id), eq(r.rowNo, failedRow)));
      }
      const failed = await updateJob(ctx.tx, loaded, {
        state: 'failed',
        failedBatch: batchNo,
        batchCount: batchNo,
        updatedBy: actor,
      });
      ctx.audit({
        aggregateType: 'import_job',
        aggregateId: job.id,
        entityId: job.entityId,
        before: { state: 'committing' },
        after: {
          state: 'failed',
          failedBatch: batchNo,
          failedRow: failedRow ?? null,
          errorCode: error instanceof DomainError ? error.code : 'internal',
          committedRows: job.committedRows,
        },
      });
      ctx.emit({
        type: 'imports.job.failed',
        entityId: job.entityId,
        aggregateType: 'import_job',
        aggregateId: job.id,
        payload: { kind, committedRows: job.committedRows, failedBatch: batchNo },
      });
      return toImportJobDto(failed);
    }

    const committedRows = job.committedRows + done.length - refused.length;
    const remaining = await countRows(ctx.tx, job.id, 'valid');
    const finished = remaining === 0;
    const after = await updateJob(ctx.tx, loaded, {
      committedRows,
      batchCount: batchNo,
      // A refused row is no longer valid: it is counted with the rows the preview found invalid.
      ...(refused.length > 0
        ? {
            validRows: job.validRows - refused.length,
            invalidRows: job.invalidRows + refused.length,
          }
        : {}),
      ...(finished ? { state: 'committed' as const } : {}),
      updatedBy: actor,
    });
    const went = [...done.map((row) => row.rowNo), ...held].sort((x, y) => x - y);
    const first = went[0] ?? 0;
    const lastRow = went[went.length - 1] ?? first;
    ctx.audit({
      aggregateType: 'import_job',
      aggregateId: job.id,
      entityId: job.entityId,
      before: { state: 'committing', committedRows: job.committedRows },
      after: {
        state: finished ? 'committed' : 'committing',
        batch: batchNo,
        fromRow: first,
        toRow: lastRow,
        rows: done.length,
        committedRows,
        ...(refused.length > 0 ? { refusedRows: refused.length } : {}),
        ...(held.length > 0 ? { heldBackRows: held.length } : {}),
      },
    });
    if (finished) {
      ctx.emit({
        type: 'imports.job.committed',
        entityId: job.entityId,
        aggregateType: 'import_job',
        aggregateId: job.id,
        payload: { kind, committedRows, batches: batchNo },
      });
    }
    return toImportJobDto(after);
  },
});

/**
 * Ends the adding of a job whose only rows left are the ones its batches held back: they are
 * checked again, each with who it may be, and the job goes back to `previewed`, where a person adds
 * them or leaves them. Answers the job still committing when the check left none of them ready.
 */
async function handBack(ctx: CommandContext, loaded: LoadedJob): Promise<LoadedJob> {
  const checked = await checkJobRows(ctx, loaded);
  if (checked.job.job.validRows <= checked.job.job.committedRows) {
    return updateJob(ctx.tx, checked.job, { state: 'committing', updatedBy: ctx.principal.id });
  }
  assertImportJobMove('committing', 'previewed');
  ctx.audit({
    aggregateType: 'import_job',
    aggregateId: loaded.job.id,
    entityId: loaded.job.entityId,
    before: { state: 'committing' },
    after: { ...checked.found, committedRows: loaded.job.committedRows },
  });
  return checked.job;
}

/*
 * What each kind's rows make, set-based and one row at a time. Kept below the batch command that
 * uses it, so the batch's source names the functions it calls (event-emitters.test.ts reads it).
 */

/** A record a committed row made, and its type when it is not the kind's own. */
interface Made {
  rowNo: number;
  id: string;
  type?: ImportCreatedType | undefined;
}

/** What one kind's rows make, and the record type a committed row names. */
interface KindCommit {
  createdType: ImportCreatedType;
  /** The whole batch in a few statements, each kept to the deadline by `keep`. */
  setBased(
    ctx: CommandContext,
    sp: RequestTx,
    jobId: string,
    rows: readonly BatchRow[],
    keep: (tx: RequestTx) => Promise<void>,
  ): Promise<{ created: Made[]; refused: number[] }>;
  /**
   * One row in its own savepoint: what it made (none for an office it corrected), or refused; a
   * lead refused for a colleague's customer throws that refusal instead.
   */
  oneRow(
    ctx: CommandContext,
    rowSp: RequestTx,
    jobId: string,
    row: BatchRow,
  ): Promise<{ id: string | null; type?: ImportCreatedType } | 'refused'>;
}

const KIND_COMMITS: Readonly<Record<ImplementedImportKind, KindCommit>> = {
  leads: {
    createdType: 'opportunity',
    async setBased(ctx, sp, jobId, rows, keep) {
      return { created: await commitLeadBatch(ctx, sp, jobId, rows, keep), refused: [] };
    },
    async oneRow(ctx, rowSp, jobId, row) {
      // A refusal for a colleague's customer throws, so the row's savepoint takes back its key.
      const lead = await ctx.run(createLead, row.input, {
        tx: rowSp,
        idempotencyKey: importRowKey(jobId, row.rowNo),
        auditedByCaller: true,
        inImportBatch: true,
      });
      return { id: lead.id };
    },
  },
  accounts: {
    createdType: 'account',
    setBased: (ctx, sp, _jobId, rows, keep) => commitAccountBatch(ctx, sp, rows, keep),
    async oneRow(ctx, rowSp, _jobId, row) {
      // A link that finds the customer taken by a colleague since throws that refusal.
      const done = await commitAccountBatch(ctx, rowSp, [row]);
      const made = done.created[0];
      return done.refused.length > 0
        ? 'refused'
        : made === undefined
          ? { id: null }
          : { id: made.id, type: made.type };
    },
  },
  pin_codes: {
    createdType: 'pin_code',
    async setBased(ctx, sp, _jobId, rows, keep) {
      return { ...(await commitPinCodeBatch(ctx, sp, rows, keep)), refused: [] };
    },
    async oneRow(ctx, rowSp, _jobId, row) {
      const done = await commitPinCodeBatch(ctx, rowSp, [row]);
      return { id: done.created[0]?.id ?? null };
    },
  },
  // U1: a vendor list is short (the group buys from a few hundred suppliers), so each row runs
  // through the vendor commands; a refused row throws and the batch goes row by row.
  vendors: {
    createdType: 'vendor',
    async setBased(ctx, sp, jobId, rows, keep) {
      const created: Made[] = [];
      for (const row of rows) {
        await keep(sp);
        const made = await commitVendorRow(ctx, sp, jobId, row);
        created.push({ rowNo: row.rowNo, id: made.id, type: made.type });
      }
      return { created, refused: [] };
    },
    async oneRow(ctx, rowSp, jobId, row) {
      const made = await commitVendorRow(ctx, rowSp, jobId, row);
      return { id: made.id, type: made.type };
    },
  },
  // H1 stock ledger: every batch of the job posts under the job's reference, so the job is one
  // opening, row by row as well as set-based.
  opening_stock: {
    createdType: 'stock_movement',
    async setBased(ctx, sp, jobId, rows) {
      return { created: await commitOpeningStockBatch(ctx, sp, jobId, rows), refused: [] };
    },
    async oneRow(ctx, rowSp, jobId, row) {
      const [made] = await commitOpeningStockBatch(ctx, rowSp, jobId, [row]);
      return { id: made?.id ?? null };
    },
  },
  items: {
    createdType: 'item',
    // Each item goes through its own command, with its guard, audit row and event, so the rows
    // run one by one, each in its own savepoint, and a refused row leaves nothing behind.
    setBased() {
      return Promise.reject(new RowByRowNeeded('items go one by one through the item commands'));
    },
    oneRow: (ctx, rowSp, _jobId, row) => commitItemRow(ctx, rowSp, row),
  },
  // R3: the installed base's serials, added by app.installed_base_add() with no stock movement.
  installed_base: {
    createdType: 'serial',
    async setBased(_ctx, sp, jobId, rows) {
      return { created: await commitInstalledBaseBatch(sp, jobId, rows), refused: [] };
    },
    async oneRow(_ctx, rowSp, jobId, row) {
      return { id: await commitInstalledBaseRow(rowSp, jobId, row) };
    },
  },
};
