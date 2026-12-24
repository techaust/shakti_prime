// The G4 measures themselves (docs/runs/phase4/g4-phase4-exit.md point 6; results in
// docs/04-architecture-appendix/field.md under "Measured (G4)"), run by `g4.ts`. Each makes the
// records it needs on the local database, times only, and removes what it made.
import { chromium } from '@playwright/test';
import {
  formatFieldStatus,
  newId,
  SyncPullResponse,
  SyncPushResponse,
  type SyncCommand,
  type SyncCommandResult,
} from '@shakti/contracts';
import { asMigrator, createTestUser } from '@shakti/db/testing';
import {
  classifyPictures,
  createAiProvider,
  executeQuery,
  fakeModelTransport,
  fakeReply,
  memoryKeyValue,
  memoryLogger,
  readFieldAlertCounts,
  SYNC_OVERLAP_MS,
  WORKSHOP_DEFAULTS,
} from '@shakti/domain';
import { performance } from 'node:perf_hooks';
import { gzipSync } from 'node:zlib';
import { E2E_PASSWORD, emailFor } from '../../e2e/support/users';
import { percentiles, type Percentiles } from '../../scripts/measures/stats';
import { renderMaskedPages } from '../../src/workers/files/pdf-pages';
import { systemWorkersPrincipal } from '../../src/workers/events/system-principal';
import { vaultMasker } from '../../src/workers/ocr/vault-masker';
import { fieldFixture, type FieldFixture, type FieldJob } from '../support/field-fixture';
import {
  FIELD_APP_VERSION,
  FIELD_PUSH_BATCH,
  fieldKeys,
  signInPhone,
  type SignedInPhone,
} from '../support/field-phone';
import { AADHAAR_SPACED, pdfOf } from '../support/pdf-fixtures';
import { newContext, signIn } from './browser';
import { seedCompanyVolumes, removeVolumes } from './field-volumes';

/** NFR-01: every list and read a slice adds answers within 300 ms p95 (PRD). */
export const READ_TARGET_MS = 300;

/** The company every measure works in. */
const E = 1;
const DAY_MS = 86_400_000;

/** The fixture prefixes the measures write under, one each, apart from the suites' own. */
const PREFIX = {
  pull: '01990000-0000-7000-8000-0000d1',
  push: '01990000-0000-7000-8000-0000d2',
  board: '01990000-0000-7000-8000-0000d3',
} as const;

/** The field app's key pair, set for the server this process starts, signed for its address. */
export async function fieldKeysForServer(): Promise<Awaited<ReturnType<typeof fieldKeys>>> {
  const issuer = process.env.BETTER_AUTH_URL ?? 'http://localhost:3000';
  const field = await fieldKeys(issuer);
  process.env.MOBILE_JWT_PRIVATE_KEY = field.env.MOBILE_JWT_PRIVATE_KEY;
  process.env.MOBILE_JWT_PUBLIC_KEY = field.env.MOBILE_JWT_PUBLIC_KEY;
  return field;
}

function phoneHeaders(token: string, extra: Record<string, string> = {}): Record<string, string> {
  return {
    authorization: `Bearer ${token}`,
    'x-app-version': FIELD_APP_VERSION,
    'x-forwarded-for': `10.251.${String(Math.floor(Math.random() * 250))}.9`,
    ...extra,
  };
}

interface PullRun {
  pages: number;
  changes: number;
  rawBytes: number;
  gzipBytes: number;
  /** Each page's answer time, in ms. */
  pageMs: number[];
  totalMs: number;
  cursor: string;
}

