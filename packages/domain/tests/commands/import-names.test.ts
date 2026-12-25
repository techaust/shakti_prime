import { type ImportJobDto, type ImportRowDto, type Principal } from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createReadyImportFile,
  createTestPrincipal,
  testPhone,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { Command } from '../../src/command/define-command';
import { runCommand } from '../../src/command/run-command';
import { executeCommand } from '../../src/command/execute';
import { createLead } from '../../src/commands/crm/create-lead';
import { commitImportBatch, commitImportJob } from '../../src/commands/imports/commit-job';
import { createImportJob } from '../../src/commands/imports/create-job';
import { mapImportJob } from '../../src/commands/imports/map-job';
import { previewImportJob } from '../../src/commands/imports/preview-job';
import { rollbackImportJob } from '../../src/commands/imports/rollback-job';
import { matchKey } from '../../src/imports/leads';
import { parseImportFile } from '../../src/imports/parse';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { getImportReconciliation, listImportRows } from '../../src/queries/imports/import-queries';
import { toldOf } from '../as-read-press';
import { asShownNow } from '../shown-now';

// Names an import compares, on real Postgres: `matchKey()` in the code and `app.match_key()` in the
// database keep the same of every name, in any script; a name in Hindi script is put beside its
// twin as one in Roman letters is; and the look-up is made again when adding starts, so two people
// who checked the same new name do not both add it without a word.

afterAll(closeDb);
vi.setConfig({ testTimeout: 60_000 });

let exec: Principal;
let colleague: Principal;

beforeAll(async () => {
  exec = await createTestPrincipal('executive');
  colleague = await createTestPrincipal('executive');
});

function run<I extends z.ZodType, O extends z.ZodType>(
  principal: Principal,
  command: Command<I, O>,
  input: unknown,
): Promise<z.output<O>> {
  return asPrincipal(principal, async (context) =>
    runCommand(command, { context, audit, outbox }, await asShownNow(command, input)),
  );
}

/** Six letters no earlier run used, in Roman and in Devanagari, for names of this run alone. */
const LETTERS = Array.from({ length: 6 }, () => Math.floor(Math.random() * 20));
const roman = LETTERS.map((n) => String.fromCharCode(97 + n)).join('');
const hindi = LETTERS.map((n) => String.fromCharCode(0x0915 + n)).join('');

/** What a name is compared as; the names after the first are the same name typed another way. */
const NAMES: readonly { same: string; names: readonly string[] }[] = [
  { same: 'ramlal', names: ['Ram Lal', ' RAMLAL ', 'Ram-Lal.', 'ram  lal', 'R\u200Bam Lal'] },
  { same: 'ramlal2', names: ['Ram Lal 2', 'RAM LAL (2)'] },
  { same: 'dsouza', names: ["D'Souza", 'D\u2019SOUZA', 'd souza'] },
  { same: '', names: ['', '  ', '-- . --', '\u0964', '\u20B9 /'] },
  // The letters, vowel signs and digits of Hindi script; the danda and the spaces drop out.
  { same: 'रामलालमीणा', names: ['रामलाल मीणा', ' रामलाल  मीणा। ', 'रामलाल-मीणा'] },
  // A digit is one digit in every script: Sector 5, whichever way it is typed.
  { same: 'राम12', names: ['राम १२', 'राम 12', 'राम \uFF11\uFF12'] },
  { same: 'सेक्टर5', names: ['सेक्टर ५', 'सेक्टर 5', 'सेक्टर-\u0665'] },
  { same: 'ward1234567890', names: ['Ward ੧੨੩੪੫੬੭੮੯੦', 'WARD \u{1D7CF}\u{1D7D0}\u{1D7D1}4567890'] },
  // Vowel signs tell names apart: Ram, Rama and Rami are three.
  { same: 'राम', names: ['राम'] },
  { same: 'रामा', names: ['रामा'] },
  { same: 'रमी', names: ['रमी'] },
  // Joined letters: the joiners a keyboard adds make no difference, the halant does.
  { same: 'क्षत्रिय', names: ['क्षत्रिय', 'क्\u200Dषत्रिय', 'क्\u200Cषत्रिय'] },
  { same: 'कषतरिय', names: ['कषतरिय'] },
  // A letter with its dot below, as one character and as two.
  { same: '\u091C\u093Cाकिर', names: ['\u095Bाकिर', '\u091C\u093Cाकिर'] },
  // Accents, joined and apart.
  { same: 'jos\u00E9', names: ['Jos\u00E9', 'JOSE\u0301', 'jose\u0301'] },
  { same: 'gurpreetਸਿੰਘ', names: ['Gurpreet ਸਿੰਘ', 'GURPREET-ਸਿੰਘ'] },
  { same: 'பாண்டியன்', names: ['பாண்டியன்'] },
  { same: 'محمد', names: ['محمد', ' محمد،'] },
  // Capitals whose small letter depends on where it stands.
  { same: '\u03BD\u03B9\u03BA\u03BF\u03C3', names: ['\u039D\u0399\u039A\u039F\u03A3'] },
  { same: 'i\u0307zmir', names: ['\u0130zmir'] },
];

