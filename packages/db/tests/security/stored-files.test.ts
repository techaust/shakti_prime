import {
  FILE_PURPOSES,
  newId,
  RENDERED_FILE_PURPOSES,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type FilePurpose,
  type Principal,
} from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  principalFor,
  withoutContext,
} from '../../src/testing/index';

/*
 * The definers of stored files (docs/05-database.md §4.1): what the store holds against the rows,
 * what may be deleted, and what it refused. They answer across the companies, so the platform's
 * `files.process` alone opens them, and none answers more than codes, counts and the keys asked for.
 */

afterAll(closeDb);

type Migrator = Parameters<Parameters<typeof asMigrator>[0]>[0];

const KEY = `1/quote_pdf/${newId()}.pdf`;
const CALLS: Readonly<Record<string, { ask: SQL; across: boolean }>> = {
  'app.stored_keys_standing(text, text[])': {
    ask: sql`select * from app.stored_keys_standing('local', array[${KEY}])`,
    across: false,
  },
  'app.stored_key_unheld(smallint, text, text, timestamptz)': {
    ask: sql`select app.stored_key_unheld(1::smallint, 'local', ${KEY}, now() - interval '9 days')`,
    across: false,
  },
  'app.quote_erasure_mark(smallint, uuid)': {
    ask: sql`select app.quote_erasure_mark(1::smallint, ${newId()}::uuid)`,
    across: false,
  },
  'app.files_refused(text)': { ask: sql`select * from app.files_refused('local')`, across: true },
  'app.stored_round_state(text)': {
    ask: sql`select * from app.stored_round_state('local')`,
    across: true,
  },
  'app.stored_round_check(text, integer)': {
    ask: sql`select * from app.stored_round_check('no-bucket-of-ours', null)`,
    across: true,
  },
  'app.stored_round_record(text, timestamptz, text, jsonb, integer, integer, boolean)': {
    ask: sql`select * from app.stored_round_record('no-bucket-of-ours', now(), null, '{}'::jsonb, 0, 0, false)`,
    across: true,
  },
};
const worker = (entityIds: number[]): Principal =>
  principalFor('system:workers', entityIds, { id: SYSTEM_WORKERS_PRINCIPAL_ID });

async function refusal(work: Promise<unknown>): Promise<string | undefined> {
  try {
    await work;
    return undefined;
  } catch (error) {
    for (let e: unknown = error; e instanceof Error; e = e.cause) {
      const { code } = e as { code?: unknown };
      if (typeof code === 'string') return code;
    }
    return 'unknown';
  }
}

describe.each(Object.entries(CALLS))('%s', (name, { ask, across }) => {
  it('is refused to people, agents and the read-only reporter, and answers the worker', async () => {
    for (const role of [
      'executive',
      'general_manager',
      'accounts',
      'agent:concierge',
      'agent:chief',
    ] as const) {
      expect(
        await refusal(asPrincipal(principalFor(role, [1]), ({ tx }) => tx.execute(ask))),
        role,
      ).toBe('42501');
    }
    expect(await refusal(withoutContext(ask))).toBe('42501');
    expect(
      await refusal(asPrincipal(worker(across ? [] : [1]), ({ tx }) => tx.execute(ask))),
    ).toBeUndefined();
    const [may] = await asMigrator(
      (m) => m<{ reporter: boolean; public: boolean }[]>`
        select has_function_privilege('readonly_reporter', ${name}, 'EXECUTE') as reporter,
               has_function_privilege('anon', ${name}, 'EXECUTE') as public`,
    );
    expect(may).toEqual({ reporter: false, public: false });
  });
});

