// The load test's data (docs/04-architecture-appendix/load-test.md §3), on a database on this
// machine or a hosted project that is not production (preview's; its BOS_ENVIRONMENT is staging)
// only. From the repository root:
//   pnpm --filter web exec tsx ../../tools/load/seed/load-data.ts prepare [options]
//   pnpm --filter web exec tsx ../../tools/load/seed/load-data.ts volume [options]
//   pnpm --filter web exec tsx ../../tools/load/seed/load-data.ts accounts [options]
// `prepare` makes the load accounts, the website keys (on this machine only, where the ingestion
// scenario runs) and the quote scenario's catalogue and leads;
// run again, it changes only what is missing. `volume` adds website enquiries and imported lead
// lists up to the numbers given. `accounts` signs every load account in afresh and writes the file
// k6 reads (`tools/load/.out/k6-input-<local|staging>.json`), good for 12 hours of idleness.
// Options: --email-domain <domain> (example.com), --staging-ref <project ref> (a hosted
// project only),
// --callers <n> (100), --converters <n> (8), --sized-leads <n> (20), and for `volume`
// --leads <n> (100000), --import-rows <n> (150000) and --drain-minutes <n> (120: how long the seed
// waits for the volume's events to be delivered before Triage is on again: by the queue on a hosted
// project, by the seed itself on this machine, so a k6 run does not start with them waiting).
// LOAD_TEST_PASSWORD is the load accounts' password, which this command sets and signs in with;
// it is never written down. Every write is a domain command, as the first Executive, a load
// account or the platform, as the app itself would make it.
//
// The environment comes from the repository's .env, as for every script: the database package
// loads it when imported and opens no connection before the first query, so the target is decided
// below before anything connects.
import { defaultAuthDeps } from '../../../apps/web/src/auth/deps';
import { firstExecutive } from '../../../apps/web/src/auth/operator-principal';
import { DemoTargetRefused, demoTarget } from '../../../apps/web/scripts/demo-data-target';
import { checkTarget, PREVIEW_FILES_BUCKET, TargetRefused } from '../lib/target';
import { actor, loadAuth } from './auth';
import { drainLocalOutbox } from './drain';
import { prepareCatalogue, prepareConverters } from './fixtures';
import { prepareKeys, writeK6Input } from './keys';
import { plannedAccounts, preparePeople } from './people';
import { readState, writeState } from './state';
import { STOP_SIGNALS, StopRequested, stopSignal, withTriagePaused } from './guard';
import { pauseTriage, resumeTriage } from './triage';
import { importVolume, ingestVolume } from './volume';

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? undefined : process.argv[index + 1];
}

function count(name: string, fallback: number): number {
  const raw = arg(name);
  if (raw === undefined) return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 0) {
    console.error(`--${name} takes a whole number, not ${raw}`);
    process.exit(1);
  }
  return n;
}

function log(line: string): void {
  console.log(line);
}

const action = process.argv[2];
if (action !== 'prepare' && action !== 'volume' && action !== 'accounts') {
  console.error(
    'usage: load-data.ts prepare|volume|accounts [--email-domain <domain>] [--staging-ref <ref>] [--callers <n>] [--converters <n>] [--sized-leads <n>] [--leads <n>] [--import-rows <n>] [--drain-minutes <n>]',
  );
  process.exit(1);
}

// Where the data may go: the demo data loader's rule for the database (a database on this machine,
// or the hosted project named with --staging-ref, the preview environment's or another that is not
// production), and the k6 scripts' rule for the site the sessions are for (BETTER_AUTH_URL: a local
// server or a hosted site that is not production).
let kind: 'local' | 'staging';
let origin: string;

try {
  const database = demoTarget(process.env, arg('staging-ref'));
  const site = checkTarget(process.env.BETTER_AUTH_URL);
  if (site.kind !== database.kind) {
    throw new TargetRefused('BETTER_AUTH_URL and the database are not the same environment.');
  }
  kind = site.kind;
  origin = site.origin;
  if (kind === 'staging') {
    // Every database address is on the project named with --staging-ref (demoTarget), and the
    // files bucket is the preview environment's, the one the scripts may upload to, so a `.env`
    // that mixes another environment's bucket in is refused (review finding 7).
    if (process.env.FILES_BUCKET !== PREVIEW_FILES_BUCKET) {
      throw new TargetRefused(
        `FILES_BUCKET must be the preview environment's bucket, ${PREVIEW_FILES_BUCKET}, so the import's list goes there.`,
      );
    }
  }
} catch (error) {
  if (error instanceof DemoTargetRefused || error instanceof TargetRefused) {
    console.error(`refused: ${error.message}`);
    process.exit(1);
  }
  throw error;
}
console.log(kind === 'local' ? `target: ${origin}, on this machine` : `target: ${origin}`);

const password = process.env.LOAD_TEST_PASSWORD ?? '';
if (password.length < 16) {
  console.error('Set LOAD_TEST_PASSWORD to the load accounts’ password (16 characters or more).');
  process.exit(1);
}

const emailDomain = (arg('email-domain') ?? 'example.com').trim().toLowerCase();
if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(emailDomain)) {
  console.error(`not an email domain: ${emailDomain}`);
  process.exit(1);
}