describe('the name an import compares', () => {
  const listed = NAMES.flatMap(({ same, names }) => names.map((name) => ({ name, same })));

  it.each(listed)('is $same for "$name" in the code', ({ name, same }) => {
    expect(matchKey(name)).toBe(same);
  });

  it('is the same in the database, where a contact and a site keep it', async () => {
    const kept = await asMigrator(async (m) => {
      let answer: { name: string; contact: string; site: string }[] = [];
      await m
        .begin(async (tx) => {
          await tx`set local session_replication_role = replica`;
          await tx`
            insert into contacts (id, name, created_by)
            select gen_random_uuid(), x, ${exec.id} from unnest(${listed.map((l) => l.name)}::text[]) x`;
          await tx`
            insert into customer_sites (id, account_id, type, village, created_by)
            select gen_random_uuid(), gen_random_uuid(), 'borewell', x, ${exec.id}
              from unnest(${listed.map((l) => l.name)}::text[]) x`;
          answer = await tx<typeof answer>`
            select c.name, c.name_key as contact, s.village_key as site
              from contacts c join customer_sites s on s.village = c.name
             where c.created_by = ${exec.id} and s.created_by = ${exec.id}`;
          throw new Error('nothing is kept');
        })
        .catch((error: unknown) => {
          if (!(error instanceof Error) || error.message !== 'nothing is kept') throw error;
        });
      return answer;
    });
    const byName = new Map(kept.map((k) => [k.name, k]));
    for (const { name, same } of listed) {
      expect(byName.get(name), JSON.stringify(name)).toMatchObject({ contact: same, site: same });
    }
  });

  it('is the same on both sides for every character the database knows, between two letters', async () => {
    const rows = await asMigrator(
      (m) => m<{ c: number; k: string }[]>`
        select x as c, app.match_key('A' || chr(x) || 'b') as k from generate_series(1, 1114111) x
         where x not between 55296 and 57343 and unicode_assigned(chr(x))`,
    );
    expect(rows.length).toBeGreaterThan(250_000);
    const differ = rows.filter((r) => matchKey(`A${String.fromCodePoint(r.c)}b`) !== r.k);
    expect(differ.map((r) => r.c.toString(16))).toEqual([]);
  });
});

const PEOPLE = {
  columns: { contactName: 'Name', phone: 'Mobile', village: 'Village' },
  defaults: { pipelineKey: 'farmer_pumps', accountType: 'farm', siteType: 'borewell' },
};

/** A file checked by one person: its job, ready to add. */
async function checked(
  principal: Principal,
  kind: Kind,
  lines: readonly string[],
  entityId = 1,
): Promise<ImportJobDto> {
  const header = kind === 'vendors' ? 'Supplier' : 'Name,Mobile,Village';
  const parsed = await parseImportFile(
    new TextEncoder().encode(`${[header, ...lines].join('\n')}\n`),
  );
  const fileId = await createReadyImportFile(entityId, principal.id, { name: 'names.csv' });
  const job = await run(principal, createImportJob, {
    entityId,
    kind,
    fileId,
    format: parsed.format,
    columns: parsed.columns,
    rows: parsed.rows,
  });
  const mapping =
    kind === 'vendors'
      ? { columns: { vendorName: 'Supplier' } }
      : kind === 'leads'
        ? PEOPLE
        : { ...PEOPLE, defaults: { accountType: 'farm', siteType: 'borewell' } };
  const ref = { entityId, jobId: job.id };
  await run(principal, mapImportJob, { ...ref, mapping });
  return run(principal, previewImportJob, ref);
}