describe.each([
  ['app.stored_round_stopped()', sql`select * from app.stored_round_stopped()`],
  [
    'app.release_stored_round(uuid, bigint)',
    sql`select app.release_stored_round(${newId()}::uuid, 0)`,
  ],
] as const)('%s', (name, ask) => {
  it('answers an Executive alone, and neither the worker nor the reporter', async () => {
    for (const role of ['general_manager', 'accounts', 'agent:chief'] as const) {
      expect(
        await refusal(asPrincipal(principalFor(role, [1]), ({ tx }) => tx.execute(ask))),
        role,
      ).toBe('42501');
    }
    expect(await refusal(asPrincipal(worker([1]), ({ tx }) => tx.execute(ask)))).toBe('42501');
    expect(await refusal(withoutContext(ask))).toBe('42501');
    const every = await asMigrator(
      (m) => m<{ id: number }[]>`select id from entities where archived_at is null order by id`,
    );
    const whole = principalFor(
      'executive',
      every.map((e) => e.id),
    );
    expect(await refusal(asPrincipal(whole, ({ tx }) => tx.execute(ask)))).toBeUndefined();
    // The word is for every company's files; the page reads what stands from any of them.
    expect(
      await refusal(asPrincipal(principalFor('executive', [1]), ({ tx }) => tx.execute(ask))),
    ).toBe(name.startsWith('app.release') ? '42501' : undefined);
    const [may] = await asMigrator(
      (m) => m<{ reporter: boolean; public: boolean }[]>`
        select has_function_privilege('readonly_reporter', ${name}, 'EXECUTE') as reporter,
               has_function_privilege('anon', ${name}, 'EXECUTE') as public`,
    );
    expect(may).toEqual({ reporter: false, public: false });
  });
});

