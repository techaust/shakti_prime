// The G4 measures (docs/runs/phase4/g4-phase4-exit.md point 6; results in
// docs/04-architecture-appendix/field.md under "Measured (G4)"). Each that needs a server runs
// against this machine's production build, started here with `next start` (run `pnpm build`, and
// for board `pnpm --filter web e2e:seed`, first), on made-up records it writes on the local
// database and removes:
//   pull      an engineer's working set (12 live projects, 3 finished, 14 days of visits, their
//             steps, surveys, the checklist, deliveries on the road) in a company of 20,000
//             projects: the full pull and an hour's changes, pages, bytes raw and gzip, and the
//             answer times (--rounds, 20)
//   push      500 commands in batches of 100 (FLD-02's case): each batch and the whole push
//             (--rounds, 3)
//   board     /projects/schedule's week at 30 engineers × 7 days × 6 visits: time to first byte,
//             the board visible in headless Chromium and the page's JavaScript (--rounds, 10)
//   document  a photo and a three-page PDF masked through the real OCR step (OCR_LANG_PATH), per
//             page, and J7's classification on the stand-in model (--rounds, 5); no server
//   alerts    app.field_alert_counts() at the company-sized set, with its visit read's plan
//             (--rounds, 10); no server
// A base address other than this machine's is refused without --hosted-run-approved: a run on
// the hosted site is the owner's go-ahead, never part of a slice. There, pull reads the working set of
// the phone whose bearer G4_FIELD_BEARER holds, board signs in as G4_BOARD_EMAIL and
// G4_BOARD_PASSWORD, and push (which writes 500 commands) is refused. Nothing here runs in CI.
// Usage: pnpm --filter web exec tsx tests/measures/g4.ts <measure|all> [--base-url <url>]
//        [--port <n>] [--rounds <n>] [--out <file.json>]
import { closeOutboxDb } from '@shakti/db/outbox';
import { closeDb } from '@shakti/db/testing';
import { writeFileSync } from 'node:fs';
import { cpus, totalmem } from 'node:os';
import { markdownTable, type TableRow } from '../../scripts/measures/stats';
import {
  BOARD_WEEK,
  fieldKeysForServer,
  measureAlerts,
  measureBoard,
  measureDocument,
  measurePull,
  measurePullAsIs,
  measurePush,
  READ_TARGET_MS,
} from './field-measures';
import { loadRootEnv, measureServer, type MeasureServer } from './server';

const MEASURES = ['pull', 'push', 'board', 'document', 'alerts'] as const;
type Measure = (typeof MEASURES)[number];

const args = process.argv.slice(2);
const option = (name: string): string | undefined => {
  const at = args.indexOf(`--${name}`);
  const value = at === -1 ? undefined : args[at + 1];
  return value === undefined || value.startsWith('--') ? undefined : value;
};
const flag = (name: string): boolean => args.includes(`--${name}`);
function whole(name: string, fallback: number, max: number): number {
  const raw = option(name);
  const value = raw === undefined ? fallback : Number(raw);
  if (!Number.isInteger(value) || value < 1 || value > max) {
    console.error(`--${name} takes a whole number from 1 to ${String(max)}`);
    process.exit(1);
  }
  return value;
}

if (process.env.CI !== undefined && process.env.CI !== '') {
  console.error('the G4 measures put load on a server and never run in CI');
  process.exit(1);
}
const asked = args.find(
  (a) => !a.startsWith('--') && (a === 'all' || MEASURES.includes(a as Measure)),
);
if (asked === undefined) {
  console.error(`say which measure: ${MEASURES.join(', ')} or all`);
  process.exit(1);
}
const chosen: readonly Measure[] = asked === 'all' ? MEASURES : [asked as Measure];

loadRootEnv();
const baseUrl = option('base-url');
const local =
  baseUrl === undefined || ['localhost', '127.0.0.1', '[::1]'].includes(new URL(baseUrl).hostname);
if (!local && !flag('hosted-run-approved')) {
  console.error(
    'a run against a hosted site is the owner’s go-ahead: pass --hosted-run-approved only with it',
  );
  process.exit(1);
}
if (baseUrl !== undefined && chosen.includes('push')) {
  console.error('push writes 500 commands: it runs only against the server started here');
  process.exit(1);
}
const env = (n: string) => process.env[n] ?? '';
if (baseUrl !== undefined) {
  const needed = [
    ...(chosen.includes('pull') ? ['G4_FIELD_BEARER'] : []),
    ...(chosen.includes('board') ? ['G4_BOARD_EMAIL', 'G4_BOARD_PASSWORD'] : []),
  ].filter((n) => env(n) === '');
  if (needed.length > 0) {
    console.error(`set ${needed.join(', ')} first`);
    process.exit(1);
  }
}
const defaultPort = Number(
  new URL(process.env.BETTER_AUTH_URL ?? 'http://localhost:3000').port || 3000,
);
const port = Number(option('port') ?? defaultPort);
if (!Number.isInteger(port) || port < 1 || port > 65_535) {
  console.error('--port takes a port number');
  process.exit(1);
}