if (kind === 'local') {
  // On this machine the breached-password range service is not asked, as the end-to-end seed does
  // not ask it: the run never depends on the network. A hosted site asks it as the site does.
  const realFetch = globalThis.fetch;
  globalThis.fetch = (input, init) => {
    const url = input instanceof Request ? input.url : input.toString();
    if (url.includes('pwnedpasswords')) return Promise.resolve(new Response('', { status: 200 }));
    return realFetch(input, init);
  };
}

const operator = await firstExecutive();
if (operator.kind !== 'ready') {
  console.error(
    operator.kind === 'none'
      ? 'There is no active Executive on this database. Invite one first (invite-executive).'
      : `The Executive ${operator.name} has not set up the authenticator app yet; the load data waits for that.`,
  );
  process.exit(1);
}
console.log(`acting as: ${operator.name}`);

const state = readState(kind, origin, emailDomain, operator.principal.id);
const save = () => {
  writeState(kind, state);
};
const auth = loadAuth(defaultAuthDeps());
/** 130 when a volume was stopped on request, as a shell reports Ctrl-C. */
let exitCode = 0;

try {
  if (action === 'prepare') {
    const planned = plannedAccounts(
      { callers: count('callers', 100), converters: count('converters', 8) },
      operator.principal.entityIds,
      emailDomain,
    );
    const deps = { operator: operator.principal, auth, password, log };
    await preparePeople(deps, state, planned);
    save();
    // Website keys only where the ingestion scenario runs: on this machine (LT1's question 1).
    if (kind === 'local') {
      await prepareKeys(operator.principal, state, log);
      save();
    }
    await prepareCatalogue(deps, state);
    save();
    await prepareConverters(deps, state, count('sized-leads', 20));
    save();
    log('prepared: run volume next, then accounts before each k6 run');
  } else if (action === 'volume') {
    const leads = count('leads', 100_000);
    const rows = count('import-rows', 150_000);
    const drainMinutes = count('drain-minutes', 120);
    const triage = { operator: operator.principal, kind, log, save };
    // Ctrl-C, SIGTERM or a closed terminal (SIGHUP) stops the writes after the one in hand; Triage is
    // then switched on again as after any other end. A second Ctrl-C stops at once, with the state
    // saved and what to run.
    const stop = stopSignal();
    const onSignal = (signal: NodeJS.Signals) => {
      const answer = stop.signalled(signal);
      if (answer === 'stopping') {
        log(
          `${signal}: stopping after the write in hand; Triage is switched on again before the end`,
        );
      }
      if (answer !== 'at_once') return;
      save();
      console.error(
        `Stopped at once. Triage may still be off in companies ${state.volume.triagePaused.join(', ') || 'none'}: ` +
          'run volume --leads 0 --import-rows 0 to switch it on again.',
      );
      process.exit(130);
    };
    for (const signal of STOP_SIGNALS) process.on(signal, onSignal);
    // A closed terminal also fails the next line written to it, which with no listener would end the
    // process there and then, with Triage off. It is taken as the signal, which may come later or not
    // at all; the lines after it go nowhere.
    for (const output of [process.stdout, process.stderr]) {
      output.on('error', () => {
        onSignal('SIGHUP');
      });
    }
    const volumeDeps = { kind, log, save, stop };
    try {
      await withTriagePaused({
        // Triage is off in the load companies while the volume is written, and on again after. On
        // this machine it is off with nothing to write too, since the events that wait are delivered.
        pause: async () => {
          if (leads + rows === 0 && kind === 'staging') return;
          const companies = [...new Set(state.accounts.map((a) => a.entityId))];
          await pauseTriage(triage, state, companies);
        },
        write: async () => {
          await ingestVolume(volumeDeps, state, leads);
          if (rows > 0) {
            const importer = state.accounts.find((a) => a.role === 'importer');
            if (importer === undefined) throw new Error('no load importer: run prepare first');
            const session = await auth.signIn(importer.email, password, importer.totpSecret);
            await importVolume(
              volumeDeps,
              state,
              actor(session, importer.email),
              importer.entityId,
              rows,
            );
          }
        },
        resume: async (paused) => {
          if (kind === 'local' && !paused) {
            log(
              'Triage could not be switched off in every company, so the events that wait stay in the outbox',
            );
          } else if (kind === 'local') {
            try {
              const answer = await drainLocalOutbox(
                { operator: operator.principal, kind, log, stop },
                drainMinutes,
              );
              if (answer === 'stopped') exitCode = 130;
            } catch (error) {
              // Triage is switched on again whatever happened to the events.
              console.error('The events that wait could not all be delivered:', error);
              exitCode = 1;
            }
          }
          await resumeTriage(triage, state, drainMinutes);
        },
        resumeFailed: () => {
          console.error(
            `Triage could not be switched on again in companies ${state.volume.triagePaused.join(', ')}: ` +
              'run volume --leads 0 --import-rows 0 to do it.',
          );
        },
      });
    } catch (error) {
      if (!(error instanceof StopRequested)) throw error;
      log('stopped on request: run volume again to carry on from here');
      exitCode = 130;
    }
    log(
      `the load data now holds ${String(state.volume.ingested)} website enquiries and ${String(state.volume.imported)} imported leads`,
    );
  } else {
    await writeK6Input(auth, password, state, kind, log);
  }
} finally {
  save();
}
process.exit(exitCode);
