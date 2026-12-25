import {
  FILE_PURPOSES,
  FILES_LEGAL_HOLD_FLAG,
  newId,
  serializeGrants,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  TAKEN_FOR_A_RECORD_PURPOSES,
  type FilePurpose,
  type Principal,
} from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  entityMatrixFixture,
  FILE_COLUMNS,
  NOT_FILE_COLUMNS,
  principalFor,
  recordNaming,
  removeEntityMatrixFixture,
  withoutContext,
  type TakenPurpose,
} from '../../src/testing/index';

// What the hourly files sweep deletes because nothing names it (docs/05-database.md §7), as the
// database holds it: the photos and signatures no record names.

const SHA = 'd'.repeat(64);
const REFUSED = { cause: { code: '42501' } };
const JOBS = ['field-files-unused'];
const worker = (...entityIds: number[]) =>
  principalFor('system:workers', entityIds, { id: SYSTEM_WORKERS_PRINCIPAL_ID });

let person: Principal;
let bucket: string;
/** A customer of this file's own: a document of anyone else's would stand in a later suite's way. */
const customer = newId();

/** Every pass starts at the oldest file, whatever an earlier test or suite left. */
const startOver = () =>
  asMigrator((m) => m`delete from retention_runs where job = any(${JOBS}::text[])`);
const noHold = () =>
  asMigrator((m) => m`delete from feature_flags where key = ${FILES_LEGAL_HOLD_FLAG}`);

beforeAll(async () => {
  await removeEntityMatrixFixture();
  await entityMatrixFixture();
  person = await createTestPrincipal('field_engineer', [1]);
  await asMigrator(
    (m) => m`insert into accounts (id, type, name, created_by)
      values (${customer}, 'farm', 'unnamed files', ${person.id})`,
  );
});
beforeEach(async () => {
  bucket = `unnamed-${newId()}`;
  await startOver();
});
afterEach(noHold);
afterAll(async () => {
  await startOver();
  await removeEntityMatrixFixture();
  await asMigrator(async (m) => {
    await m`delete from files where bucket like 'unnamed-%'`;
    await m`delete from accounts where id = ${customer}`;
  });
  await closeDb();
});

interface Made {
  entityId?: number;
  status?: string;
  /** When its row was made, and when its checks finished if later. */
  age?: string;
  checked?: string;
  scan?: Record<string, unknown> | null;
  /** The store and the folder of its key, when not this test's and its purpose's. */
  store?: string;
  key?: string;
}