/** Pulls from `since` until nothing is left, timing each page as the phone waits for it. */
async function pullAll(baseUrl: string, token: string, since?: string): Promise<PullRun> {
  const run: PullRun = {
    pages: 0,
    changes: 0,
    rawBytes: 0,
    gzipBytes: 0,
    pageMs: [],
    totalMs: 0,
    cursor: since ?? '',
  };
  let cursor = since;
  const started = performance.now();
  for (let page = 0; page < 1_000; page += 1) {
    const url = new URL('/api/v1/sync/pull', baseUrl);
    url.searchParams.set('limit', String(WORKSHOP_DEFAULTS.field.syncPageLimit));
    if (cursor !== undefined) url.searchParams.set('since', cursor);
    const at = performance.now();
    const answer = await fetch(url, {
      headers: phoneHeaders(token, {
        'x-field-status': formatFieldStatus({ photos: 0, oldestPhotoMinutes: null, commands: 0 }),
      }),
    });
    const text = await answer.text();
    run.pageMs.push(performance.now() - at);
    if (answer.status !== 200) throw new Error(`pull answered ${String(answer.status)}: ${text}`);
    const parsed = SyncPullResponse.parse(JSON.parse(text));
    run.pages += 1;
    run.changes += parsed.changes.length;
    run.rawBytes += Buffer.byteLength(text);
    run.gzipBytes += gzipSync(text).length;
    cursor = parsed.nextCursor;
    if (!parsed.hasMore) {
      run.totalMs = performance.now() - started;
      run.cursor = cursor;
      return run;
    }
  }
  throw new Error('the pull never finished');
}

export interface PullResult {
  rounds: number;
  /** What the working set holds, by collection, as the first full pull answered it. */
  collections: Record<string, number>;
  full: { pages: number; changes: number; rawBytes: number; gzipBytes: number };
  fullMs: Percentiles;
  fullPageMs: Percentiles;
  incremental: { pages: number; changes: number; rawBytes: number; gzipBytes: number };
  incrementalMs: Percentiles;
  company: { projects: number };
}

/**
 * `pull`: an engineer's working set in a company of 20,000 projects, pulled in full and as an
 * hour's changes, `rounds` times each, through the real route on the server measured.
 */
