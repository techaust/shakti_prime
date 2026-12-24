import {
  FILE_PURPOSES,
  hasGrant,
  newId,
  ROLE_KEYS,
  STAFF_ROLE_KEYS,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type FilePurpose,
  type PermissionKey,
  type Principal,
  type RoleKey,
  type Scope,
} from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  principalFor,
  withoutContext,
} from '../../src/testing/index';

afterAll(closeDb);

const SHA = 'c'.repeat(64);

/**
 * Who creates and reads a file of each purpose (0062, `app.file_purpose_grant()`); the domain's
 * `files/purposes.ts` holds the same list and a domain test compares the two. Read `company` is
 * every principal of the company.
 */
const WRITE: Partial<Record<FilePurpose, { key: PermissionKey; scope: Scope }>> = {
  import: { key: 'imports.write', scope: 'entity' },
  quote_pdf: { key: 'files.process', scope: 'entity' },
  signed_quote: { key: 'sales.quote.send', scope: 'own' },
  entity_logo: { key: 'admin.entities.write', scope: 'all' },
  letterhead: { key: 'admin.entities.write', scope: 'all' },
  print_proof: { key: 'files.process', scope: 'entity' },
  knowledge: { key: 'knowledge.vault.write', scope: 'all' },
  consent_evidence: { key: 'crm.account.write', scope: 'own' },
  // U1: a supplier's quote document.
  vendor_quote: { key: 'procurement.rate.read', scope: 'entity' },
  // J3: a customer document names a customer the uploader may file for, which this test's insert
  // does not, so it is refused here; documents.test.ts covers its writers.
  // Q1: a sheet of QR labels, stored by the render worker.
  label_sheet: { key: 'files.process', scope: 'entity' },
  // The labels of a dispatch's packages, stored by the render worker as the other labels are.
  package_label_sheet: { key: 'files.process', scope: 'entity' },
  // J6: a quality check's photo, taken by whoever writes the project.
  qc_photo: { key: 'projects.write', scope: 'own' },
  // U2: a purchase order's PDF, stored by the render worker.
  purchase_order_pdf: { key: 'files.process', scope: 'entity' },
  // FN1: a proforma's PDF.
  proforma_pdf: { key: 'files.process', scope: 'entity' },
  // HP1: a role's one-page guide, stored by the render worker.
  role_guide: { key: 'files.process', scope: 'entity' },
  // F4: a check-in's selfie and an expense line's receipt, each by the person themselves.
  attendance_selfie: { key: 'hr.attendance.record', scope: 'own' },
  expense_receipt: { key: 'finance.expense.submit', scope: 'own' },
  // D2: the arrival photo, by whoever records the arrival; the challan's PDF, by the worker.
  // F3: whoever records an arrival, the Field Engineer for their own jobs.
  arrival_photo: { key: 'inventory.dispatch.arrive', scope: 'own' },
  challan_pdf: { key: 'files.process', scope: 'entity' },
  // J11: a project's handover kit, by the worker.
  handover_kit_pdf: { key: 'files.process', scope: 'entity' },
  // F3: a survey's photo and the customer's signature, by whoever writes the project.
  survey_photo: { key: 'projects.write', scope: 'own' },
  signature: { key: 'projects.write', scope: 'own' },
  // J10: a DISCOM pack's PDF, by the worker.
  discom_pack_pdf: { key: 'files.process', scope: 'entity' },
};
/**
 * A vault upload is read with its vault file by sensitivity, or by its uploader while they hold
 * knowledge.vault.write (files_knowledge_read, 0123; knowledge.test.ts): these files have no
 * vault file, and the readers below are not their uploader, so none reads them.
 */