/** Presses Add, and adds the rows to the end when the job lets it. */
async function add(principal: Principal, job: ImportJobDto): Promise<ImportJobDto> {
  const ref = { entityId: job.entityId, jobId: job.id };
  let current = await run(principal, commitImportJob, ref);
  while (current.state === 'committing') current = await run(principal, commitImportBatch, ref);
  return current;
}

const rowsOf = async (job: ImportJobDto) =>
  (
    await asPrincipal(exec, (ctx) =>
      listImportRows(ctx, { entityId: job.entityId, jobId: job.id, limit: 50 }),
    )
  ).rows;
const matchesOf = (row: ImportRowDto | undefined) =>
  row?.dedupe?.vendors ?? row?.dedupe?.existing.map((m) => m.accountId) ?? [];
const countsOf = (job: ImportJobDto) =>
  asPrincipal(exec, (ctx) => getImportReconciliation(ctx, { entityId: 1, jobId: job.id }));

describe('a name in Hindi script', () => {
  it('puts a customer of its name and village beside the row', async () => {
    const known = await run(exec, createLead, {
      entityId: 1,
      pipelineKey: 'farmer_pumps',
      contact: { name: `रामलाल मीणा ${hindi}`, phone: testPhone() },
      account: { type: 'farm' },
      site: { type: 'borewell', village: `नोहर ${hindi}` },
    });
    const job = await checked(exec, 'leads', [
      `रामलाल-मीणा ${hindi},${testPhone()},नोहर  ${hindi}।`,
      // Another vowel sign, another person.
      `रामलीला मीणा ${hindi},${testPhone()},नोहर ${hindi}`,
    ]);
    expect((await rowsOf(job)).map((r) => r.dedupe)).toEqual([
      {
        inFileRowNo: null,
        existing: [
          {
            accountId: known.account.id,
            contactId: known.contact?.id,
            matchedBy: 'name_village',
          },
        ],
      },
      null,
    ]);
  });

  it('puts a vendor, and a second row, of its name beside the row', async () => {
    const name = `श्री बालाजी पंप ${hindi}`;
    const first = await add(exec, await checked(exec, 'vendors', [name]));
    const vendor = (await rowsOf(first))[0]?.createdId;
    const job = await checked(exec, 'vendors', [
      `श्री  बालाजी पंप ${hindi}।`,
      `दूसरा पंप ${hindi}`,
      `दूसरा-पंप ${hindi}`,
    ]);
    expect((await rowsOf(job)).map((r) => r.dedupe)).toEqual([
      { inFileRowNo: null, existing: [], vendors: [vendor] },
      { inFileRowNo: null, existing: [], sameNameRowNo: 3 },
      { inFileRowNo: null, existing: [], sameNameRowNo: 2 },
    ]);
  });
});

describe('two people who add the same new name', () => {
  const files = {
    leads: () => `Twin Farmer ${roman} lead,${testPhone()},Twin Village ${roman}`,
    accounts: () => `Twin Farmer ${roman} customer,${testPhone()},Twin Village ${roman}`,
    vendors: () => `Twin Pumps ${roman}`,
  } as const;

  it.each(Object.keys(files) as (keyof typeof files)[])(
    'sends the second %s file back to its check with the twin shown, and adds it when they go on',
    async (kind) => {
      const other =
        kind === 'vendors'
          ? `Lone Pumps ${roman}`
          : `Lone ${roman} ${kind},${testPhone()},Elsewhere`;
      // Both checked while neither name was there.
      const mine = await checked(exec, kind, [files[kind]()]);
      const theirs = await checked(colleague, kind, [other, files[kind]()]);
      expect((await countsOf(theirs)).suggested).toBe(0);
      expect((await add(exec, mine)).state).toBe('committed');

      const back = await add(colleague, theirs);
      expect(back).toMatchObject({ state: 'previewed', validRows: 2, committedRows: 0 });
      expect(await countsOf(theirs)).toMatchObject({ waiting: 2, created: 0, suggested: 1 });
      const dedupe = (await rowsOf(theirs)).map((r) => r.dedupe);
      expect(dedupe[0]).toBeNull();
      expect((dedupe[1]?.vendors ?? dedupe[1]?.existing)?.length).toBe(1);

      // They have seen it now: pressing Add again adds both.
      const done = await add(colleague, theirs);
      expect(done).toMatchObject({ state: 'committed', committedRows: 2 });
    },
  );

  it('adds a customer file’s row to the customer who has its number by then', async () => {
    const phone = testPhone();
    const mine = await checked(exec, 'accounts', [
      `First ${roman},${phone},Phone Village ${roman}`,
    ]);
    const theirs = await checked(colleague, 'accounts', [
      `Second ${roman},${phone},Phone Village ${roman}`,
    ]);
    const made = (await rowsOf(await add(exec, mine)))[0]?.createdId;
    expect(await add(colleague, theirs)).toMatchObject({ state: 'previewed' });
    expect((await rowsOf(theirs))[0]?.dedupe).toMatchObject({ linkedTo: made });
    const done = await add(colleague, theirs);
    expect(done).toMatchObject({ state: 'committed' });
    expect((await rowsOf(done))[0]).toMatchObject({ createdType: 'account_link', createdId: made });
  });
});