export async function measurePull(options: {
  baseUrl: string;
  rounds: number;
  field: Awaited<ReturnType<typeof fieldKeys>>;
}): Promise<PullResult> {
  const fx = await fieldFixture(PREFIX.pull, E);
  try {
    await seedCompanyVolumes(fx.office.id);
    const { phone, jobs, slots, surveys } = await workingSet(fx, options.field);
    const madeAt = Date.now();
    const first = await pullAll(options.baseUrl, phone.token);
    const collections = await collectionsOf(options.baseUrl, phone.token);
    const fullMs: number[] = [];
    const fullPageMs: number[] = [];
    for (let round = 0; round < options.rounds; round += 1) {
      const run = await pullAll(options.baseUrl, phone.token);
      fullMs.push(run.totalMs);
      fullPageMs.push(...run.pageMs);
    }
    // A round reads again what changed in the SYNC_OVERLAP_MS before the last round's start, so the
    // phone's last pull before the hour's work starts that long after the set was made; otherwise
    // the whole new set would count as changed.
    const settle = madeAt + SYNC_OVERLAP_MS + 30_000 - Date.now();
    if (settle > 0) {
      console.error(`waiting ${String(Math.ceil(settle / 1_000))} s past the pull's overlap`);
      await new Promise((r) => setTimeout(r, settle));
    }
    const since = (await pullAll(options.baseUrl, phone.token, first.cursor)).cursor;
    // An hour's work at the office since the phone's last pull: six visits moved, two steps done,
    // a survey's answer changed.
    await new Promise((r) => setTimeout(r, 1_100));
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update schedule_slots set starts_at = starts_at + interval '1 hour',
                   ends_at = ends_at + interval '1 hour', updated_at = now()
                 where id = any (${slots.slice(0, 6)}::uuid[])`;
        const steps = jobs.slice(0, 2).map((j) => j.steps.install ?? '');
        await tx`update project_milestones set state = 'done', done_at = now(), done_by = ${fx.office.id}
                 where id = any (${steps}::uuid[])`;
        await tx`update surveys set answers_json = '{"drive": "solar"}'::jsonb, updated_at = now()
                 where id = ${surveys[0] ?? ''}`;
      }),
    );
    let incremental: PullRun | undefined;
    const incrementalMs: number[] = [];
    for (let round = 0; round < options.rounds; round += 1) {
      const run = await pullAll(options.baseUrl, phone.token, since);
      incremental ??= run;
      incrementalMs.push(run.totalMs);
    }
    const [company] = await asMigrator(
      (m) =>
        m<
          { projects: number }[]
        >`select count(*)::int as projects from projects where entity_id = ${E}`,
    );
    return {
      rounds: options.rounds,
      collections,
      full: pick(first),
      fullMs: percentiles(fullMs),
      fullPageMs: percentiles(fullPageMs),
      incremental: pick(incremental ?? first),
      incrementalMs: percentiles(incrementalMs),
      company: { projects: company?.projects ?? 0 },
    };
  } finally {
    await fx.remove();
    await removeVolumes();
  }
}

/**
 * `pull` on a hosted site (the owner's go-ahead): the working set of the phone whose bearer is
 * given, as it stands there, pulled in full and since the first pull's cursor; nothing is written.
 */
export async function measurePullAsIs(options: {
  baseUrl: string;
  rounds: number;
  token: string;
}): Promise<Omit<PullResult, 'company' | 'collections'>> {
  const first = await pullAll(options.baseUrl, options.token);
  const fullMs: number[] = [];
  const fullPageMs: number[] = [];
  const incrementalMs: number[] = [];
  let incremental: PullRun | undefined;
  for (let round = 0; round < options.rounds; round += 1) {
    const run = await pullAll(options.baseUrl, options.token);
    fullMs.push(run.totalMs);
    fullPageMs.push(...run.pageMs);
    const since = await pullAll(options.baseUrl, options.token, first.cursor);
    incremental ??= since;
    incrementalMs.push(since.totalMs);
  }
  return {
    rounds: options.rounds,
    full: pick(first),
    fullMs: percentiles(fullMs),
    fullPageMs: percentiles(fullPageMs),
    incremental: pick(incremental ?? first),
    incrementalMs: percentiles(incrementalMs),
  };
}

const pick = (run: PullRun) => ({
  pages: run.pages,
  changes: run.changes,
  rawBytes: run.rawBytes,
  gzipBytes: run.gzipBytes,
});

/** The collections a full pull answers, and how many records of each. */
async function collectionsOf(baseUrl: string, token: string): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  let cursor: string | undefined;
  for (let page = 0; page < 1_000; page += 1) {
    const url = new URL('/api/v1/sync/pull', baseUrl);
    url.searchParams.set('limit', String(WORKSHOP_DEFAULTS.field.syncPageLimit));
    if (cursor !== undefined) url.searchParams.set('since', cursor);
    const answer = await fetch(url, { headers: phoneHeaders(token) });
    const parsed = SyncPullResponse.parse(await answer.json());
    for (const change of parsed.changes) {
      counts[change.collection] = (counts[change.collection] ?? 0) + 1;
    }
    cursor = parsed.nextCursor;
    if (!parsed.hasMore) return counts;
  }
  throw new Error('the pull never finished');
}

/**
 * The engineer's working set: 12 live projects and 3 finished within `finishedProjectDays`, each
 * with five steps and a survey, two confirmed visits a day over 14 days, the company's checklist,
 * and four deliveries on the road; the engineer's phone signed in.
 */
async function workingSet(
  fx: FieldFixture,
  field: Awaited<ReturnType<typeof fieldKeys>>,
): Promise<{ phone: SignedInPhone; jobs: FieldJob[]; slots: string[]; surveys: string[] }> {
  const engineer = await fx.person('field_engineer', 'G4 measure engineer');
  const steps = ['survey', 'dispatch', 'install', 'commission', fx.qcStep];
  const jobs: FieldJob[] = [];
  for (let i = 0; i < 15; i += 1) {
    jobs.push(await fx.job({ assignees: [engineer.userId], steps }));
  }
  const finished = jobs.slice(12).map((j) => j.id);
  // A made-up finish, outside the project's own commands, so the projects guard is set aside.
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`update projects set state = 'completed', state_changed_at = now() - interval '2 days'
                where id = any (${finished}::uuid[])`;
    }),
  );
  const slots: string[] = [];
  for (let day = -7; day < 7; day += 1) {
    for (const [n, hour] of [10, 14].entries()) {
      const job = jobs[(day + 7 + n * 5) % 12] ?? jobs[0];
      if (job === undefined) throw new Error('no job');
      slots.push(await fx.visit(job, 'survey', engineer.userId, 'confirmed', day * 24 + hour));
    }
  }
  const surveys: string[] = [];
  for (const job of jobs.slice(0, 12)) surveys.push(await fx.survey(job, engineer.userId));
  await fx.checklist(1);
  for (const job of jobs.slice(0, 4)) await fx.inTransit(job);
  const phone = await signInPhone(
    field,
    { userId: engineer.userId, roleKey: 'field_engineer', entityIds: [E] },
    process.env.BETTER_AUTH_URL ?? 'http://localhost:3000',
  );
  return { phone, jobs, slots, surveys };
}

export interface PushResult {
  rounds: number;
  commands: number;
  batchMs: Percentiles;
  wholeMs: Percentiles;
  /** Every answer by status, over every round: all `applied` when nothing was lost or refused. */
  answers: Record<string, number>;
}

/**
 * `push`: 500 commands (each a step marked done, as F2's FLD-02 case pushes them) in batches of
 * 100, `rounds` times on fresh projects, through the real route on the server measured.
 */
export async function measurePush(options: {
  baseUrl: string;
  rounds: number;
  field: Awaited<ReturnType<typeof fieldKeys>>;
}): Promise<PushResult> {
  const fx = await fieldFixture(PREFIX.push, E);
  const batchMs: number[] = [];
  const wholeMs: number[] = [];
  const answers: Record<string, number> = {};
  const PROJECTS = 20;
  const STEPS = 25;
  try {
    const engineer = await fx.person('field_engineer', 'G4 push engineer');
    const phone = await signInPhone(
      options.field,
      { userId: engineer.userId, roleKey: 'field_engineer', entityIds: [E] },
      process.env.BETTER_AUTH_URL ?? 'http://localhost:3000',
    );
    const keys = Array.from({ length: STEPS }, (_, s) => `m_${String(s + 1)}`);
    for (let round = 0; round < options.rounds; round += 1) {
      const commands: SyncCommand[] = [];
      const start = Date.now() - WORKSHOP_DEFAULTS.field.offlineDays * DAY_MS;
      for (let p = 0; p < PROJECTS; p += 1) {
        const job = await fx.job({ assignees: [engineer.userId], steps: keys });
        for (const [s, key] of keys.entries()) {
          commands.push({
            id: job.steps[key] ?? '',
            name: 'projects.milestone.complete',
            input: { entityId: E, projectId: job.id, milestoneKey: key },
            idempotencyKey: newId(),
            clientTime: new Date(start + (p * STEPS + s) * 60_000).toISOString(),
          });
        }
      }
      const started = performance.now();
      for (let at = 0; at < commands.length; at += FIELD_PUSH_BATCH) {
        const batch = commands.slice(at, at + FIELD_PUSH_BATCH);
        const sent = performance.now();
        const answer = await fetch(new URL('/api/v1/sync/push', options.baseUrl), {
          method: 'POST',
          headers: phoneHeaders(phone.token, {
            'content-type': 'application/json',
            'idempotency-key': newId(),
          }),
          body: JSON.stringify({ commands: batch }),
        });
        const text = await answer.text();
        batchMs.push(performance.now() - sent);
        if (answer.status !== 200)
          throw new Error(`push answered ${String(answer.status)}: ${text}`);
        for (const r of SyncPushResponse.parse(JSON.parse(text)).results) {
          const word = said(r);
          answers[word] = (answers[word] ?? 0) + 1;
        }
      }
      wholeMs.push(performance.now() - started);
    }
    return {
      rounds: options.rounds,
      commands: PROJECTS * STEPS,
      batchMs: percentiles(batchMs),
      wholeMs: percentiles(wholeMs),
      answers,
    };
  } finally {
    await fx.remove();
  }
}

const said = (r: SyncCommandResult): string =>
  r.status === 'conflict'
    ? `conflict:${r.reason}`
    : r.status === 'rejected'
      ? `rejected:${r.error.reason ?? r.error.code}`
      : r.status;

/** The board's week: a Monday far from any journey's own days. */
export const BOARD_WEEK = '2099-03-02';

export interface BoardResult {
  rounds: number;
  engineers: number;
  visits: number;
  ttfbMs: Percentiles;
  visibleMs: Percentiles;
  /** The page's JavaScript as the browser loaded it on the first round, raw and gzip. */
  script: { files: number; rawBytes: number; gzipBytes: number };
}

/**
 * `board`: `/projects/schedule`'s week at 30 engineers × 7 days × 6 visits, as the journeys'
 * Project Manager of company 1 opens it in headless Chromium (`pnpm --filter web e2e:seed` first):
 * the page's time to its first byte, the board's last engineer visible, and its JavaScript.
 */
export async function measureBoard(options: {
  baseUrl: string;
  rounds: number;
  person?: { email: string; password: string } | undefined;
}): Promise<BoardResult> {
  const ENGINEERS = 30;
  const local = options.person === undefined;
  const fx = local ? await fieldFixture(PREFIX.board, E) : undefined;
  const engineers: string[] = [];
  let visits = 0;
  try {
    if (fx !== undefined) {
      for (let i = 0; i < ENGINEERS; i += 1) {
        const user = await createTestUser([{ entityId: E, roleKey: 'field_engineer' }], {
          name: `G4 board engineer ${String(i + 1).padStart(2, '0')}`,
        });
        engineers.push(user.id);
      }
      const jobs: FieldJob[] = [];
      for (let p = 0; p < 60; p += 1) {
        jobs.push(await fx.job({ assignees: [], steps: ['install'] }));
      }
      const rows = await asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`set local session_replication_role = replica`;
          return tx<{ n: number }[]>`
            with eng as (select e, row_number() over () - 1 as n
                           from unnest(${engineers}::uuid[]) e),
                 job as (select x.project, x.step, x.n - 1 as n
                           from unnest(${jobs.map((j) => j.id)}::uuid[],
                                       ${jobs.map((j) => j.steps.install ?? '')}::uuid[])
                                with ordinality as x(project, step, n))
            insert into schedule_slots (id, entity_id, project_id, milestone_id, engineer_id,
                                        starts_at, ends_at, travel_min, state, proposed_by,
                                        confirmed_at, confirmed_by, created_by)
            select app.uuid_v7(), ${E}, job.project, job.step, eng.e, t.starts_at,
                   t.starts_at + interval '1 hour', 20, 'confirmed', ${fx.office.id}, now(),
                   ${fx.office.id}, ${fx.office.id}
              from eng
              cross join generate_series(0, 6) d
              cross join generate_series(0, 5) v
              cross join lateral (select (${BOARD_WEEK}::date + d)::timestamp at time zone 'Asia/Kolkata'
                                         + interval '9 hours 30 minutes' + v * interval '80 minutes'
                                         as starts_at) t
              join job on job.n = (eng.n * 7 + d * 6 + v) % 60
            returning 1 as n`;
        }),
      );
      visits = rows.length;
      await asMigrator((m) => m.unsafe('analyze schedule_slots'));
    }
    const person = options.person ?? {
      email: emailFor('projectManager'),
      password: E2E_PASSWORD,
    };
    const browser = await chromium.launch();
    const ttfb: number[] = [];
    const visible: number[] = [];
    const script = { files: 0, rawBytes: 0, gzipBytes: 0 };
    try {
      const context = await newContext(browser, options.baseUrl);
      const page = await context.newPage();
      await signIn(page, person);
      const url = `/projects/schedule?company=${String(E)}&tab=board&day=${BOARD_WEEK}&range=week&view=engineer`;
      const last = local ? `G4 board engineer ${String(ENGINEERS)}` : undefined;
      for (let round = 0; round < options.rounds; round += 1) {
        const scripts: Promise<void>[] = [];
        if (round === 0) {
          page.on('response', (response) => {
            if (response.request().resourceType() !== 'script') return;
            scripts.push(
              response.body().then(
                (body) => {
                  script.files += 1;
                  script.rawBytes += body.length;
                  script.gzipBytes += gzipSync(body).length;
                },
                () => undefined,
              ),
            );
          });
        }
        const started = performance.now();
        const response = await page.goto(url, { waitUntil: 'commit' });
        if (response === null) throw new Error('the board did not answer');
        const timing = response.request().timing();
        ttfb.push(timing.responseStart);
        // The board draws its rows twice, a grid and a list for small screens, one of them hidden.
        await (
          last === undefined
            ? page.getByRole('heading', { name: 'Visit schedule', level: 1 })
            : page.getByText(last, { exact: true }).filter({ visible: true }).first()
        ).waitFor({ state: 'visible' });
        visible.push(performance.now() - started);
        if (round === 0) {
          await page.waitForLoadState('networkidle');
          await Promise.all(scripts);
          page.removeAllListeners('response');
        }
      }
      await context.close();
    } finally {
      await browser.close();
    }
    return {
      rounds: options.rounds,
      engineers: engineers.length,
      visits,
      ttfbMs: percentiles(ttfb),
      visibleMs: percentiles(visible),
      script,
    };
  } finally {
    if (fx !== undefined) {
      await fx.remove();
      // The made-up engineers leave the company, so no board or journey shows them again.
      await asMigrator(
        (m) => m`delete from user_entity_roles where user_id = any (${engineers}::uuid[])`,
      );
    }
  }
}

export interface DocumentResult {
  rounds: number;
  /** Whether the real masking step ran (`OCR_LANG_PATH` set) or none could. */
  ocr: boolean;
  photo: { maskMs: Percentiles; outcome: string[] };
  pdf: { pages: number; renderMs: Percentiles; maskMsPerPage: Percentiles; outcome: string[] };
  /** J7's classification with the stand-in model: the path's own time, not the model's. */
  classifyStandInMs: Percentiles;
}

/**
 * `document`: a customer document's masking through the real OCR step, a photo and a three-page
 * image-only PDF (each page drawn as the file checks draw it, then masked), timed per page; and
 * J7's classification of the masked pictures on the stand-in model, which only times the path:
 * the model's own time needs the AI key, which only the hosted site holds. In this process; no
 * server.
 */
export async function measureDocument(options: { rounds: number }): Promise<DocumentResult> {
  const ocr = (process.env.OCR_LANG_PATH ?? '') !== '';
  const photoMs: number[] = [];
  const photoOutcome: string[] = [];
  const renderMs: number[] = [];
  const pageMs: number[] = [];
  const pdfOutcome: string[] = [];
  const classifyMs: number[] = [];
  const masker = ocr ? await vaultMasker() : undefined;
  const [photo] = await renderMaskedPages(await pdfOf([`Aadhaar ${AADHAAR_SPACED}`]));
  if (photo === undefined) throw new Error('no photo drawn');
  const pdf = await pdfOf([
    `Aadhaar ${AADHAAR_SPACED}`,
    'Electricity bill for the connection at the site',
    'Bank passbook first page',
  ]);
  const provider = createAiProvider({
    claude: fakeModelTransport([fakeReply('{"kind":"identity_proof","confidence":0.95}')]),
    voyage: undefined,
    keyValue: memoryKeyValue(),
    logger: memoryLogger(),
    retries: 0,
  });
  for (let round = 0; round < options.rounds; round += 1) {
    const pictures: Uint8Array[] = [];
    if (masker !== undefined) {
      const at = performance.now();
      const masked = await masker.mask(Buffer.from(photo));
      photoMs.push(performance.now() - at);
      photoOutcome.push(masked.status);
      if (masked.status !== 'needs_review') pictures.push(masked.image);
    }
    const drawn = performance.now();
    const pages = await renderMaskedPages(pdf);
    renderMs.push((performance.now() - drawn) / Math.max(1, pages.length));
    for (const page of pages) {
      if (masker === undefined) {
        pictures.push(page);
        continue;
      }
      const at = performance.now();
      const masked = await masker.mask(Buffer.from(page));
      pageMs.push(performance.now() - at);
      pdfOutcome.push(masked.status);
      if (masked.status !== 'needs_review') pictures.push(masked.image);
    }
    const at = performance.now();
    await classifyPictures(
      provider,
      E,
      pictures.map((bytes) => ({ mediaType: 'image/jpeg' as const, bytes })),
    );
    classifyMs.push(performance.now() - at);
  }
  await masker?.close();
  return {
    rounds: options.rounds,
    ocr,
    photo: { maskMs: percentiles(photoMs), outcome: [...new Set(photoOutcome)] },
    pdf: {
      pages: 3,
      renderMs: percentiles(renderMs),
      maskMsPerPage: percentiles(pageMs),
      outcome: [...new Set(pdfOutcome)],
    },
    classifyStandInMs: percentiles(classifyMs),
  };
}

export interface AlertsResult {
  rounds: number;
  slots: number;
  callMs: Percentiles;
  /** `EXPLAIN (ANALYZE)` of the reminders' visit read, as the function's owner runs it. */
  visitsPlan: string[];
}

/**
 * `alerts`: `app.field_alert_counts()` at the company-sized set (a visit of each of 25,000
 * projects a month either side of today), timed as the workers principal calls it, with the plan
 * of its visit read. No server.
 */
export async function measureAlerts(options: { rounds: number }): Promise<AlertsResult> {
  const fx = await fieldFixture(PREFIX.pull, E);
  try {
    await seedCompanyVolumes(fx.office.id);
    const runAt = new Date(Date.now() - 60 * 60 * 1000);
    const callMs: number[] = [];
    for (let round = 0; round < options.rounds; round += 1) {
      const at = performance.now();
      // As the hourly jobs check calls it (`runPhase4Alerts`).
      await executeQuery(
        systemWorkersPrincipal(null),
        { entityIds: [], requestId: newId() },
        readFieldAlertCounts(runAt),
        { name: 'fieldAlertCounts' },
      );
      callMs.push(performance.now() - at);
    }
    // The function's visit read, as written in its migration, with the run's day put in.
    const plan = await asMigrator(
      (m) => m<{ 'QUERY PLAN': string }[]>`
        explain (analyze, buffers, costs off)
        with day as (select (((${runAt.toISOString()}::timestamptz at time zone 'Asia/Kolkata')::date + 1)::timestamp
                              at time zone 'Asia/Kolkata') as v_from)
        select e.entity_id, count(*)::integer as n
          from day,
               (select x.id as entity_id from public.entities x) e
          cross join lateral (
            select d.id, d.project_id, d.starts_at, d.state, d.updated_at
              from public.schedule_slots d
             where d.entity_id = e.entity_id
               and d.starts_at >= day.v_from and d.starts_at < day.v_from + interval '1 day') s
          join public.projects p on p.id = s.project_id and p.entity_id = e.entity_id
         where s.state = 'confirmed' and p.state = 'active'
           and s.updated_at <= ${runAt.toISOString()}::timestamptz
           and not exists (select 1 from public.whatsapp_milestone_sends ms
                            where ms.milestone = 'visit_reminder' and ms.subject_kind = 'project'
                              and ms.subject_id = s.project_id
                              and ms.occasion = app.visit_milestone_occasion('visit_reminder', s.id,
                                                                              s.starts_at))
         group by e.entity_id`,
    );
    const [slots] = await asMigrator(
      (m) => m<{ n: number }[]>`select count(*)::int as n from schedule_slots`,
    );
    return {
      rounds: options.rounds,
      slots: slots?.n ?? 0,
      callMs: percentiles(callMs),
      visitsPlan: plan.map((r) => r['QUERY PLAN']),
    };
  } finally {
    await fx.remove();
    await removeVolumes();
  }
}
