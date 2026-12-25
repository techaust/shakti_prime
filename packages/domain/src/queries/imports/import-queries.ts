import {
  ImportJobPage,
  ImportReconciliationDto,
  ImportRowErrorCodeSchema,
  ImportMappingSchema,
  ImportRowDto,
  ImportRowPage,
  ImportRowsPastHeadingsDto,
  ImportTabsDto,
  ImportTemplateDto,
  hasGrant,
  isPastHeadings,
  type GetImportJobInput,
  type ImportCreatedType,
  type ImportJobDto,
  type ImportJobSort,
  type ImportJobStage,
  type ImportJobState,
  type ListImportJobsInput,
  type ListImportRowsInput,
  type ListImportTemplatesInput,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, asc, eq, gt, ilike, inArray, ne, notInArray, sql, type SQL } from 'drizzle-orm';
import { checkPermission } from '../../command/run-command';
import { assertEntityInScope, loadJob, toImportJobDto } from '../../commands/imports/shared';
import { containsPattern } from '../search-text';
import { vendorNamesakes } from '../procurement/vendor-read';
import {
  afterCursor,
  keysetOrder,
  nextCursor,
  orderTerms,
  sortText,
  type SortKeys,
} from '../keyset-sort';

type QueryContext = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/** Reads need the import permission, as the rows' policies do; the guard says so first. */
function guard(ctx: QueryContext, entityId: number): void {
  checkPermission(ctx.principal, 'imports.write', 'entity');
  assertEntityInScope(ctx.entityIds, entityId);
}

/** One import job as the import screens see it. */
export async function getImportJob(
  ctx: QueryContext,
  input: GetImportJobInput,
): Promise<ImportJobDto> {
  guard(ctx, input.entityId);
  return toImportJobDto(await loadJob(ctx.tx, input.entityId, input.jobId));
}

type ReconciliationBucket =
  'created' | 'attached' | 'skipped' | 'refused' | 'waiting' | 'undone' | 'kept';

/**
 * Whether a committed row that names a record of each type made it, or was added to one already
 * there. Every type is here, so a kind of import added later says which its rows are before it
 * compiles. A row that names no record changed one already there: an item, or an office of the PIN
 * code list.
 */
const MADE_NEW: Readonly<Record<ImportCreatedType, boolean>> = {
  opportunity: true,
  account: true,
  account_link: false,
  pin_code: true,
  item: true,
  stock_movement: true,
  // A vendor brought back after an earlier import's undo took it off the list is added again.
  vendor: true,
  vendor_update: false,
  serial: true,
};
const NEW_TYPES = sql.join(
  Object.entries(MADE_NEW).flatMap(([type, made]) => (made ? [sql`${type}`] : [])),
  sql`, `,
);

/**
 * A row ready to add that may already be on the list: it was suggested a customer, a vendor or
 * another row of its name, and is not added to the customer it matched; or its GSTIN is of a vendor
 * entered since the file was brought in.
 */
function isSuggested(state: SQL, dedupe: SQL): SQL {
  return sql`(${state} = 'valid' and ${dedupe} is not null and ${dedupe} ->> 'linkedTo' is null
    and (coalesce(jsonb_array_length(${dedupe} -> 'existing'), 0) > 0
         or ${dedupe} -> 'vendors' is not null or ${dedupe} -> 'sameNameRowNo' is not null
         or ${dedupe} -> 'enteredSince' is not null))`;
}

/**
 * The reconciliation of one import job (IMP-01, IMP-02): every row of the file counted once by
 * what became of it, read from the rows the import stored, in one pass over the job's rows (the
 * primary key's `job_id` prefix). A committed row made a record (`created`) or was added to one
 * already there (`attached`), by the record it names (`MADE_NEW`); a row is `refused` when the check found it
 * wrong or the commit stopped at it, under the reason of its first finding; `waiting` rows are
 * checked or about to be and not added yet; `undone` rows were taken back by the rollback, and
 * `kept` ones name a record it left as it was because it is in use, which it marks on the row. A row
 * whose change a rollback leaves as it is stays `attached`: a customer given another company, or an
 * item or office changed.
 */