const READ: Partial<Record<FilePurpose, PermissionKey | 'company'>> = {
  import: 'imports.write',
  quote_pdf: 'crm.lead.read',
  signed_quote: 'crm.lead.read',
  entity_logo: 'company',
  letterhead: 'company',
  print_proof: 'admin.entities.write',
  consent_evidence: 'crm.account.write',
  // U1: a supplier's quote document.
  vendor_quote: 'procurement.rate.read',
  // Q1: a sheet of QR labels.
  label_sheet: 'inventory.stock.move',
  package_label_sheet: 'inventory.stock.move',
  // J6: a quality check's photo, read with the project.
  qc_photo: 'projects.read',
  // U2: a purchase order's PDF prints its rates.
  purchase_order_pdf: 'procurement.rate.read',
  // FN1: a proforma's PDF.
  proforma_pdf: 'finance.read',
  // HP1: a role's one-page guide holds only the guide's words.
  role_guide: 'company',
  // F4: nobody holds either wider than their own; HR reads every selfie as well (below).
  attendance_selfie: 'hr.attendance.record',
  expense_receipt: 'finance.expense.submit',
  // D2: the arrival photo and the challan's PDF, read with the stock.
  arrival_photo: 'inventory.stock.read',
  challan_pdf: 'inventory.stock.read',
  // F3: a survey's photo and the customer's signature, read with the project.
  survey_photo: 'projects.read',
  signature: 'projects.read',
  // DP1: a person's export is read only through its request until it expires
  // (files_privacy_export_read; privacy.test.ts): these files answer no request.
  // HR4: the monthly sheet for the CA, read with hr.export for the company.
  salary_sheet: 'hr.export',
};

/**
 * HR4: the file checks never handle the sheet for the CA, which the BOS makes itself, so the
 * worker's files.process reads every purpose but this one (files_salary_sheet_only).
 */
const NOT_THE_WORKER: ReadonlySet<FilePurpose> = new Set<FilePurpose>(['salary_sheet']);

/** Purposes a person reads, never an agent whatever it holds (D2, files_dispatch_people; F3). */
const PEOPLE_ONLY: ReadonlySet<FilePurpose> = new Set<FilePurpose>([
  'arrival_photo',
  'challan_pdf',
  // F3: the customer's signature (files_signature_people).
  'signature',
]);

const WORKER_GRANTS = [{ key: 'files.process' as const, scope: 'all' as const }];

/** The database's own message, whether the driver error is thrown bare or wrapped by Drizzle. */
async function failure(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (e) {
    const cause = e instanceof Error && e.cause instanceof Error ? e.cause : e;
    return cause instanceof Error ? cause.message : String(cause);
  }
  throw new Error('expected the statement to fail');
}

let uploader: Principal;
/**
 * J3: a customer document names its customer (`files_account_check`), so the fixture's names one
 * of companies 1 and 2; it is read with its document and by its uploader until it is filed
 * (documents.test.ts covers who uploads one), so the readers below, not its uploader, read none.
 */
let customer: string;
/** One ready file of every purpose in companies 1 and 2, uploaded by `uploader`. */
const files = new Map<string, { purpose: FilePurpose; entityId: number }>();

/**
 * Where a file's bytes are said to be: a package label's file must name its own
 * (`files_package_label_key_check`), as `uploadKey()` makes it.
 */
const keyOf = (entityId: number, purpose: FilePurpose, id: string): string =>
  purpose === 'package_label_sheet'
    ? `${String(entityId)}/${purpose}/${id}.pdf`
    : `files/${id}.pdf`;