/** A file as an upload and its checks leave it. */
async function file(purpose: FilePurpose, made: Made = {}): Promise<string> {
  const { entityId = 1, status = 'ready', age = '60 days 1 minute', scan = null } = made;
  const { store = bucket, key = `${String(entityId)}/${purpose}` } = made;
  const checked = made.checked ?? age;
  const id = newId();
  const account = purpose === 'customer_document' ? customer : null;
  await asMigrator(
    (
      m,
    ) => m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, status,
                              scan_result, account_id, created_by, created_at, updated_at)
      values (${id}, ${entityId}, ${purpose}, ${store}, ${`${key}/${id}.pdf`}, 'file',
              'image/jpeg', 10, ${SHA}, ${status}, ${scan === null ? null : m.json(scan)}, ${account},
              ${person.id}, now() - ${age}::interval, now() - ${checked}::interval)`,
  );
  return id;
}

/** One step of the pass, as the worker's. */
const retire = (who: Principal, entityId = 1, before: SQL = sql`now()`, examine = 1000) =>
  asPrincipal(who, async ({ tx }) => {
    const [step] = (await tx.execute(
      sql`select file_ids, more from app.unused_files_retire(${entityId}::smallint, ${before}, ${examine})`,
    )) as unknown as { file_ids: string[]; more: boolean }[];
    return step;
  });
const due = (who: Principal, before: SQL = sql`now() + interval '1 minute'`, limit = 500) =>
  asPrincipal(who, async ({ tx }) => [
    ...((await tx.execute(
      sql`select file_id::text as id, entity_id, key, original_key
            from app.unused_files_due(${bucket}, ${before}, ${limit})`,
    )) as unknown as {
      id: string;
      entity_id: number;
      key: string;
      original_key: string | null;
    }[]),
  ]);
const gone = (
  who: Principal,
  entityId: number | null,
  ids: string[],
  before: SQL = sql`now() + interval '1 minute'`,
) =>
  asPrincipal(who, async ({ tx }) =>
    (
      (await tx.execute(
        sql`select app.unused_files_gone(${entityId}::smallint, ${`{${ids.join(',')}}`}::uuid[],
                                         ${before})::text as id`,
      )) as unknown as { id: string }[]
    ).map((r) => r.id),
  );
/** The files of this test's bucket the pass refused. */
async function dropped(): Promise<string[]> {
  const rows = await asMigrator(
    (m) => m<{ id: string }[]>`select id::text from files
      where bucket = ${bucket} and status = 'rejected' and scan_result ->> 'rejectReason' = 'file_unused'
      order by id`,
  );
  return rows.map((r) => r.id);
}
const hold = (entityId: number | null, enabled = true) =>
  asMigrator(
    (m) => m`insert into feature_flags (id, key, entity_id, enabled)
      values (${newId()}, ${FILES_LEGAL_HOLD_FLAG}, ${entityId}, ${enabled})`,
  );
const name = (purpose: TakenPurpose, fileId: string, entityId = 1) =>
  asMigrator((m) => m.begin((tx) => recordNaming(tx, purpose, entityId, fileId)));

describe('every column that can name a file', () => {
  it('is known, with the purposes it names', async () => {
    const found = await asMigrator(
      (m) => m<{ col: string; keyed: boolean }[]>`
        select c.relname || '.' || a.attname as col,
               exists (select 1 from pg_constraint k
                        where k.contype = 'f' and k.conrelid = c.oid and k.confrelid = 'files'::regclass
                          and a.attnum = any (k.conkey) and a.attname <> 'entity_id') as keyed
          from pg_class c
          join pg_namespace n on n.oid = c.relnamespace
          join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
         where n.nspname = 'public' and c.relkind in ('r', 'p') and c.relname <> 'files'
           and a.atttypid in ('uuid'::regtype, 'uuid[]'::regtype)`,
    );
    const candidates = found.filter(
      (c) =>
        c.keyed || /file|photo|selfie|signature|image|attachment/.test(c.col.split('.')[1] ?? ''),
    );
    expect(candidates.map((c) => c.col).sort()).toEqual(
      [...Object.keys(FILE_COLUMNS), ...Object.keys(NOT_FILE_COLUMNS)].sort(),
    );
    // One with no foreign key is found by no catalogue: `app.files_named()` reads it by name.
    const unkeyed = found.filter((c) => !c.keyed && c.col in FILE_COLUMNS).map((c) => c.col);
    expect(unkeyed).toEqual(['qc_inspections.photo_file_ids']);
  });

  it('refuses a file the sweep dropped, where it names one taken for a record', async () => {
    const guarded = await asMigrator(
      (m) => m<{ col: string }[]>`
        select c.relname || '.' || encode(t.tgargs, 'escape') as col
          from pg_trigger t join pg_class c on c.oid = t.tgrelid
         where t.tgfoid = 'app.refuse_unused_file()'::regprocedure and t.tgparentid = 0`,
    );
    const taken = new Set<FilePurpose>(TAKEN_FOR_A_RECORD_PURPOSES);
    const naming = Object.entries(FILE_COLUMNS).filter(([, purposes]) =>
      purposes.some((purpose) => taken.has(purpose)),
    );
    expect(guarded.map((g) => g.col.replace(/\\000$/, '')).sort()).toEqual(
      naming.map(([col]) => col).sort(),
    );
    expect(new Set(naming.flatMap(([, purposes]) => purposes))).toEqual(taken);
  });
});

describe('the pass over the photos and signatures no record names', () => {
  it.each(TAKEN_FOR_A_RECORD_PURPOSES)(
    'drops a %s no record names, and no other',
    async (purpose) => {
      const unnamed = await file(purpose);
      const named = await file(purpose);
      await name(purpose, named);
      const young = await file(purpose, { age: '59 days 23 hours' });
      // Its row is old, and its checks finished within the days.
      const checkedLate = await file(purpose, { checked: '59 days 23 hours' });
      const unfinished = await Promise.all(
        ['pending', 'scanning', 'scanned', 'not_scanned'].map((status) =>
          file(purpose, { status }),
        ),
      );
      const step = await retire(worker(1));
      expect(step?.file_ids).toContain(unnamed);
      expect(step?.more).toBe(false);
      for (const kept of [named, young, checkedLate, ...unfinished]) {
        expect(step?.file_ids).not.toContain(kept);
      }
      expect(await dropped()).toEqual([unnamed]);
      expect((await due(worker(1))).map((f) => f.id)).toEqual([unnamed]);
    },
  );

  it('passes by every other purpose, however old', async () => {
    const taken = new Set<FilePurpose>(TAKEN_FOR_A_RECORD_PURPOSES);
    for (const purpose of FILE_PURPOSES.filter((p) => !taken.has(p))) {
      await file(purpose, { age: '900 days' });
    }
    await retire(worker(1));
    expect(await dropped()).toEqual([]);
    // Nor can such a file be marked as one the sweep drops.
    await expect(
      file('quote_pdf', { status: 'rejected', scan: { rejectReason: 'file_unused' } }),
    ).rejects.toMatchObject({ code: '23514', constraint_name: 'files_unused_purpose_check' });
  });

  it('keeps the 60 days by the database’s clock, whatever cut-off the caller passes', async () => {
    const young = await file('survey_photo', { age: '59 days 23 hours' });
    const old = await file('survey_photo');
    expect((await retire(worker(1), 1, sql`null::timestamptz`))?.file_ids).toEqual([]);
    expect((await retire(worker(1), 1, sql`now() - interval '61 days'`))?.file_ids).not.toContain(
      old,
    );
    await retire(worker(1), 1, sql`now() + interval '10 years'`);
    expect(await dropped()).toEqual([old]);
    expect(young).not.toBe(old);
  });

  it('takes one company at a time, the request’s own', async () => {
    const [one, two] = [await file('qc_photo'), await file('qc_photo', { entityId: 2 })];
    await retire(worker(1));
    expect(await dropped()).toEqual([one]);
    await expect(retire(worker(1), 2)).rejects.toMatchObject(REFUSED);
    await retire(worker(2), 2);
    expect(await dropped()).toEqual([one, two].sort());
    expect((await due(worker(1))).map((f) => f.id)).toEqual([one]);
    expect(await gone(worker(1), 1, [one, two])).toEqual([one]);
    expect((await due(worker(2))).map((f) => f.id)).toEqual([two]);
  });

  it('goes on from where it stopped, then starts again at the oldest', async () => {
    // Older than whatever else stands in the database, so the steps below meet these alone.
    const made: string[] = [];
    for (let days = 5005; days > 5000; days -= 1) {
      made.push(await file('expense_receipt', { age: `${String(days)} days` }));
    }
    const [first, second, third, fourth, fifth] = made as [string, string, string, string, string];
    await name('expense_receipt', third);
    const step = () => retire(worker(1), 1, sql`now() - interval '5000 days'`, 2);
    expect(await step()).toEqual({ file_ids: [first, second].sort(), more: true });
    // The run stopped here: another one goes on, past the one a record names.
    expect(await step()).toEqual({ file_ids: [fourth], more: true });
    expect(await step()).toEqual({ file_ids: [fifth], more: false });
    // The record lets go of the third: the next pass finds it.
    await asMigrator((m) => m`delete from expense_lines where receipt_file_id = ${third}`);
    expect((await step())?.file_ids).toEqual([third]);

    const runs = await asMigrator(
      (m) => m<{ rows: number; resumes: boolean }[]>`
        select rows_affected as rows, resume_key is not null as resumes from retention_runs
         where job = 'field-files-unused' and entity_id = 1 order by started_at`,
    );
    expect(runs).toEqual([
      { rows: 2, resumes: true },
      { rows: 1, resumes: true },
      { rows: 1, resumes: false },
      { rows: 1, resumes: false },
    ]);
    // A step with nothing to refuse and nowhere to go on from leaves no row.
    await step();
    const [count] = await asMigrator(
      (m) => m<{ n: number }[]>`select count(*)::int as n from retention_runs
        where job = 'field-files-unused' and entity_id = 1`,
    );
    expect(count?.n).toBe(4);
  });

  it('stops under a legal hold, of the company or the group, before and after it refuses', async () => {
    const photo = await file('arrival_photo');
    await hold(null);
    // A company's own row that is off never lifts the group's.
    await hold(1, false);
    expect(await retire(worker(1))).toEqual({ file_ids: [], more: false });
    await noHold();
    await hold(2);
    await retire(worker(1));
    expect(await dropped()).toEqual([photo]);
    // Refused already: its bytes stay while the hold does.
    await hold(1);
    expect(await due(worker(1))).toEqual([]);
    await noHold();
    expect((await due(worker(1))).map((f) => f.id)).toEqual([photo]);
  });

  it('keeps what the checks found, and answers the upload’s own key', async () => {
    const original = `1/survey_photo/${newId()}.jpg`;
    const photo = await file('survey_photo', { scan: { scanner: 'none', originalKey: original } });
    await retire(worker(1));
    expect(await due(worker(1))).toEqual([
      { id: photo, entity_id: 1, key: `1/survey_photo/${photo}.pdf`, original_key: original },
    ]);
    // Only after the cut-off, and only what is refused as unused is recorded deleted, once.
    expect(await due(worker(1), sql`now() - interval '1 hour'`)).toEqual([]);
    expect(await gone(worker(1), 1, [photo], sql`now() - interval '1 hour'`)).toEqual([]);
    const other = await file('survey_photo', { status: 'rejected' });
    expect(await gone(worker(1), 1, [photo, other])).toEqual([photo]);
    expect(await gone(worker(1), 1, [photo, other])).toEqual([]);
    expect(await due(worker(1))).toEqual([]);
  });

  it('never deletes one a record names all the same', async () => {
    const photo = await file('qc_photo');
    await retire(worker(1));
    // Written with the guard set aside, as no request can.
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`alter table qc_inspections disable trigger refuse_unused_file`;
        await recordNaming(tx, 'qc_photo', 1, photo);
        await tx`alter table qc_inspections enable trigger refuse_unused_file`;
      }),
    );
    expect(await due(worker(1))).toEqual([]);
  });
});

describe('a record that comes after its photo was dropped', () => {
  it.each(TAKEN_FOR_A_RECORD_PURPOSES)('is refused by name for a %s', async (purpose) => {
    const photo = await file(purpose);
    await retire(worker(1));
    await expect(name(purpose, photo)).rejects.toMatchObject({
      code: '23514',
      constraint_name: 'file_unused',
    });
  });

  it('and the pass passes by a file whose record is being written', async () => {
    const photo = await file('qc_photo');
    const step = await asMigrator((m) =>
      m.begin(async (tx) => {
        await recordNaming(tx, 'qc_photo', 1, photo);
        // Nothing is committed yet: another connection sees the photo with no record.
        return retire(worker(1));
      }),
    );
    expect(step?.file_ids).not.toContain(photo);
    await startOver();
    await retire(worker(1));
    expect(await dropped()).toEqual([]);
  });

  it('and the pass looks again at a file once it holds it: a record written meanwhile keeps it', async () => {
    const [photo, free] = [await file('qc_photo'), await file('qc_photo')];
    const PAUSE = 7_340_612;
    let release: () => void = () => undefined;
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    let held: () => void = () => undefined;
    const holding = new Promise<void>((resolve) => {
      held = resolve;
    });
    const pause = asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`select pg_advisory_xact_lock(${PAUSE})`;
        held();
        await released;
      }),
    );
    await holding;
    let refused: string[] = [];
    const undone = new Error('nothing of this pass is kept');
    const pass = asMigrator((m) =>
      m.begin(async (tx) => {
        // The pass as it is, but that it waits once its first look is over. Nobody else sees that,
        // and it is undone at its end.
        await tx`alter function app.files_named(uuid[]) rename to files_named_as_it_is`;
        await tx.unsafe(`create function app.files_named(p_files uuid[]) returns setof uuid
          language plpgsql volatile as $$
          declare v_named uuid[] := array(select n.id from app.files_named_as_it_is(p_files) as n(id));
          begin
            if coalesce(current_setting('app.test_looked', true), '') = '' then
              perform set_config('app.test_looked', 'once', true);
              perform pg_advisory_xact_lock(${String(PAUSE)});
            end if;
            return query select unnest(v_named);
          end $$`);
        const { id, permissions } = worker(1);
        await tx`select set_config('app.user_id', ${id}, true),
                        set_config('app.entity_ids', '{1}', true),
                        set_config('app.permissions', ${serializeGrants(permissions)}, true)`;
        const [step] = await tx<{ file_ids: string[] }[]>`
          select file_ids from app.unused_files_retire(1::smallint, now(), 1000)`;
        refused = step?.file_ids ?? [];
        throw undone;
      }),
    ).catch((error: unknown) => error);
    // The first look is over, and found no record of either.
    for (let tries = 0; tries < 200; tries += 1) {
      const [waiting] = await asMigrator(
        (m) => m<{ n: number }[]>`select count(*)::int as n from pg_locks
          where locktype = 'advisory' and objid = ${PAUSE} and not granted`,
      );
      if (waiting?.n === 1) break;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    await name('qc_photo', photo);
    release();
    await pause;
    expect(await pass).toBe(undone);
    expect(refused).toContain(free);
    expect(refused).not.toContain(photo);
  });

  it('and a record that waited for the pass reads what it did', async () => {
    const photo = await file('signature');
    let late: Promise<unknown> | undefined;
    await asPrincipal(worker(1), async ({ tx }) => {
      await tx.execute(sql`select * from app.unused_files_retire(1::smallint, now(), 1000)`);
      late = name('signature', photo).then(
        () => 'written',
        (e: unknown) => e,
      );
      // The record is held at the photo until this transaction ends.
      const waited = await Promise.race([
        late,
        new Promise((resolve) => setTimeout(resolve, 300, 'waiting')),
      ]);
      expect(waited).toBe('waiting');
    });
    expect(await late).toMatchObject({ constraint_name: 'file_unused' });
  });
});

describe('the definers', () => {
  const SIGNATURES = {
    'app.unused_files_retire(smallint, timestamptz, integer)': sql`select * from app.unused_files_retire(1::smallint, now(), 10)`,
    'app.unused_files_due(text, timestamptz, integer)': sql`select * from app.unused_files_due('local', now(), 10)`,
    'app.unused_files_gone(smallint, uuid[], timestamptz)': sql`select app.unused_files_gone(1::smallint, '{}'::uuid[], now())`,
  };

  it.each(Object.entries(SIGNATURES))('%s is the worker’s alone', async (signature, call) => {
    const people = [
      await createTestPrincipal('executive', [1]),
      person,
      principalFor('agent:triage', [1]),
    ];
    for (const who of people) {
      await expect(asPrincipal(who, ({ tx }) => tx.execute(call))).rejects.toMatchObject(REFUSED);
    }
    await expect(withoutContext(call)).rejects.toMatchObject(REFUSED);
    // Another company's worker, where the call names the company.
    if (!signature.includes('_due')) {
      await expect(asPrincipal(worker(2), ({ tx }) => tx.execute(call))).rejects.toMatchObject(
        REFUSED,
      );
    }
    const [grants] = await withoutContext<Record<string, boolean>>(sql`
      select has_function_privilege('public', ${signature}, 'EXECUTE') as public,
             has_function_privilege('readonly_reporter', ${signature}, 'EXECUTE') as reporter,
             has_function_privilege('app_user', ${signature}, 'EXECUTE') as app`);
    expect(grants).toEqual({ public: false, reporter: false, app: true });
  });

  it('the parts they stand on are no role’s to call', async () => {
    for (const signature of [
      'app.files_held(smallint)',
      'app.files_named(uuid[])',
      'app.require_files_process(smallint)',
      'app.refuse_unused_file()',
    ]) {
      const [grants] = await withoutContext<Record<string, boolean>>(sql`
        select has_function_privilege('app_user', ${signature}, 'EXECUTE') as app,
               has_function_privilege('app_reader', ${signature}, 'EXECUTE') as reader,
               has_function_privilege('readonly_reporter', ${signature}, 'EXECUTE') as reporter`);
      expect(grants, signature).toEqual({ app: false, reader: false, reporter: false });
    }
  });
});