export async function getImportReconciliation(
  ctx: QueryContext,
  input: GetImportJobInput,
): Promise<ImportReconciliationDto> {
  guard(ctx, input.entityId);
  const { job } = await loadJob(ctx.tx, input.entityId, input.jobId);
  // An item or a post office the file changed names no record, and an undo leaves the change.
  const unnamedStays = job.kind === 'items' || job.kind === 'pin_codes';
  const rows = (await ctx.tx.execute(sql`
    select case
             when r.state = 'committed' and r.created_type in (${NEW_TYPES}) then 'created'
             when r.state = 'committed' then 'attached'
             when r.state = 'skipped' then 'skipped'
             when r.state = 'rolled_back' and r.kept_in_use then 'kept'
             when r.state = 'rolled_back'
                  and (r.created_type = 'account_link'
                       or (${unnamedStays}::boolean and r.created_type is null)) then 'attached'
             when r.state = 'rolled_back' then 'undone'
             when r.state = 'invalid' or jsonb_array_length(r.errors_json) > 0 then 'refused'
             else 'waiting'
           end as bucket,
           case
             when r.state in ('committed', 'skipped', 'rolled_back') then null
             when r.state = 'invalid' or jsonb_array_length(r.errors_json) > 0
               then coalesce(r.errors_json -> 0 ->> 'code', 'invalid')
           end as reason,
           count(*)::int as rows,
           count(*) filter (where ${isSuggested(sql`r.state`, sql`r.dedupe_json`)})::int as suggested
      from import_rows r
     where r.job_id = ${job.id}
     group by 1, 2`)) as unknown as {
    bucket: ReconciliationBucket;
    reason: string | null;
    rows: number;
    suggested: number;
  }[];
  const totals: Record<ReconciliationBucket, number> = {
    created: 0,
    attached: 0,
    skipped: 0,
    refused: 0,
    waiting: 0,
    undone: 0,
    kept: 0,
  };
  const byReason = new Map<string, number>();
  for (const row of rows) {
    totals[row.bucket] += row.rows;
    if (row.bucket === 'refused') {
      // A finding this version no longer names is counted as a value the check refused.
      const parsed = ImportRowErrorCodeSchema.safeParse(row.reason);
      const reason = parsed.success ? parsed.data : 'invalid';
      byReason.set(reason, (byReason.get(reason) ?? 0) + row.rows);
    }
  }
  return ImportReconciliationDto.parse({
    jobId: job.id,
    entityId: job.entityId,
    kind: job.kind,
    state: job.state,
    fileRows: job.totalRows,
    rowsIn: Object.values(totals).reduce((sum, n) => sum + n, 0),
    ...totals,
    suggested: rows.reduce((sum, row) => sum + row.suggested, 0),
    // In the order of the reasons' list, so the screen and the download read the same way.
    refusedByReason: ImportRowErrorCodeSchema.options.flatMap((reason) => {
      const count = byReason.get(reason);
      return count === undefined ? [] : [{ reason, rows: count }];
    }),
  });
}

/**
 * A job's rows in file order, optionally in one state or only those that may already be on the
 * list, a page at a time.
 */
export async function listImportRows(
  ctx: QueryContext,
  input: ListImportRowsInput,
): Promise<ImportRowPage> {
  guard(ctx, input.entityId);
  // The job must be visible; its rows follow it.
  await loadJob(ctx.tx, input.entityId, input.jobId);
  const r = schema.importRows;
  const rows = await ctx.tx
    .select()
    .from(r)
    .where(
      and(
        eq(r.jobId, input.jobId),
        input.state === undefined ? undefined : eq(r.state, input.state),
        input.suggested === undefined
          ? undefined
          : isSuggested(sql`${r.state}`, sql`${r.dedupeJson}`),
        input.after === undefined ? undefined : gt(r.rowNo, input.after),
      ),
    )
    .orderBy(asc(r.rowNo))
    .limit(input.limit + 1);
  const page = rows.slice(0, input.limit);
  const last = page[page.length - 1];
  const dtos = page.map((row) =>
    ImportRowDto.parse({
      rowNo: row.rowNo,
      state: row.state,
      raw: row.rawJson,
      errors: row.errorsJson,
      dedupe: row.dedupeJson,
      createdType: row.createdType,
      createdId: row.createdId,
      committedBatch: row.committedBatch,
      kept: row.keptInUse,
    }),
  );
  return ImportRowPage.parse({
    rows: dtos,
    nextAfter: rows.length > input.limit && last !== undefined ? last.rowNo : null,
    customers: await customerNames(
      ctx,
      dtos.flatMap((row) => row.dedupe?.existing.map((e) => e.accountId) ?? []),
    ),
    // RLS on `vendors` decides, as for the customers.
    vendors: await vendorNamesakes(
      ctx.tx,
      dtos.flatMap((row) => [
        ...(row.dedupe?.vendors ?? []),
        ...(row.dedupe?.updates ? [row.dedupe.updates] : []),
      ]),
    ),
  });
}