type Kind = 'leads' | 'accounts' | 'vendors';
interface Twins {
  kinds: [Kind, Kind];
  /** The company each file is added in; the first by default. */
  companies?: [number, number];
  /** The row of each file. */
  lines: (word: string) => string[];
}

/** What two people type at once: the same person, or the same firm, in two files. */
const TWINS = {
  'leads of one name and village': {
    kinds: ['leads', 'leads'],
    lines: (n: string) => [0, 1].map(() => `Atonce ${n},${testPhone()},Atonce Village ${n}`),
  },
  'leads of one mobile number': {
    kinds: ['leads', 'leads'],
    lines: (n: string) => {
      const phone = testPhone();
      return [`Mine ${n},${phone},North ${n}`, `Theirs ${n},${phone},South ${n}`];
    },
  },
  'customers of one name and village': {
    kinds: ['accounts', 'accounts'],
    lines: (n: string) => [0, 1].map(() => `Together ${n},${testPhone()},Together Village ${n}`),
  },
  'customers of one mobile number': {
    kinds: ['accounts', 'accounts'],
    lines: (n: string) => {
      const phone = testPhone();
      return [`Ours ${n},${phone},East ${n}`, `Yours ${n},${phone},West ${n}`];
    },
  },
  'a lead and a customer of one name and village': {
    kinds: ['leads', 'accounts'],
    lines: (n: string) => [0, 1].map(() => `Mixed ${n},${testPhone()},Mixed Village ${n}`),
  },
  'vendors of one name, from two companies': {
    kinds: ['vendors', 'vendors'],
    companies: [1, 2],
    lines: (n: string) => [`Group Pumps ${n}`, `GROUP-PUMPS ${n}.`],
  },
  'vendors of one name': {
    kinds: ['vendors', 'vendors'],
    lines: (n: string) => [`Atonce Pumps ${n}`, `ATONCE-PUMPS ${n}.`],
  },
} satisfies Record<string, Twins>;

/*
 * The same name in two files whose batches run at once, as the review found it: two records in each
 * of its 25 rounds. The look for a twin is made again as each batch goes in, under a lock one job
 * at a time holds, so in every round one file adds its row and the other is shown it.
 */
describe('two people who press Add at the same moment', () => {
  const ROUNDS = 25;
  const word = (round: number) => `${roman}${String.fromCharCode(97 + round)}`;

  it.each(Object.keys(TWINS) as (keyof typeof TWINS)[])(
    `add one record of two %s, ${String(ROUNDS)} times in ${String(ROUNDS)}`,
    async (name) => {
      const { kinds, lines, companies = [1, 1] }: Twins = TWINS[name];
      const outcomes: unknown[] = [];
      for (let round = 0; round < ROUNDS; round += 1) {
        const [mine = '', theirs = ''] = lines(word(round));
        // Both checked, and nothing found, before either adds.
        const first = await checked(exec, kinds[0], [mine], companies[0]);
        const second = await checked(colleague, kinds[1], [theirs], companies[1]);
        // Each on a connection of its own.
        const ends = await Promise.all([add(exec, first), add(colleague, second)]);
        const waiting = ends.filter((job) => job.state === 'previewed');
        const [shown] = waiting[0] === undefined ? [] : await rowsOf(waiting[0]);
        outcomes.push({
          added: ends.reduce((sum, job) => sum + job.committedRows, 0),
          states: ends.map((job) => job.state).sort(),
          shown: matchesOf(shown).length,
        });
      }
      expect(outcomes).toEqual(
        Array.from({ length: ROUNDS }, () => ({
          added: 1,
          states: ['committed', 'previewed'],
          shown: 1,
        })),
      );
    },
    240_000,
  );
});

