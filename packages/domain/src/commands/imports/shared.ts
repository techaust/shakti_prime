import {
  DomainError,
  hasGrant,
  IMPLEMENTED_IMPORT_KINDS,
  ImportJobDto,
  ImportMappingSchema,
  importMappingSchemaFor,
  type AccountImportMapping,
  type ImplementedImportKind,
  type ImportJobState,
  type ImportMapping,
  type ItemImportMapping,
  type LeadImportMapping,
  type PermissionGrant,
  type PinCodeImportMapping,
  type VendorImportMapping,
  type OpeningStockImportMapping,
  type InstalledBaseImportMapping,
} from '@shakti/contracts';
import { schema, type RequestTx } from '@shakti/db';
import { and, eq, gt, inArray, ne, or, sql } from 'drizzle-orm';

type JobRow = typeof schema.importJobs.$inferSelect;
type FileRow = Pick<typeof schema.files.$inferSelect, 'id' | 'name' | 'size' | 'deletedAt'>;

export interface LoadedJob {
  job: JobRow;
  file: FileRow;
}

/** The request must name the job's own entity, and the caller must be working in it. */
export function assertEntityInScope(entityIds: readonly number[], entityId: number): void {
  if (!entityIds.includes(entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', { entityId });
  }
}

/**
 * The companies a job's checked rows name (`import_jobs.entity_ids`) must all be in the request:
 * adding the rows writes a relationship in each, and undoing them must see each, so a request
 * that does not act for one of them is refused before anything is done.
 */
export function assertJobCompaniesCovered(
  entityIds: readonly number[],
  job: Pick<JobRow, 'entityIds'>,
): void {
  const missing = (job.entityIds ?? []).filter((id) => !entityIds.includes(id));
  if (missing.length > 0) {
    throw new DomainError('forbidden', 'the import names companies outside the request', {
      reason: 'import_companies_out_of_reach',
      entityIds: missing,
    });
  }
}

/**
 * Refuses a file whose content was already added in the company: a job of another upload with
 * the same bytes that is adding its rows, has added them, or has added some of them. A job left
 * before adding, or undone, does not count. `lock` first takes the company's lock on that content
 * until the transaction ends, so of two jobs of one content committing at once the second waits
 * and then finds the first.
 */
export async function assertContentNotImported(
  tx: RequestTx,
  entityId: number,
  file: { id: string; sha256: string },
  lock = false,
): Promise<void> {
  if (lock) {
    const key = `import-content:${String(entityId)}:${file.sha256}`;
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
  }
  const j = schema.importJobs;
  const f = schema.files;
  const [earlier] = await tx
    .select({ id: j.id })
    .from(j)
    .innerJoin(f, eq(f.id, j.fileId))
    .where(
      and(
        eq(j.entityId, entityId),
        eq(f.sha256, file.sha256),
        ne(f.id, file.id),
        or(
          inArray(j.state, ['committing', 'committed']),
          // Stopped, or back at its check, with some of its rows added.
          and(inArray(j.state, ['failed', 'previewed']), gt(j.committedRows, 0)),
        ),
      ),
    )
    .limit(1);
  if (earlier) {
    throw new DomainError('conflict', 'this file was imported before', {
      reason: 'import_file_duplicate',
    });
  }
}

/**
 * Lets one job at a time add customers in a company, and one add vendors, until the transaction
 * ends: a batch that looks for the twins of its rows under it sees all that other jobs have added,
 * and none adds one between the look and the batch's own rows. Leads and customers files take the
 * same lock, since both make customers, one for each company the job's rows name; vendors have one
 * for the group, whose list they are.
 *
 * A batch holds its job's row and nothing else others wait for when it asks, and asks for the
 * companies in the order of their ids; a job's other steps (its check, its start, its undo) and
 * the commands that add one record never ask. So a holder never waits for one who waits for it.
 */
export async function lockAdding(
  tx: RequestTx,
  job: Pick<JobRow, 'entityId' | 'entityIds'>,
  kind: ImplementedImportKind,
): Promise<void> {
  const keys =
    kind === 'vendors'
      ? ['vendors']
      : [...new Set([job.entityId, ...(job.entityIds ?? [])])]
          .sort((x, y) => x - y)
          .map((entityId) => `customers:${String(entityId)}`);
  for (const key of keys) {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${`import-adding:${key}`}, 0))`,
    );
  }
}

/**
 * The job and its file as the caller sees them. `lock` holds the job row until the transaction
 * ends, so two calls on one job (a double click, two batch workers) take turns.
 */
export async function loadJob(
  tx: RequestTx,
  entityId: number,
  jobId: string,
  lock = false,
): Promise<LoadedJob> {
  const j = schema.importJobs;
  const f = schema.files;
  const query = tx
    .select({ job: j, file: { id: f.id, name: f.name, size: f.size, deletedAt: f.deletedAt } })
    .from(j)
    .innerJoin(f, eq(f.id, j.fileId))
    .where(and(eq(j.id, jobId), eq(j.entityId, entityId)))
    .limit(1);
  const [row] = lock ? await query.for('update', { of: j }) : await query;
  if (!row) {
    throw new DomainError('not_found', 'import job is not available', {
      reason: 'import_job_missing',
    });
  }
  return row;
}

/** A stored mapping read back through its contract; a row that no longer fits is a fault. */
export function parseStoredMapping(value: unknown): ImportMapping {
  const parsed = ImportMappingSchema.safeParse(value);
  if (!parsed.success) throw new DomainError('internal', 'a stored import mapping is not valid');
  return parsed.data;
}

/** The mappings of each kind, as `importMappingSchemaFor` checks them. */
export interface KindMappings {
  leads: LeadImportMapping;
  accounts: AccountImportMapping;
  pin_codes: PinCodeImportMapping;
  vendors: VendorImportMapping;
  // H1 stock ledger
  opening_stock: OpeningStockImportMapping;
  items: ItemImportMapping;
  // R3 warranty claims
  installed_base: InstalledBaseImportMapping;
}

/** A job's mapping, read back under its own kind's rules; one that no longer fits is a fault. */
export function parseMappingFor<K extends ImplementedImportKind>(
  kind: K,
  value: unknown,
): KindMappings[K] {
  const parsed = importMappingSchemaFor(kind).safeParse(value);
  if (!parsed.success) throw new DomainError('internal', 'a stored import mapping is not valid');
  return parsed.data as KindMappings[K];
}

/** The job's kind; a job of a kind not implemented yet cannot exist, so one is a fault. */
export function implementedKind(job: JobRow): ImplementedImportKind {
  const kind = job.kind as ImplementedImportKind;
  if (!IMPLEMENTED_IMPORT_KINDS.includes(kind)) {
    throw new DomainError('internal', `import jobs of kind ${job.kind} are not implemented`);
  }
  return kind;
}

/**
 * U1: a vendor list's rows are written through the procurement commands, so only a holder of
 * `procurement.po.write` as well as `imports.write` (the Executive) imports one.
 */
export function assertVendorImport(principal: { permissions: readonly PermissionGrant[] }): void {
  if (!hasGrant(principal.permissions, 'procurement.po.write', 'entity')) {
    throw new DomainError('forbidden', 'a vendor list needs procurement.po.write', {
      permission: 'procurement.po.write',
      scope: 'entity',
    });
  }
}

/**
 * R3: an installed base file enters serials with their customers and warranty, so only a holder
 * of `inventory.warranty.write` for the company as well as `imports.write` (the Executive) imports
 * one; `app.installed_base_add()` and `app.installed_base_remove()` check both again.
 */
export function assertInstalledBaseImport(principal: {
  permissions: readonly PermissionGrant[];
}): void {
  if (!hasGrant(principal.permissions, 'inventory.warranty.write', 'entity')) {
    throw new DomainError('forbidden', 'an installed base needs inventory.warranty.write', {
      permission: 'inventory.warranty.write',
      scope: 'entity',
    });
  }
}

/**
 * The PIN code master is shared by every company, so only an Executive (`imports.write` at scope
 * all) in a request for every active company imports it (docs/03-roadmap-appendix/phase1.md §6.3), as the
 * shared catalogue is changed; the write policies of `pin_codes` hold the same rule.
 */
export async function assertGroupImport(ctx: {
  tx: RequestTx;
  principal: { permissions: readonly PermissionGrant[] };
}): Promise<void> {
  const covered = (await ctx.tx.execute(
    sql`select app.request_covers_group() as ok`,
  )) as unknown as { ok: boolean }[];
  if (!hasGrant(ctx.principal.permissions, 'imports.write', 'all') || covered[0]?.ok !== true) {
    throw new DomainError('forbidden', 'the PIN code master needs every company in scope', {
      reason: 'import_needs_all_companies',
    });
  }
}

/**
 * The catalogue's items are shared by every company, so an items file is imported only by a holder
 * of `catalogue.write` in a request for every active company (phase3 §6.1), as the item commands
 * and the write policies of `items` require: `catalogue_needs_all_companies` otherwise.
 */
export async function assertItemImport(ctx: {
  tx: RequestTx;
  principal: { permissions: readonly PermissionGrant[] };
}): Promise<void> {
  if (!hasGrant(ctx.principal.permissions, 'catalogue.write', 'entity')) {
    throw new DomainError('forbidden', 'an items file needs catalogue.write', {
      permission: 'catalogue.write',
    });
  }
  const covered = (await ctx.tx.execute(
    sql`select app.request_covers_group() as ok`,
  )) as unknown as { ok: boolean }[];
  if (covered[0]?.ok !== true) {
    throw new DomainError('forbidden', 'the catalogue needs every company in scope', {
      reason: 'catalogue_needs_all_companies',
    });
  }
}

/**
 * A job whose rows the import purge cleared (`imports.job.purge`) holds nothing to map, check or
 * add any more; the screen says so and offers a new upload.
 */
export function assertNotPurged(job: Pick<JobRow, 'purgedAt'>): void {
  if (job.purgedAt !== null) {
    throw new DomainError('conflict', 'the rows of this import were cleared', {
      reason: 'import_job_purged',
    });
  }
}

export function jobState(job: JobRow): ImportJobState {
  return job.state as ImportJobState;
}

/** Whitelists what leaves the command layer for an import job (AGENTS.md §5). */
export function toImportJobDto({ job, file }: LoadedJob): ImportJobDto {
  return ImportJobDto.parse({
    id: job.id,
    entityId: job.entityId,
    kind: job.kind,
    state: job.state,
    file: {
      id: file.id,
      name: file.name,
      size: file.size,
      deletedAt: file.deletedAt?.toISOString() ?? null,
    },
    format: job.format,
    templateId: job.templateId,
    columns: job.columnsJson,
    mapping: job.mappingJson === null ? null : parseStoredMapping(job.mappingJson),
    totalRows: job.totalRows,
    validRows: job.validRows,
    invalidRows: job.invalidRows,
    skippedRows: job.skippedRows,
    committedRows: job.committedRows,
    failedBatch: job.failedBatch,
    entityIds: job.entityIds,
    leftOutColumns: job.leftOutColumns,
    maskedValues: job.maskedValues,
    purgedAt: job.purgedAt?.toISOString() ?? null,
    createdBy: job.createdBy,
    createdAt: job.createdAt.toISOString(),
    updatedAt: job.updatedAt.toISOString(),
  });
}

/** Changes the job's working columns and answers the row as it now stands. */
export async function updateJob(
  tx: RequestTx,
  loaded: LoadedJob,
  changes: Partial<
    Pick<
      JobRow,
      | 'templateId'
      | 'mappingJson'
      | 'state'
      | 'validRows'
      | 'invalidRows'
      | 'skippedRows'
      | 'committedRows'
      | 'failedBatch'
      | 'batchCount'
      | 'entityIds'
      | 'updatedBy'
    >
  >,
): Promise<LoadedJob> {
  const j = schema.importJobs;
  const [job] = await tx.update(j).set(changes).where(eq(j.id, loaded.job.id)).returning();
  if (!job) throw new DomainError('internal', 'import job update returned no row');
  return { job, file: loaded.file };
}

/** Rows of a job in a given state. */
export async function countRows(tx: RequestTx, jobId: string, state: string): Promise<number> {
  const r = schema.importRows;
  const [row] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(r)
    .where(and(eq(r.jobId, jobId), eq(r.state, state)));
  return row?.n ?? 0;
}