const report: Record<string, unknown> = {
  at: new Date().toISOString(),
  machine: {
    processors: cpus().length,
    model: cpus()[0]?.model ?? 'unknown',
    memoryGb: Math.round(totalmem() / 2 ** 30),
  },
  target: baseUrl ?? 'next start on this machine',
};
const rows: TableRow[] = [];
const kb = (bytes: number) => `${String(Math.round(bytes / 102.4) / 10)} KB`;
const needsServer = chosen.some((m) => m === 'pull' || m === 'push' || m === 'board');
// The field app's key pair goes to the server this process starts, before it starts.
const field = needsServer && baseUrl === undefined ? await fieldKeysForServer() : undefined;
let server: MeasureServer | undefined;

try {
  if (needsServer) server = await measureServer({ baseUrl, port });
  for (const measure of chosen) {
    console.error(`measuring ${measure}`);
    if (measure === 'pull' && server !== undefined) {
      const rounds = whole('rounds', 20, 200);
      const result =
        field === undefined
          ? {
              ...(await measurePullAsIs({
                baseUrl: server.baseUrl,
                rounds,
                token: env('G4_FIELD_BEARER'),
              })),
              company: { projects: Number.NaN },
            }
          : await measurePull({ baseUrl: server.baseUrl, rounds, field });
      report.pull = result;
      rows.push(
        {
          measure: `full pull, one page (${String(result.full.pages)} pages, ${String(result.full.changes)} records)`,
          stats: result.fullPageMs,
          target: { stat: 'p95', limitMs: READ_TARGET_MS },
          note: `${kb(result.full.rawBytes)} raw, ${kb(result.full.gzipBytes)} gzip; company of ${String(result.company.projects)} projects`,
        },
        {
          measure: 'full pull, every page',
          stats: result.fullMs,
          note: 'no target in the documents',
        },
        {
          measure: `an hour's changes (${String(result.incremental.changes)} records)`,
          stats: result.incrementalMs,
          target: { stat: 'p95', limitMs: READ_TARGET_MS },
          note: `${kb(result.incremental.rawBytes)} raw, ${kb(result.incremental.gzipBytes)} gzip`,
        },
      );
    } else if (measure === 'push' && server !== undefined && field !== undefined) {
      const result = await measurePush({
        baseUrl: server.baseUrl,
        rounds: whole('rounds', 3, 20),
        field,
      });
      report.push = result;
      const answers = Object.entries(result.answers)
        .map(([word, n]) => `${String(n)} ${word}`)
        .join(', ');
      rows.push(
        {
          measure: 'push, one batch of 100',
          stats: result.batchMs,
          note: `answers: ${answers}; no target in the documents`,
        },
        {
          measure: `push of ${String(result.commands)} commands`,
          stats: result.wholeMs,
          note: 'no target in the documents',
        },
      );
    } else if (measure === 'board' && server !== undefined) {
      const result = await measureBoard({
        baseUrl: server.baseUrl,
        rounds: whole('rounds', 10, 100),
        person:
          baseUrl === undefined
            ? undefined
            : { email: env('G4_BOARD_EMAIL'), password: env('G4_BOARD_PASSWORD') },
      });
      report.board = result;
      rows.push(
        {
          measure: `board, week of ${BOARD_WEEK}: first byte`,
          stats: result.ttfbMs,
          target: { stat: 'p95', limitMs: READ_TARGET_MS },
          note: `${String(result.engineers)} engineers, ${String(result.visits)} visits made`,
        },
        {
          measure: 'board visible',
          stats: result.visibleMs,
          note: `JavaScript loaded: ${String(result.script.files)} files, ${kb(result.script.rawBytes)} raw, ${kb(result.script.gzipBytes)} gzip (the budget is js-budget's)`,
        },
      );
    } else if (measure === 'document') {
      const result = await measureDocument({ rounds: whole('rounds', 5, 50) });
      report.document = result;
      if (!result.ocr) {
        rows.push({
          measure: 'masking',
          stats: result.photo.maskMs,
          note: 'not run: OCR_LANG_PATH names no OCR model here',
        });
      } else {
        rows.push(
          {
            measure: 'masking, a photo',
            stats: result.photo.maskMs,
            note: `outcome ${result.photo.outcome.join(', ')}`,
          },
          {
            measure: 'masking, a PDF page drawn',
            stats: result.pdf.renderMs,
            note: 'drawing each page as the file checks do',
          },
          {
            measure: 'masking, a PDF page',
            stats: result.pdf.maskMsPerPage,
            note: `outcome ${result.pdf.outcome.join(', ')}`,
          },
        );
      }
      rows.push({
        measure: 'classification on the stand-in model',
        stats: result.classifyStandInMs,
        note: 'the path alone; the model’s time waits for a hosted run with the owner’s go-ahead',
      });
    } else if (measure === 'alerts') {
      const result = await measureAlerts({ rounds: whole('rounds', 10, 100) });
      report.alerts = result;
      rows.push({
        measure: `app.field_alert_counts() at ${String(result.slots)} visits`,
        stats: result.callMs,
        target: { stat: 'p95', limitMs: READ_TARGET_MS },
        note: 'as the hourly jobs check calls it',
      });
      process.stdout.write(`\n${result.visitsPlan.join('\n')}\n\n`);
    }
  }
} finally {
  await server?.stop();
  await closeOutboxDb();
  await closeDb();
}

const out = option('out');
if (out !== undefined) writeFileSync(out, `${JSON.stringify(report, null, 2)}\n`);
process.stdout.write(`${markdownTable(rows)}\n`);