/**
 * How many rows of a file have more parts than its headings, for the matching step to say before
 * the rows are checked: the rows the check refuses for it.
 */
export async function countRowsPastHeadings(
  ctx: QueryContext,
  input: GetImportJobInput,
): Promise<ImportRowsPastHeadingsDto> {
  guard(ctx, input.entityId);
  const { job } = await loadJob(ctx.tx, input.entityId, input.jobId);
  const past = (job.columnsJson as string[]).filter(isPastHeadings);
  if (past.length === 0) return { rows: 0 };
  const [counted] = (await ctx.tx.execute(sql`
    select count(*)::int as rows
      from import_rows r
     where r.job_id = ${job.id}
       and exists (select 1 from jsonb_array_elements_text(${JSON.stringify(past)}::jsonb) c
                    where coalesce(r.raw_json ->> c, '') <> '')`)) as unknown as { rows: number }[];
  return ImportRowsPastHeadingsDto.parse({ rows: counted?.rows ?? 0 });
}

/**
 * The names of the customers a page of dedupe suggestions points at. RLS on `accounts` decides:
 * a customer the caller can no longer see has no name here, and the screen says so plainly.
 */
async function customerNames(
  ctx: QueryContext,
  accountIds: readonly string[],
): Promise<Record<string, string>> {
  if (accountIds.length === 0) return {};
  const a = schema.accounts;
  const rows = await ctx.tx
    .select({ id: a.id, name: a.name })
    .from(a)
    .where(inArray(a.id, [...new Set(accountIds)]));
  return Object.fromEntries(rows.map((row) => [row.id, row.name]));
}

/**
 * The columns the imports list sorts by (`IMPORT_JOB_SORT_COLUMNS`). A company's jobs number in
 * the hundreds, so the joined file and starter names sort without an index of their own. "Valid"
 * is empty until the rows are checked, as the screen shows it, and a starter who is no longer a
 * principal is empty too; both come last either way. The status and the company are left out:
 * their shown names come from the message catalogue and the session, not from these tables.
 */
const IMPORT_JOB_SORT_KEYS: SortKeys<ImportJobSort['column']> = {
  file: { expr: schema.files.name, type: 'text', nullable: false },
  total: { expr: schema.importJobs.totalRows, type: 'integer', nullable: false },
  valid: {
    expr: sql`(case when ${schema.importJobs.state} in ('uploaded', 'mapped') then null else ${schema.importJobs.validRows} end)`,
    type: 'integer',
    nullable: true,
  },
  committed: { expr: schema.importJobs.committedRows, type: 'integer', nullable: false },
  startedBy: { expr: schema.principals.displayName, type: 'text', nullable: true },
  started: { expr: schema.importJobs.createdAt, type: 'timestamptz', nullable: false },
};

/** Which list of the screen a job stands in. Every state is here, so one added later says so too. */
const STAGE_OF: Readonly<Record<ImportJobState, ImportJobStage>> = {
  uploaded: 'to_finish',
  mapped: 'to_finish',
  previewed: 'to_finish',
  committing: 'to_finish',
  failed: 'to_finish',
  committed: 'ended',
  rolled_back: 'ended',
  discarded: 'ended',
};
const TO_FINISH = (Object.keys(STAGE_OF) as ImportJobState[]).filter(
  (state) => STAGE_OF[state] === 'to_finish',
);

/**
 * The jobs a caller may be shown at all: an opening stock file carries what the goods cost, and its
 * file and rows are hidden from whoever may not read costs, so for them the job is neither counted
 * nor given a place on a page.
 */
function readableJobs(ctx: QueryContext): SQL | undefined {
  return hasGrant(ctx.principal.permissions, 'finance.cost.read', 'entity')
    ? undefined
    : ne(schema.importJobs.kind, 'opening_stock');
}

/** How many imports of the request's companies are still to finish, and how many ended. */
export async function readImportTabs(ctx: QueryContext): Promise<ImportTabsDto> {
  checkPermission(ctx.principal, 'imports.write', 'entity');
  const j = schema.importJobs;
  const [counts] = await ctx.tx
    .select({
      toFinish: sql<number>`count(*) filter (where ${inArray(j.state, TO_FINISH)})::int`,
      ended: sql<number>`count(*) filter (where ${notInArray(j.state, TO_FINISH)})::int`,
    })
    .from(j)
    .where(and(inArray(j.entityId, [...ctx.entityIds]), readableJobs(ctx)));
  return ImportTabsDto.parse(counts ?? { toFinish: 0, ended: 0 });
}