describe('a file added while another goes in', () => {
  const BATCH = 2;
  const one = (principal: Principal, job: ImportJobDto) =>
    run(principal, commitImportBatch, { entityId: 1, jobId: job.id, batchSize: BATCH });

  /** Two files checked and started; the second names a vendor of the first's second batch. */
  async function started(word: string) {
    const mine = await checked(exec, 'vendors', [
      `First ${word}`,
      `Second ${word}`,
      `Shared ${word}`,
      `Last ${word}`,
    ]);
    const theirs = await checked(colleague, 'vendors', [
      `Own ${word}`,
      `Other ${word}`,
      `Shared-${word}`,
      `Own ${word}`,
      `More ${word}`,
    ]);
    for (const [who, job] of [
      [exec, mine],
      [colleague, theirs],
    ] as const) {
      expect(await run(who, commitImportJob, { entityId: 1, jobId: job.id })).toMatchObject({
        state: 'committing',
      });
    }
    return { mine, theirs };
  }

  it('adds the rest, and shows the row whose twin went in meanwhile', async () => {
    const { mine, theirs } = await started(`${roman} meanwhile`);
    expect(await one(colleague, theirs)).toMatchObject({ committedRows: 2 });
    await one(exec, mine);
    await one(exec, mine);
    let job = await one(colleague, theirs);
    // The row held back does not stop the ones after it; one name twice in the file, which the
    // check showed, is no news.
    expect(job).toMatchObject({ state: 'committing', committedRows: 3 });
    while (job.state === 'committing') job = await one(colleague, theirs);
    expect(job).toMatchObject({ state: 'previewed', validRows: 5, committedRows: 4 });
    const shared = (await rowsOf(mine))[2]?.createdId;
    const rows = await rowsOf(theirs);
    expect(rows.map((r) => r.state)).toEqual([
      'committed',
      'committed',
      'valid',
      'committed',
      'committed',
    ]);
    expect(matchesOf(rows[2])).toEqual([shared]);
    expect(await countsOf(theirs)).toMatchObject({ created: 4, waiting: 1, suggested: 1 });

    // The page offers the one row that waits, not the four added before: a press that read another
    // number is told so.
    const told = await toldOf(
      executeCommand(colleague, {}, commitImportJob, {
        entityId: 1,
        jobId: theirs.id,
        seen: { readyRows: 5, mapping: job.mapping, suggested: 1 },
      }),
    );
    expect(told).toMatchObject({ changed: ['readyRows'], now: { readyRows: 1 } });

    // They have seen it now: Add adds it, once.
    const done = await add(colleague, theirs);
    expect(done).toMatchObject({ state: 'committed', committedRows: 5 });
    expect(await countsOf(theirs)).toMatchObject({ created: 5, waiting: 0, suggested: 0 });
  });

  it('can be undone while a row waits, and its columns are not matched again', async () => {
    const { mine, theirs } = await started(`${roman} undone`);
    await add(exec, mine);
    const back = await add(colleague, theirs);
    expect(back).toMatchObject({ state: 'previewed', committedRows: 4 });
    const ref = { entityId: 1, jobId: theirs.id };
    await expect(
      run(colleague, mapImportJob, { ...ref, mapping: { columns: { vendorName: 'Supplier' } } }),
    ).rejects.toMatchObject({ details: { reason: 'import_job_state' } });
    // Checked again by hand, the rows added stay as they are.
    expect(await run(colleague, previewImportJob, ref)).toMatchObject({
      state: 'previewed',
      validRows: 5,
      committedRows: 4,
    });
    expect(await run(colleague, rollbackImportJob, ref)).toMatchObject({ state: 'rolled_back' });
    expect(await countsOf(theirs)).toMatchObject({ undone: 4, kept: 0, waiting: 1, created: 0 });
  });

  it('cannot be undone, as before, when nothing of it was added', async () => {
    const job = await checked(exec, 'vendors', [`Nothing ${roman}`]);
    await expect(
      run(exec, rollbackImportJob, { entityId: 1, jobId: job.id }),
    ).rejects.toMatchObject({ details: { reason: 'import_job_state' } });
  });
});