async function insertFile(
  entityId: number,
  purpose: FilePurpose,
  createdBy: string,
  status = 'ready',
): Promise<string> {
  const id = newId();
  const account = purpose === 'customer_document' ? customer : null;
  await asMigrator(
    (
      m,
    ) => m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, status, account_id, created_by)
      values (${id}, ${entityId}, ${purpose}, 'test', ${keyOf(entityId, purpose, id)}, 'file.pdf', 'application/pdf', 10, ${SHA}, ${status}, ${account}, ${createdBy})`,
  );
  return id;
}

beforeAll(async () => {
  uploader = await createTestPrincipal('executive', [1, 2]);
  customer = newId();
  await asMigrator(
    (m) => m`insert into accounts (id, type, name, created_by)
      values (${customer}, 'farm', 'files test customer', ${uploader.id})`,
  );
  for (const entityId of [1, 2]) {
    for (const purpose of FILE_PURPOSES) {
      files.set(await insertFile(entityId, purpose, uploader.id), { purpose, entityId });
    }
  }
});

/** The fixture files `principal` sees, as `purpose@company`. */
async function visible(principal: Principal): Promise<string[]> {
  const ids = [...files.keys()];
  const rows = await asPrincipal(
    principal,
    ({ tx }) =>
      tx.execute(
        sql`select id::text from files where id = any(${`{${ids.join(',')}}`}::uuid[])`,
      ) as unknown as Promise<{ id: string }[]>,
  );
  return rows
    .map((r) => {
      const f = files.get(r.id);
      return f === undefined ? r.id : `${f.purpose}@${String(f.entityId)}`;
    })
    .sort();
}

describe('a file is read by its purpose (0062)', () => {
  it.each(ROLE_KEYS)(
    '%s acting in company 1 reads what its grants allow, never company 2',
    async (role: RoleKey) => {
      // Not the uploader: a narrower scope than the company's reads nothing here.
      const principal = principalFor(role, [1]);
      // The file checks' permission reads every file of the company, whatever its purpose.
      const worker = hasGrant(principal.permissions, 'files.process', 'entity');
      const expected = FILE_PURPOSES.filter((purpose) => {
        if (worker && !NOT_THE_WORKER.has(purpose)) return true;
        // F4: HR reads every selfie of its companies (files_attendance_selfie_hr_read).
        if (
          purpose === 'attendance_selfie' &&
          hasGrant(principal.permissions, 'hr.attendance.manage', 'all')
        ) {
          return true;
        }
        const read = READ[purpose];
        if (read === undefined) return false;
        // D2: the dispatch files are read by a person only (files_dispatch_people).
        if (PEOPLE_ONLY.has(purpose) && role.startsWith('agent:')) return false;
        return read === 'company' || hasGrant(principal.permissions, read, 'entity');
      })
        .map((p) => `${p}@1`)
        .sort();
      expect(await visible(principal)).toEqual(expected);
    },
  );

  it('shows the uploader, at the narrowest scope, their own files of a purpose they read', async () => {
    const caller = principalFor('tele_caller_lc', [1], { id: uploader.id });
    expect(await visible(caller)).toEqual(
      [
        'consent_evidence@1',
        // J3: their customer document, until it is filed.
        'customer_document@1',
        'entity_logo@1',
        'letterhead@1',
        // FN1: a Lead Converter reads her own proforma PDFs (finance.read at own scope).
        'proforma_pdf@1',
        // F4: her own check-in selfies and expense receipts.
        'attendance_selfie@1',
        'expense_receipt@1',
        'quote_pdf@1',
        // HP1: a role's one-page guide, read by everyone of the company.
        'role_guide@1',
        'signed_quote@1',
        // J6: a Lead Converter reads projects at `own` scope, so the QC photos they took.
        'qc_photo@1',
        // F3: and so the survey photos and signatures they took.
        'survey_photo@1',
        'signature@1',
      ].sort(),
    );
  });

  it('shows no file without a request context', async () => {
    const rows = await withoutContext<{ n: number }>(sql`select count(*)::int as n from files`);
    expect(rows[0]?.n).toBe(0);
  });

  it('lets the worker read every file of its companies, whatever the purpose but the CA sheet', async () => {
    const worker = principalFor('executive', [2], { permissions: WORKER_GRANTS });
    expect(await visible(worker)).toEqual(
      FILE_PURPOSES.filter((p) => !NOT_THE_WORKER.has(p))
        .map((p) => `${p}@2`)
        .sort(),
    );
  });
});

describe('a file is created by the permission its purpose names', () => {
  const tryInsert = (
    principal: Principal,
    purpose: FilePurpose,
    overrides: Partial<{ entity_id: number; status: string; created_by: string }> = {},
  ) =>
    asPrincipal(principal, ({ tx }) => {
      const row = { entity_id: 1, status: 'pending', created_by: principal.id, ...overrides };
      const id = newId();
      return tx.execute(sql`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, status, created_by)
        values (${id}, ${row.entity_id}, ${purpose}, 'test', ${keyOf(row.entity_id, purpose, id)}, 'f.pdf', 'application/pdf', 1, ${SHA}, ${row.status}, ${row.created_by})`);
    }).then(
      () => true,
      () => false,
    );

  it.each(STAFF_ROLE_KEYS)('%s uploads exactly the purposes its grants name', async (role) => {
    const principal = await createTestPrincipal(role, [1]);
    const allowed: FilePurpose[] = [];
    for (const purpose of FILE_PURPOSES) {
      if (await tryInsert(principal, purpose)) allowed.push(purpose);
    }
    const expected = FILE_PURPOSES.filter((purpose) => {
      const write = WRITE[purpose];
      return write !== undefined && hasGrant(principal.permissions, write.key, write.scope);
    });
    expect(allowed).toEqual(expected);
  });

  it('starts an upload as pending, as the caller, in the request’s companies', async () => {
    const executive = await createTestPrincipal('executive', [1]);
    expect(await tryInsert(executive, 'entity_logo')).toBe(true);
    expect(await tryInsert(executive, 'entity_logo', { status: 'ready' })).toBe(false);
    expect(await tryInsert(executive, 'entity_logo', { created_by: uploader.id })).toBe(false);
    expect(await tryInsert(executive, 'entity_logo', { entity_id: 2 })).toBe(false);
  });

  it('lets a holder of knowledge.vault.write begin a vault upload, never a field photo yet', async () => {
    const executive = await createTestPrincipal('executive', [1]);
    expect(await tryInsert(executive, 'knowledge')).toBe(true);
    for (const purpose of ['job_photo', 'selfie'] as const) {
      expect(await tryInsert(executive, purpose)).toBe(false);
    }
  });

  it('lets the worker record a file it makes, of any purpose', async () => {
    const worker = await createTestPrincipal('executive', [1], { permissions: WORKER_GRANTS });
    expect(await tryInsert(worker, 'quote_pdf', { status: 'ready' })).toBe(true);
    expect(await tryInsert(worker, 'knowledge')).toBe(true);
  });
});

describe('a file changes only through its checks', () => {
  const update = (principal: Principal, id: string, set: ReturnType<typeof sql>) =>
    asPrincipal(principal, async ({ tx }) => {
      const rows = (await tx.execute(
        sql`update files set ${set} where id = ${id} returning id`,
      )) as unknown as unknown[];
      return rows.length;
    });

  it('lets the uploader mark their own pending upload complete, and nothing more', async () => {
    const owner = await createTestPrincipal('executive', [1]);
    const other = await createTestPrincipal('executive', [1]);
    const id = await insertFile(1, 'letterhead', owner.id, 'pending');
    expect(await update(other, id, sql`status = 'scanning'`)).toBe(0);
    expect(await failure(update(owner, id, sql`status = 'ready'`))).toMatch(/row-level security/);
    expect(await failure(update(owner, id, sql`status = 'scanning', key = 'elsewhere'`))).toMatch(
      /only the file checks change a stored file/,
    );
    expect(await update(owner, id, sql`status = 'scanning'`)).toBe(1);
    // Once the checks have it, the uploader changes it no more.
    expect(await update(owner, id, sql`status = 'pending'`)).toBe(0);
  });

  it('lets the worker move a file of its companies through the checks', async () => {
    const worker = await createTestPrincipal('executive', [1], { permissions: WORKER_GRANTS });
    const mine = await insertFile(1, 'signed_quote', uploader.id, 'scanning');
    const theirs = await insertFile(2, 'signed_quote', uploader.id, 'scanning');
    expect(
      await update(
        worker,
        mine,
        sql`status = 'ready', key = ${`files/${mine}-checked.jpg`}, content_type = 'image/jpeg',
            size = 5, sha256 = ${'d'.repeat(64)}, scan_result = '{"verdict":"no_threats_found"}'`,
      ),
    ).toBe(1);
    expect(await update(worker, theirs, sql`status = 'ready'`)).toBe(0);
  });

  it('names who changed a file and when, whatever the statement said', async () => {
    const worker = await createTestPrincipal('executive', [1], { permissions: WORKER_GRANTS });
    const id = await insertFile(1, 'signed_quote', uploader.id, 'scanning');
    await asMigrator((m) => m`update files set updated_at = '2001-01-01' where id = ${id}`);
    expect(
      await update(
        worker,
        id,
        sql`status = 'scanned', updated_by = ${uploader.id}, updated_at = '2002-02-02'`,
      ),
    ).toBe(1);
    const [row] = await asMigrator(
      (m) => m<{ updated_by: string; recent: boolean }[]>`
        select updated_by, updated_at > now() - interval '1 minute' as recent from files where id = ${id}`,
    );
    expect(row).toEqual({ updated_by: worker.id, recent: true });
  });

  it('never changes what a file is, whose it is or which company it belongs to', async () => {
    const worker = await createTestPrincipal('executive', [1], { permissions: WORKER_GRANTS });
    const id = await insertFile(1, 'signed_quote', uploader.id, 'scanning');
    for (const set of [
      sql`entity_id = 2`,
      sql`purpose = 'entity_logo'`,
      sql`created_by = ${worker.id}`,
      sql`bucket = 'elsewhere'`,
      sql`name = 'renamed.pdf'`,
    ]) {
      expect(await failure(update(worker, id, set))).toMatch(/permission denied/);
    }
    expect(
      await failure(
        asPrincipal(worker, ({ tx }) => tx.execute(sql`delete from files where id = ${id}`)),
      ),
    ).toMatch(/permission denied/);
  });

  it('grants updates on the status and the checks’ columns only', async () => {
    const rows = await withoutContext<{ column_name: string }>(sql`
      select column_name from information_schema.column_privileges
       where grantee = 'app_user' and table_name = 'files' and privilege_type = 'UPDATE'
       order by column_name`);
    expect(rows.map((r) => r.column_name)).toEqual(
      [
        'content_type',
        'delete_refused_since',
        'key',
        'scan_result',
        'sha256',
        'size',
        'status',
        'updated_at',
        'updated_by',
      ].sort(),
    );
  });

  it('gives the file checks to the system workers alone in the seed', async () => {
    const rows = await asMigrator(
      (m) =>
        m<
          { role: string; scope: string }[]
        >`select r.key as role, rp.scope from role_permissions rp join roles r on r.id = rp.role_id
           where rp.permission_key = 'files.process'`,
    );
    expect(rows).toEqual([{ role: 'system:workers', scope: 'all' }]);
  });
});

describe('the retired files’ definers (docs/05-database.md §6.10)', () => {
  it('answer the worker alone, for a company in its request', async () => {
    const worker = (entityIds: number[]) =>
      principalFor('system:workers', entityIds, { id: SYSTEM_WORKERS_PRINCIPAL_ID });
    const due = (who: Principal) =>
      asPrincipal(who, ({ tx }) =>
        tx.execute(sql`select * from app.retired_files_due('local', now(), 10)`),
      );
    const gone = (who: Principal, entityId: number) =>
      asPrincipal(who, ({ tx }) =>
        tx.execute(sql`select app.retired_files_gone(${entityId}::smallint,
                                                     ${`{${newId()}}`}::uuid[], now())`),
      );
    const refused = { cause: { code: '42501' } };
    for (const person of [
      await createTestPrincipal('executive', [1]),
      principalFor('agent:triage', [1]),
    ]) {
      await expect(due(person)).rejects.toMatchObject(refused);
      await expect(gone(person, 1)).rejects.toMatchObject(refused);
    }
    await expect(gone(worker([2]), 1)).rejects.toMatchObject(refused);
    expect(await due(worker([1]))).toBeDefined();
    expect(await gone(worker([1]), 1)).toHaveLength(0);
    // With no request context at all, neither answers.
    await expect(
      withoutContext(sql`select * from app.retired_files_due('local', now(), 10)`),
    ).rejects.toMatchObject(refused);

    const [row] = await withoutContext<{ reporter: boolean; reader: boolean }>(sql`
      select has_function_privilege('readonly_reporter', 'app.retired_files_due(text, timestamptz, integer)', 'EXECUTE') as reporter,
             has_function_privilege('app_reader', 'app.retired_files_gone(smallint, uuid[], timestamptz)', 'EXECUTE') as reader`);
    expect(row).toEqual({ reporter: false, reader: false });
  });
});

describe('the package labels’ definers (docs/05-database.md §6.10)', () => {
  const worker = (entityIds: number[]) =>
    principalFor('system:workers', entityIds, { id: SYSTEM_WORKERS_PRINCIPAL_ID });

  /** A file as the store and the worker leave it, stored `age` ago by the database's clock. */
  async function stored(
    bucket: string,
    entityId: number,
    purpose: FilePurpose,
    age: string,
    { status = 'ready', scan = null }: { status?: string; scan?: string | null } = {},
  ): Promise<string> {
    const id = newId();
    const account = purpose === 'customer_document' ? customer : null;
    await asMigrator(
      (
        m,
      ) => m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                                  status, scan_result, account_id, created_by, created_at, updated_at)
        values (${id}, ${entityId}, ${purpose}, ${bucket}, ${`${String(entityId)}/${purpose}/${id}.pdf`},
                'file.pdf', 'application/pdf', 10, ${SHA}, ${status}, ${scan}::text::jsonb, ${account},
                ${uploader.id}, now() - ${age}::interval, now() - ${age}::interval)`,
    );
    return id;
  }

  /** What `app.<fn>` offers the caller, a cut-off of now unless another is given. */
  const due = (
    who: Principal,
    bucket: string,
    fn: 'package_labels_due' | 'retired_files_due' = 'package_labels_due',
    before = sql`now()`,
    limit = 500,
  ) =>
    asPrincipal(who, async ({ tx }) => {
      const rows = (await tx.execute(
        sql`select file_id::text, entity_id, bucket, key
              from app.${sql.raw(fn)}(${bucket}, ${before}, ${limit})`,
      )) as unknown as { file_id: string; entity_id: number; bucket: string; key: string }[];
      return [...rows];
    });
  const gone = (who: Principal, entityId: number | null, ids: string[], before = sql`now()`) =>
    asPrincipal(who, async ({ tx }) => {
      const rows = (await tx.execute(
        sql`select app.package_labels_gone(${entityId}::smallint, ${`{${ids.join(',')}}`}::uuid[],
                                           ${before})::text as id`,
      )) as unknown as { id: string }[];
      return rows.map((r) => r.id);
    });
  const deleted = async (ids: string[]) =>
    (
      await asMigrator(
        (m) => m<{ id: string }[]>`
          select id::text from files where id = any(${ids}::uuid[]) and deleted_at is not null`,
      )
    ).map((r) => r.id);

  it('offer and mark a package label’s file alone, among an old file of every purpose', async () => {
    const bucket = `labels-${newId()}`;
    const made: { id: string; purpose: FilePurpose; entityId: number }[] = [];
    for (const entityId of [1, 2]) {
      for (const purpose of FILE_PURPOSES) {
        made.push({ id: await stored(bucket, entityId, purpose, '31 days'), purpose, entityId });
      }
    }
    // Beside them, a proof page a newer one replaced, which the other definer offers.
    const replaced = await stored(bucket, 1, 'print_proof', '31 days', {
      status: 'rejected',
      scan: '{"rejectReason": "file_replaced"}',
    });
    const of = (purpose: FilePurpose, entityId = 1) => {
      const file = made.find((f) => f.purpose === purpose && f.entityId === entityId);
      if (file === undefined) throw new Error(`no ${purpose} of company ${String(entityId)}`);
      return file.id;
    };
    const sheet = of('package_label_sheet');
    const offered = (await due(worker([1]), bucket)).map((r) => r.file_id);
    // The papers nearest to it: the challan it travels with, the photo of its arrival, the other
    // labels and the quote are never offered.
    for (const purpose of ['challan_pdf', 'arrival_photo', 'label_sheet', 'quote_pdf'] as const) {
      expect(offered, purpose).not.toContain(of(purpose));
    }
    expect(await due(worker([1]), bucket)).toEqual([
      { file_id: sheet, entity_id: 1, bucket, key: `1/package_label_sheet/${sheet}.pdf` },
    ]);
    // And the reverse: the replaced files' definer never answers a package label's file.
    expect((await due(worker([1]), bucket, 'retired_files_due')).map((r) => r.file_id)).toEqual([
      replaced,
    ]);

    const every = [...made.map((f) => f.id), replaced];
    expect(await gone(worker([1]), 1, every)).toEqual([sheet]);
    expect(await deleted(every)).toEqual([sheet]);
    // Marked once: it is offered no more, and marked no more.
    expect(await due(worker([1]), bucket)).toEqual([]);
    expect(await gone(worker([1]), 1, every)).toEqual([]);
    // Its row stays, `ready` as it was; the other company's waits for its own turn.
    const [row] = await asMigrator(
      (m) => m<{ status: string }[]>`select status from files where id = ${sheet}`,
    );
    expect(row?.status).toBe('ready');
    expect((await due(worker([2]), bucket)).map((r) => r.file_id)).toEqual([
      of('package_label_sheet', 2),
    ]);
  });

  it('offer such a file whatever its status, from the bucket named alone, as many as asked', async () => {
    const bucket = `labels-${newId()}`;
    const ids = [
      await stored(bucket, 1, 'package_label_sheet', '31 days'),
      await stored(bucket, 1, 'package_label_sheet', '40 days', { status: 'pending' }),
      await stored(bucket, 1, 'package_label_sheet', '400 days', {
        status: 'rejected',
        scan: '{"rejectReason": "file_infected"}',
      }),
    ];
    const elsewhere = await stored(`${bucket}-2`, 1, 'package_label_sheet', '31 days');
    const listed = (await due(worker([1]), bucket)).map((r) => r.file_id);
    expect(listed.sort()).toEqual([...ids].sort());
    expect((await due(worker([1]), `${bucket}-2`)).map((r) => r.file_id)).toEqual([elsewhere]);
    expect(await due(worker([1]), bucket, 'package_labels_due', sql`now()`, 2)).toHaveLength(2);
    expect(await due(worker([1]), bucket, 'package_labels_due', sql`now()`, 0)).toEqual([]);
  });

  it('keep every file 30 days by the database’s clock, whatever cut-off the caller passes', async () => {
    const bucket = `labels-${newId()}`;
    const young = await stored(bucket, 1, 'package_label_sheet', '29 days 23 hours');
    const old = await stored(bucket, 1, 'package_label_sheet', '30 days 1 minute');
    for (const before of [sql`now()`, sql`now() + interval '10 years'`]) {
      const offered = await due(worker([1]), bucket, 'package_labels_due', before);
      expect(offered.map((r) => r.file_id)).toEqual([old]);
    }
    // An earlier cut-off still holds, and with none nothing is due.
    for (const before of [sql`now() - interval '31 days'`, sql`null::timestamptz`]) {
      expect(await due(worker([1]), bucket, 'package_labels_due', before)).toEqual([]);
      expect(await gone(worker([1]), 1, [young, old], before)).toEqual([]);
    }
    expect(await gone(worker([1]), 1, [young, old], sql`now() + interval '10 years'`)).toEqual([
      old,
    ]);
    expect(await deleted([young, old])).toEqual([old]);
  });

  it('go by a purpose, a date and a key the worker itself cannot change', async () => {
    const bucket = `labels-${newId()}`;
    const sheet = await stored(bucket, 1, 'package_label_sheet', '1 day');
    const challan = await stored(bucket, 1, 'challan_pdf', '31 days');
    const update = (id: string, set: ReturnType<typeof sql>) =>
      asPrincipal(worker([1]), ({ tx }) =>
        tx.execute(sql`update files set ${set} where id = ${id}`),
      );
    for (const set of [
      sql`purpose = 'package_label_sheet'`,
      sql`created_at = now() - interval '31 days'`,
      sql`deleted_at = now()`,
    ]) {
      expect(await failure(update(challan, set))).toMatch(/permission denied/);
      expect(await failure(update(sheet, set))).toMatch(/permission denied/);
    }
    // Another paper's key, another company's, or another label file's.
    const others = [
      `1/challan_pdf/${challan}.pdf`,
      `2/package_label_sheet/${sheet}.pdf`,
      `1/package_label_sheet/${newId()}.pdf`,
    ];
    for (const key of others) {
      expect(await failure(update(sheet, sql`key = ${key}`)), key).toMatch(
        /files_package_label_key_check/,
      );
      const insert = asPrincipal(worker([1]), ({ tx }) =>
        tx.execute(sql`insert into files (id, entity_id, purpose, bucket, key, name, content_type,
                                          size, sha256, status, created_by)
          values (${newId()}, 1, 'package_label_sheet', ${bucket}, ${key}, 'f.pdf', 'application/pdf',
                  1, ${SHA}, 'ready', ${SYSTEM_WORKERS_PRINCIPAL_ID})`),
      );
      expect(await failure(insert), key).toMatch(/files_package_label_key_check/);
    }
  });

  it('are the only way to such a file: it is never marked replaced, so never offered an hour later', async () => {
    const bucket = `labels-${newId()}`;
    const sheet = await stored(bucket, 1, 'package_label_sheet', '5 days');
    const refuse = (reason: string) =>
      asPrincipal(worker([1]), ({ tx }) =>
        tx.execute(sql`update files set status = 'rejected',
                         scan_result = ${JSON.stringify({ rejectReason: reason })}::jsonb
                        where id = ${sheet}`),
      );
    expect(await failure(refuse('file_replaced'))).toMatch(
      /files_package_label_never_replaced_check/,
    );
    // Refused for never being recorded, it still waits its 30 days.
    await refuse('file_upload_abandoned');
    expect(await due(worker([1]), bucket)).toEqual([]);
  });

  it('answer the worker alone, for a company in its request', async () => {
    const bucket = `labels-${newId()}`;
    const sheet = await stored(bucket, 1, 'package_label_sheet', '31 days');
    const refused = { cause: { code: '42501' } };
    for (const person of [
      await createTestPrincipal('executive', [1]),
      await createTestPrincipal('inventory_manager', [1]),
      principalFor('agent:triage', [1]),
    ]) {
      await expect(due(person, bucket)).rejects.toMatchObject(refused);
      await expect(gone(person, 1, [sheet])).rejects.toMatchObject(refused);
    }
    // Another company's worker: nothing listed, nothing marked, and this company refused.
    expect(await due(worker([2]), bucket)).toEqual([]);
    expect(await gone(worker([2]), 2, [sheet])).toEqual([]);
    await expect(gone(worker([2]), 1, [sheet])).rejects.toMatchObject(refused);
    await expect(gone(worker([1]), null, [sheet])).rejects.toMatchObject(refused);
    const many = Array.from({ length: 501 }, () => newId());
    await expect(gone(worker([1]), 1, many)).rejects.toMatchObject({ cause: { code: '22023' } });
    // With no request context at all, neither answers.
    await expect(
      withoutContext(sql`select * from app.package_labels_due(${bucket}, now(), 10)`),
    ).rejects.toMatchObject(refused);
    await expect(
      withoutContext(
        sql`select app.package_labels_gone(1::smallint, ${`{${sheet}}`}::uuid[], now())`,
      ),
    ).rejects.toMatchObject(refused);
    expect(await deleted([sheet])).toEqual([]);

    const [row] = await withoutContext<Record<string, boolean>>(sql`
      with f(name, sig) as (values
        ('due', 'app.package_labels_due(text, timestamptz, integer)'),
        ('gone', 'app.package_labels_gone(smallint, uuid[], timestamptz)'))
      select bool_or(has_function_privilege('readonly_reporter', sig, 'EXECUTE')) as reporter,
             bool_or(has_function_privilege('public', sig, 'EXECUTE')) as public,
             bool_or(has_function_privilege('app_reader', sig, 'EXECUTE')) filter (where name = 'due') as reader_due,
             bool_or(has_function_privilege('app_reader', sig, 'EXECUTE')) filter (where name = 'gone') as reader_gone
        from f`);
    expect(row).toEqual({ reporter: false, public: false, reader_due: true, reader_gone: false });
  });
});