/**
 * The import jobs of one company, or of every company of the request, newest first unless `sort`
 * asks for another column, keyset paginated by the sort value and id (by default on the
 * `(entity_id, created_at)` index); `stage`, `kind` and part of the file's name narrow them. RLS
 * decides the rows; the people who started them are named from `principals`, which every signed-in
 * person reads.
 */
export async function listImportJobs(
  ctx: QueryContext,
  input: ListImportJobsInput,
): Promise<ImportJobPage> {
  checkPermission(ctx.principal, 'imports.write', 'entity');
  if (input.entityId !== undefined) assertEntityInScope(ctx.entityIds, input.entityId);
  const entityIds = input.entityId === undefined ? [...ctx.entityIds] : [input.entityId];
  const j = schema.importJobs;
  const f = schema.files;
  const p = schema.principals;
  const order = keysetOrder(IMPORT_JOB_SORT_KEYS, j.id, input.sort, {
    column: 'started',
    direction: 'desc',
  });
  // The page's jobs first, from their own table where nothing else is asked: who may read a file is
  // decided file by file, so the join is kept for the page itself.
  const sortedBy = input.sort?.column ?? 'started';
  const jobs = ctx.tx
    .select({ id: j.id, sortValue: sortText(order) })
    .from(j)
    .$dynamic();
  if (input.search !== undefined || sortedBy === 'file') jobs.innerJoin(f, eq(f.id, j.fileId));
  if (sortedBy === 'startedBy') jobs.leftJoin(p, eq(p.id, j.createdBy));
  const found = await jobs
    .where(
      and(
        inArray(j.entityId, entityIds),
        readableJobs(ctx),
        input.stage === undefined
          ? undefined
          : input.stage === 'to_finish'
            ? inArray(j.state, TO_FINISH)
            : notInArray(j.state, TO_FINISH),
        input.kind === undefined ? undefined : eq(j.kind, input.kind),
        input.search === undefined ? undefined : ilike(f.name, containsPattern(input.search)),
        afterCursor(order, input.cursor),
      ),
    )
    .orderBy(...orderTerms(order))
    .limit(input.limit + 1);
  const ids = found.slice(0, input.limit);
  const last = ids.at(-1);
  const rows =
    ids.length === 0
      ? []
      : await ctx.tx
          .select({
            job: j,
            file: { id: f.id, name: f.name, size: f.size, deletedAt: f.deletedAt },
            creator: p.displayName,
          })
          .from(j)
          .innerJoin(f, eq(f.id, j.fileId))
          .leftJoin(p, eq(p.id, j.createdBy))
          .where(
            inArray(
              j.id,
              ids.map((one) => one.id),
            ),
          );
  const byId = new Map(rows.map((row) => [row.job.id, row]));
  const page = ids.flatMap((one) => byId.get(one.id) ?? []);
  const creators: Record<string, string> = {};
  for (const row of page) {
    if (row.creator !== null) creators[row.job.createdBy] = row.creator;
  }
  return ImportJobPage.parse({
    items: page.map((row) => toImportJobDto({ job: row.job, file: row.file })),
    creators,
    nextCursor: nextCursor(
      order,
      found.length > input.limit,
      last === undefined ? undefined : { value: last.sortValue, id: last.id },
    ),
  });
}

/**
 * The saved mappings of one kind in one entity, by name. A template whose stored mapping no longer
 * fits the contract is left out rather than failing the whole list: the choice of templates is a
 * convenience, and one unreadable row must not stop an import (the commands still refuse to apply
 * it through `parseStoredMapping`).
 */
export async function listImportTemplates(
  ctx: QueryContext,
  input: ListImportTemplatesInput,
): Promise<ImportTemplateDto[]> {
  guard(ctx, input.entityId);
  const t = schema.importMappingTemplates;
  const rows = await ctx.tx
    .select()
    .from(t)
    .where(and(eq(t.entityId, input.entityId), eq(t.kind, input.kind)))
    .orderBy(asc(t.name));
  return rows.flatMap((row) => {
    const mapping = ImportMappingSchema.safeParse(row.mappingJson);
    if (!mapping.success) return [];
    return [
      ImportTemplateDto.parse({
        id: row.id,
        entityId: row.entityId,
        kind: row.kind,
        name: row.name,
        mapping: mapping.data,
        updatedAt: row.updatedAt.toISOString(),
      }),
    ];
  });
}
