/* eslint-disable no-restricted-syntax -- k6 and Node load these ES modules by their file name, so the imports carry .js; Turbopack never builds tools/load, and no file here reaches a fenced module. */
// An import: the load importer (a General Manager) sends a made-up lead list of
// `LOAD_IMPORT_ROWS` rows (50,000 by default, the import limit) through Imports as the screens do:
// the upload recorded, the bytes sent to the signed address, the checks waited for, then start,
// map, preview and commit, and the job read until the worker has committed every batch. The time
// from the first call to the last batch is held to NFR-01's 50k-row import under 5 minutes; the
// single calls are not interactions, since a preview of 50,000 rows is no click's answer.
/* global __ENV, __VU, __ITER */
import { check, fail, sleep } from 'k6';
import crypto from 'k6/crypto';
import { madeUpMobile, madeUpPerson } from '../lib/made-up.js';
import { failedImportMs } from '../lib/nfr.js';
import { ACCOUNTS, callAction, discoverActions, metrics, sendUpload, TARGET } from '../lib/k6.js';

const UPLOAD_PAGE = '/imports/new';
const UPLOAD_ACTIONS = ['startUpload', 'finishUpload', 'fileStatus', 'startImport'];
const JOB_ACTIONS = ['mapImportJob', 'previewImportJob', 'commitImportJob', 'getImportJob'];

export const importActions = [...UPLOAD_ACTIONS, ...JOB_ACTIONS];

/** The longest a run waits on the checks, or on the commit, before it gives up. */
const WAIT_MS = 10 * 60_000;

/**
 * What one import may take besides its two waits: the list made and sent, the start, the match and
 * the preview of 50,000 rows. The scenario's time is both waits and this for each import, so k6
 * never stops an import before its own catch has recorded how it ended (re-check finding C).
 */
const STEPS_MS = 10 * 60_000;

export function importConfig(minutes) {
  if (ACCOUNTS.importers.length === 0) throw new Error('the accounts file holds no load importer');
  const imports = Math.max(1, Math.floor(Number(__ENV.LOAD_IMPORTS ?? '1')) || 1);
  return {
    executor: 'per-vu-iterations',
    exec: 'importRun',
    vus: 1,
    iterations: imports,
    maxDuration: `${String(Math.max(minutes * 60_000, imports * (2 * WAIT_MS + STEPS_MS)) / 1000)}s`,
  };
}

export function importSetup() {
  return discoverActions(ACCOUNTS.importers[0].cookie, UPLOAD_PAGE, UPLOAD_ACTIONS);
}

/** A lead list as a spreadsheet program exports it; numbers apart from the seed's and the run's. */
function leadList(rows, first) {
  const lines = ['Name,Mobile,Village'];
  for (let i = 0; i < rows; i++) {
    const person = madeUpPerson(first + i);
    lines.push(`${person.name},${madeUpMobile(first + i)},${person.village}`);
  }
  return `${lines.join('\n')}\n`;
}

/** Asks `read` every two seconds until `done` holds of its answer, for at most `WAIT_MS`. */
function waitFor(read, done, what) {
  const until = Date.now() + WAIT_MS;
  for (;;) {
    const answer = read();
    if (answer.ok && done(answer.data)) return answer.data;
    if (Date.now() > until)
      fail(`${what} did not finish within ${String(WAIT_MS / 60_000)} minutes`);
    sleep(2);
  }
}

function runImport(uploadIds, started) {
  const me = ACCOUNTS.importers[(__VU - 1) % ACCOUNTS.importers.length];
  const rows = Math.min(Number(__ENV.LOAD_IMPORT_ROWS ?? '50000'), 50_000);
  // Numbers from 90 million up, counted from the run's start, apart from the seed's.
  const first = 90_000_000 + ((Math.floor(Date.now() / 1000) * 50_000 + __ITER * rows) % 9_000_000);
  const body = leadList(rows, first);
  const call = (page, ids, name, args) =>
    callAction(me.cookie, page, ids, name, args, { timed: false });

  const upload = call(UPLOAD_PAGE, uploadIds, 'startUpload', [
    {
      entityId: me.entityId,
      purpose: 'import',
      name: `load-test-${String(first)}.csv`,
      contentType: 'text/csv',
      size: body.length,
      sha256: crypto.sha256(body, 'hex'),
    },
  ]);
  if (!upload.ok) fail(`the upload was not recorded (${String(upload.error)})`);
  const slot = upload.data;
  const headers = {};
  for (const [name, value] of Object.entries(slot.headers)) {
    if (!['content-length', 'host'].includes(name.toLowerCase())) headers[name] = value;
  }
  if (!sendUpload({ ...slot, headers }, body)) fail('the list was not stored');
  const finished = call(UPLOAD_PAGE, uploadIds, 'finishUpload', [
    { fileId: slot.fileId, purpose: 'import' },
  ]);
  if (!finished.ok) fail(`the upload did not complete (${String(finished.error)})`);
  waitFor(
    () => call(UPLOAD_PAGE, uploadIds, 'fileStatus', [slot.fileId]),
    (file) => {
      if (file.status === 'rejected') fail('the checks refused the list');
      return file.status === 'ready';
    },
    'The checks of the list',
  );
  const job = call(UPLOAD_PAGE, uploadIds, 'startImport', [
    { entityId: me.entityId, kind: 'leads', fileId: slot.fileId },
  ]);
  if (!job.ok) fail(`the import did not start (${String(job.error)})`);
  const jobPage = `/imports/${String(me.entityId)}/${job.data.id}`;
  // The job page's scripts carry the next steps' actions; reading them is not the import's time.
  const before = Date.now();
  const jobIds = discoverActions(me.cookie, jobPage, JOB_ACTIONS);
  const discovery = Date.now() - before;
  const ref = { entityId: me.entityId, jobId: job.data.id };
  const mapped = call(jobPage, jobIds, 'mapImportJob', [
    {
      ...ref,
      mapping: {
        columns: { contactName: 'Name', phone: 'Mobile', village: 'Village' },
        defaults: { pipelineKey: 'farmer_pumps', accountType: 'farm', siteType: 'borewell' },
      },
    },
  ]);
  if (!mapped.ok) fail(`the columns were not matched (${String(mapped.error)})`);
  const previewed = call(jobPage, jobIds, 'previewImportJob', [ref]);
  if (!previewed.ok) fail(`the preview failed (${String(previewed.error)})`);
  const committing = call(jobPage, jobIds, 'commitImportJob', [ref]);
  if (!committing.ok) fail(`the commit did not start (${String(committing.error)})`);
  const done = waitFor(
    () => call(jobPage, jobIds, 'getImportJob', [ref]),
    (j) => {
      if (j.state === 'failed') fail('the import failed');
      return j.state === 'committed';
    },
    'The commit',
  );
  const total = Date.now() - started - discovery;
  metrics.import.add(total, { outcome: 'committed' });
  console.log(
    `${TARGET.origin}: ${String(done.committedRows)} of ${String(rows)} rows committed in ${String(Math.round(total / 1000))} s`,
  );
}

/**
 * One import, with its outcome recorded either way: a committed import adds its time to the
 * requirement's metric; one that fails, is refused or waits too long records a failed check and a
 * sample over the limit (`failedImportMs`), so the threshold fails with it (review finding 4).
 */
export function importIteration(uploadIds) {
  const started = Date.now();
  try {
    runImport(uploadIds, started);
  } catch (error) {
    check(null, { 'import committed': () => false });
    metrics.import.add(failedImportMs(Date.now() - started), { outcome: 'failed' });
    throw error;
  }
  check(null, { 'import committed': () => true });
}