describe('a file that is only being made', () => {
  /** Writes a pending file begun eleven years ago, asks, and takes all of it back. */
  async function asked<T>(
    file: { purpose: string; key: string; reservedAt?: string; status: string },
    ask: (tx: Parameters<Parameters<Migrator['begin']>[1]>[0], id: string) => Promise<T>,
  ): Promise<T> {
    let answer: T | undefined;
    const back = new Error('taken back');
    const id = newId();
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`select set_config('app.user_id', ${SYSTEM_WORKERS_PRINCIPAL_ID}, true),
                        set_config('app.role', 'system:workers', true),
                        set_config('app.entity_ids', '{1}', true),
                        set_config('app.permissions', ${[
                          'files.process:all',
                          'files.process:entity',
                          'privacy.export.build:all',
                          'privacy.export.build:entity',
                        ].join(',')}, true)`;
        await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size,
                                    sha256, status, scan_result, created_at, created_by)
          values (${id}, 1, ${file.purpose}, 'being-made', ${file.key}, 'a', 'application/zip', 1,
                  ${'a'.repeat(64)}, ${file.status},
                  ${tx.json(file.reservedAt === undefined ? {} : { reservedAt: file.reservedAt })},
                  now() - interval '11 years', ${SYSTEM_WORKERS_PRINCIPAL_ID})`;
        answer = await ask(tx, id);
        throw back;
      }),
    ).catch((error: unknown) => {
      if (error !== back) throw error;
    });
    return answer as T;
  }

  it('is no export to remove, however old: only one that was made is', async () => {
    const due = (status: string) =>
      asked(
        { purpose: 'privacy_export', key: `1/privacy_export/${newId()}.zip`, status },
        (tx, id) =>
          tx<{ id: string }[]>`
          select file_id as id from app.due_privacy_exports(1::smallint, 500) where file_id = ${id}`,
      );
    expect(await due('pending')).toHaveLength(0);
    expect(await due('ready')).toHaveLength(1);
  });

  it('counts its day from its latest try, for the companies the sweep looks at', async () => {
    const tenYears = 10 * 365 * 24 * 60;
    const stale = (reservedAt?: string) =>
      asked(
        {
          purpose: 'call_recording',
          key: `1/call_recording/${newId()}.mp3`,
          status: 'pending',
          ...(reservedAt === undefined ? {} : { reservedAt }),
        },
        (tx) => tx<{ id: number }[]>`
          select s as id from app.stale_upload_entities(${tenYears}) s where s = 1`,
      );
    expect(await stale()).toHaveLength(1);
    expect(await stale(new Date().toISOString())).toHaveLength(0);
  });
});

describe('the parts of the round’s own rules', () => {
  it.each([
    'app.stored_round_database()',
    'app.stored_round_takes(jsonb)',
    'app.stored_round_limit(jsonb)',
    'app.stored_round_last(text)',
    'app.stored_round_allowance(text)',
  ])('%s is called by the round’s functions alone', async (name) => {
    const [may] = await asMigrator(
      (m) => m<{ app: boolean; reader: boolean }[]>`
        select has_function_privilege('app_user', ${name}, 'EXECUTE') as app,
               has_function_privilege('app_reader', ${name}, 'EXECUTE') as reader`,
    );
    expect(may).toEqual({ app: false, reader: false });
  });

  it('let a round take 1 file for every 100 with a record, and 20 at most', async () => {
    const limits = await asMigrator(
      (m) => m<{ most: string }[]>`
        select app.stored_round_limit(jsonb_build_object('recorded', n)) as most
          from unnest(array[0, 99, 100, 1999, 2000, 200000]) with ordinality as t(n, i) order by i`,
    );
    expect(limits.map((l) => Number(l.most))).toEqual([0, 0, 1, 19, 20, 20]);
  });
});

describe('the shape of a key', () => {
  /** The endings a file of each kind may have, as the app writes them. */
  const endings = (purpose: FilePurpose): string[] => {
    const checked = !(RENDERED_FILE_PURPOSES as readonly string[]).includes(purpose);
    const plain: Partial<Record<FilePurpose, string[]>> = {
      privacy_export: ['.zip'],
      salary_sheet: ['.xlsx'],
      call_transcript: ['.txt'],
      call_recording: ['.mp3', '.wav'],
      import: ['.csv', '.xlsx'],
    };
    const known = plain[purpose];
    if (known !== undefined) return known;
    const kinds: Partial<Record<FilePurpose, string[]>> = {
      signature: ['png'],
      customer_document: ['jpg', 'png', 'webp', 'pdf'],
      knowledge: ['jpg', 'png', 'webp', 'pdf', 'docx', 'xlsx', 'wav'],
      whatsapp_media: 'jpg png webp pdf aac amr mp3 m4a ogg mp4 3gp'.split(' '),
    };
    const pictures = ['entity_logo', 'letterhead', 'qc_photo', 'survey_photo', 'arrival_photo'];
    const papers = ['signed_quote', 'consent_evidence', 'vendor_quote', 'expense_receipt'];
    const kind =
      kinds[purpose] ??
      (!checked
        ? ['pdf']
        : [...pictures, 'attendance_selfie'].includes(purpose)
          ? ['jpg', 'png', 'webp']
          : papers.includes(purpose)
            ? ['jpg', 'png', 'webp', 'pdf']
            : []);
    const paged = ['customer_document', 'knowledge', 'whatsapp_media'].includes(purpose);
    return [
      ...kind.map((e) => `.${e}`),
      ...(checked ? kind.map((e) => `-checked.${e}`) : []),
      ...(paged ? ['-checked/p0001.jpg', '-checked/p0050.json'] : []),
    ];
  };
  const ALL =
    '.zip .xlsx .txt .mp3 .wav .csv .png .jpg .webp .pdf .docx .aac .amr .m4a .ogg .mp4 .3gp .exe'.split(
      ' ',
    );
  const EVERY = [
    ...ALL,
    ...ALL.map((e) => `-checked${e}`),
    '-checked/p0001.jpg',
    '-checked/p0050.json',
    '-checked/p1.jpg',
    '-checked/../x.pdf',
    '.pdf.pdf',
    '',
  ];

  it('is known for every kind of file, and only as the app writes it', async () => {
    const keys = FILE_PURPOSES.flatMap((purpose) =>
      EVERY.map((ending) => ({ purpose, ending, key: `1/${purpose}/${newId()}${ending}` })),
    );
    const standing = new Map<string, string>();
    for (let at = 0; at < keys.length; at += 1000) {
      const part = keys.slice(at, at + 1000).map((k) => k.key);
      const rows = (await asPrincipal(worker([1]), ({ tx }) =>
        tx.execute(sql`select key, standing from app.stored_keys_standing('shapes',
          array(select jsonb_array_elements_text(${JSON.stringify(part)}::jsonb)))`),
      )) as unknown as { key: string; standing: string }[];
      for (const row of rows) standing.set(row.key, row.standing);
    }
    for (const purpose of FILE_PURPOSES) {
      const known = keys
        .filter((k) => k.purpose === purpose && standing.get(k.key) === 'unrecorded')
        .map((k) => k.ending);
      expect(known.sort(), purpose).toEqual(endings(purpose).sort());
    }
    // Nothing the app stores is of a shape the round would never know: a kind kept for later has none.
    const none = FILE_PURPOSES.filter((purpose) => endings(purpose).length === 0);
    expect([...none].sort()).toEqual(['job_photo', 'receipt', 'selfie']);
  });

  it('comes at most a thousand at a time', async () => {
    const many = Array.from({ length: 1001 }, () => `1/quote_pdf/${newId()}.pdf`);
    const ask = asPrincipal(worker([1]), ({ tx }) =>
      tx.execute(sql`select * from app.stored_keys_standing('shapes',
        array(select jsonb_array_elements_text(${JSON.stringify(many)}::jsonb)))`),
    );
    expect(await refusal(ask)).toBe('22023');
  });

  it('and the parts it stands on are no role’s to call', async () => {
    for (const signature of ['app.stored_key_form(text, text)', 'app.files_held(smallint)']) {
      const [may] = await asMigrator(
        (m) => m<{ app: boolean; reader: boolean; reporter: boolean }[]>`
          select has_function_privilege('app_user', ${signature}, 'EXECUTE') as app,
                 has_function_privilege('app_reader', ${signature}, 'EXECUTE') as reader,
                 has_function_privilege('readonly_reporter', ${signature}, 'EXECUTE') as reporter`,
      );
      expect(may, signature).toEqual({ app: false, reader: false, reporter: false });
    }
  });
});

describe('every file’s row', () => {
  const files = (bucket: string, key: string, id = newId()) => sql`
    insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, status, created_by)
      values (${id}::uuid, 1, 'quote_pdf', ${bucket}, ${key}, 'a.pdf', 'application/pdf', 1,
              ${'a'.repeat(64)}, 'pending', ${SYSTEM_WORKERS_PRINCIPAL_ID}::uuid)`;

  it('takes its key’s lock when it is written, whoever writes it', async () => {
    const key = `1/quote_pdf/${newId()}.pdf`;
    const held = await asPrincipal(worker([1]), async ({ tx }) => {
      await tx.execute(files('lock-test', key));
      const rows = (await tx.execute(sql`
        select count(*)::int as n from pg_locks
         where locktype = 'advisory' and pid = pg_backend_pid() and granted`)) as unknown as {
        n: number;
      }[];
      return rows[0]?.n;
    });
    expect(held).toBe(1);
  });

  it('keeps its hours when only the mark of a refused deletion is set, and moves them otherwise', async () => {
    const id = newId();
    await asPrincipal(worker([1]), ({ tx }) =>
      tx.execute(files('mark-test', `1/quote_pdf/${id}.pdf`, id)),
    );
    const at = async () => {
      const [row] = await asMigrator(
        (m) => m<{ at: string }[]>`select updated_at::text as at from files where id = ${id}`,
      );
      return row?.at;
    };
    const first = await at();
    const update = (set: SQL) =>
      asPrincipal(worker([1]), ({ tx }) =>
        tx.execute(sql`update files set ${set} where id = ${id}::uuid`),
      );
    await update(sql`delete_refused_since = now()`);
    expect(await at()).toBe(first);
    await update(sql`status = 'rejected'`);
    expect(await at()).not.toBe(first);
  });
});

describe('a salary sheet’s file', () => {
  it('is seen by the worker only until it is recorded', async () => {
    const seen = async (status: string) => {
      const id = newId();
      await asMigrator(
        (
          m,
        ) => m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                                    status, created_by)
          values (${id}, 1, 'salary_sheet', 'sheet-test', ${`1/salary_sheet/${id}.xlsx`}, 'a.xlsx',
                  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 1,
                  ${'a'.repeat(64)}, ${status}, ${SYSTEM_WORKERS_PRINCIPAL_ID})`,
      );
      const rows = await asPrincipal(worker([1]), ({ tx }) =>
        tx.execute(sql`select id from files where id = ${id}::uuid`),
      );
      return rows.length === 1;
    };
    expect(await seen('pending')).toBe(true);
    expect(await seen('rejected')).toBe(true);
    expect(await seen('ready')).toBe(false);
  });
});
