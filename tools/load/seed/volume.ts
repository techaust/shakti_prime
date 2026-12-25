// The volume of the load test (docs/04-architecture-appendix/load-test.md §3), in two parts, both
// through the app's own paths and never a raw insert:
// - website enquiries through `crm.lead.ingest`, the command behind `POST /api/v1/ingest/leads`,
//   as the platform (with the company's load key on this machine): each lead is given to a present
//   caller by the command's own round-robin, so the callers' queues fill as in a day's work;
// - lead lists through the import path, as the load importer: the upload recorded and checked,
//   then `imports.job.create`, map, preview, commit and the worker's batches, as Imports does.
import { IMPORT_LIMITS, newId, type Principal } from '../../../packages/contracts/src/index';
import {
  commitImportBatch,
  commitImportJob,
  createImportJob,
  executeCommand,
  executeQuery,
  getImportReconciliation,
  getStoredFile,
  ingestLead,
  mapImportJob,
  parseImportFile,
  previewImportJob,
} from '../../../packages/domain/src/index';
import { createHash } from 'node:crypto';
import { requireFileStore } from '../../../apps/web/src/files/uploads';
import { completeUploadFor, presignUpload } from '../../../apps/web/src/files/uploads';
import { handleFileUploaded } from '../../../apps/web/src/workers/files/handle-file-uploaded';
import { systemWorkersPrincipal } from '../../../apps/web/src/workers/events/system-principal';
import { madeUpMobile, madeUpPerson } from '../lib/made-up';
import type { StopSignal } from './guard';
import { commitInBatches, SEED_OPTIONS } from './options';
import { inTurns } from './people';
import type { LoadState } from './state';

export interface VolumeDeps {
  kind: 'local' | 'staging';
  log: (line: string) => void;
  /** Keeps the state after each step, so a stopped run carries on where it stopped. */
  save: () => void;
  /** A stop asked for with Ctrl-C or SIGTERM, checked before each write. */
  stop: StopSignal;
}

/** Enquiries between two saves of the state: the next number is never more than this behind. */
const SAVE_EVERY = 100;

/** The business lines of the website enquiries, in the share the spikes use. */
function segmentOf(n: number): 'farmer_pumps' | 'residential_rooftop' {
  return n % 10 < 7 ? 'farmer_pumps' : 'residential_rooftop';
}

/**
 * `count` website enquiries, spread over the companies of the load callers, one company per lane:
 * the command takes a company's intake one lead at a time (an advisory lock), so the companies run
 * side by side and each company's leads one after another, as the route would take them. Where
 * this machine made the company's load key (locally, for the ingestion scenario), the enquiry names
 * it as the route does; on staging there is none, and the enquiry is the website's without one.
 */
export async function ingestVolume(
  deps: VolumeDeps,
  state: LoadState,
  count: number,
): Promise<void> {
  const companies = [
    ...new Set(state.accounts.filter((a) => a.role === 'caller').map((a) => a.entityId)),
  ];
  if (companies.length === 0) throw new Error('no load callers: run prepare first');
  const started = performance.now();
  let done = 0;
  const outcomes = { created: 0, attached: 0 };
  const perCompany = companies.map((entityId, i) => ({
    entityId,
    keyId: state.ingestKeys.find((k) => k.entityId === entityId)?.keyId,
    share: Math.floor(count / companies.length) + (i < count % companies.length ? 1 : 0),
  }));
  await inTurns(perCompany, perCompany.length, async ({ entityId, keyId, share }) => {
    const platform = systemWorkersPrincipal(entityId);
    for (let i = 0; i < share; i++) {
      deps.stop.check();
      const n = state.volume.nextNumber++;
      const person = madeUpPerson(n);
      const out = await executeCommand(
        platform,
        { entityIds: [entityId] },
        ingestLead,
        {
          entityId,
          channel: 'website',
          pipelineKey: segmentOf(n),
          contact: { name: person.name, phone: madeUpMobile(n) },
          site: { pin: person.pin },
          message: 'Load test enquiry',
          ...(keyId === undefined ? {} : { ingestKeyId: keyId }),
        },
        SEED_OPTIONS,
      );
      outcomes[out.outcome] += 1;
      done += 1;
      state.volume.ingested += 1;
      if (done % SAVE_EVERY === 0) deps.save();
      if (done % 1000 === 0) {
        const secs = (performance.now() - started) / 1000;
        deps.log(`${String(done)} of ${String(count)} enquiries (${rate(done, secs)} a second)`);
      }
    }
  });
  deps.save();
  const secs = (performance.now() - started) / 1000;
  deps.log(
    `${String(done)} enquiries in ${secs.toFixed(1)} s (${rate(done, secs)} a second): ` +
      `${String(outcomes.created)} new leads, ${String(outcomes.attached)} on known customers`,
  );
}

function rate(n: number, secs: number): string {
  return secs === 0 ? '0' : (n / secs).toFixed(1);
}

/** A lead list as a spreadsheet program exports it: name, mobile and village. */
function csvOf(firstNumber: number, rows: number): Uint8Array {
  const lines = ['Name,Mobile,Village'];
  for (let i = 0; i < rows; i++) {
    const n = firstNumber + i;
    const person = madeUpPerson(n);
    lines.push(`${person.name},${madeUpMobile(n)},${person.village}`);
  }
  return new TextEncoder().encode(`${lines.join('\n')}\n`);
}

const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

/**
 * Waits for the file's checks: run here on this machine, where no queue delivers them (as the dev
 * server runs them in process), and on staging by the site's own worker, which the queue calls
 * once the upload is complete.
 */
async function checkedFile(
  deps: VolumeDeps,
  importer: Principal,
  entityId: number,
  fileId: string,
) {
  const read = () =>
    executeQuery(importer, { entityIds: [entityId] }, (ctx) => getStoredFile(ctx, fileId), {
      name: 'loadSeed.file',
    });
  if (deps.kind === 'local') {
    await handleFileUploaded(
      {
        id: newId(),
        sequence: '0',
        type: 'files.file.uploaded',
        entityId,
        aggregateType: 'file',
        aggregateId: fileId,
        payload: { v: 1 },
      },
      { store: requireFileStore(), principal: systemWorkersPrincipal(entityId), hosted: false },
    );
  }
  const deadline = Date.now() + 5 * 60_000;
  for (;;) {
    const file = await read();
    if (file?.status === 'ready') return file;
    if (file?.status === 'rejected') throw new Error(`the import file ${fileId} was refused`);
    if (Date.now() > deadline) throw new Error(`the import file ${fileId} was not checked in time`);
    await new Promise((done) => setTimeout(done, 5_000));
  }
}

/** One lead list of `rows` rows through the import path, committed to the end. */
async function importOne(
  deps: VolumeDeps,
  state: LoadState,
  importer: Principal,
  entityId: number,
  rows: number,
): Promise<void> {
  const started = performance.now();
  const first = state.volume.nextNumber;
  const bytes = csvOf(first, rows);
  const call = { requestId: newId(), options: SEED_OPTIONS };
  const store = requireFileStore();
  const slot = await presignUpload(
    importer,
    {
      entityId,
      purpose: 'import',
      name: `load-test-${String(first)}.csv`,
      contentType: 'text/csv',
      size: bytes.length,
      sha256: sha256(bytes),
    },
    call,
    store,
  );
  // The bytes the browser would send to the signed address, put in the same place.
  const recorded = await executeQuery(
    importer,
    { entityIds: [entityId] },
    (ctx) => getStoredFile(ctx, slot.fileId),
    { name: 'loadSeed.upload' },
  );
  if (recorded === undefined) throw new Error('the upload was not recorded');
  await store.put(recorded.key, bytes, 'text/csv');
  await completeUploadFor(importer, slot.fileId, 'import', call, store);
  const file = await checkedFile(deps, importer, entityId, slot.fileId);

  // What Imports does next (`startImport`): the checked copy read back and checked again.
  const stored = await store.get(file.key);
  if (stored === undefined || sha256(stored) !== file.sha256) {
    throw new Error('the checked import file could not be read back');
  }
  const parsed = await parseImportFile(stored);
  const scope = { entityIds: [entityId] };
  const job = await executeCommand(
    importer,
    scope,
    createImportJob,
    {
      entityId,
      kind: 'leads',
      fileId: file.id,
      format: parsed.format,
      columns: parsed.columns,
      rows: parsed.rows,
      leftOutColumns: parsed.leftOutColumns,
      maskedValues: parsed.maskedValues,
    },
    call.options,
  );
  const ref = { entityId, jobId: job.id };
  await executeCommand(
    importer,
    scope,
    mapImportJob,
    {
      ...ref,
      mapping: {
        columns: { contactName: 'Name', phone: 'Mobile', village: 'Village' },
        defaults: { pipelineKey: 'farmer_pumps', accountType: 'farm', siteType: 'borewell' },
      },
      seen: { mapping: job.mapping },
    },
    call.options,
  );
  const previewed = await executeCommand(importer, scope, previewImportJob, ref, call.options);
  const { suggested } = await executeQuery(importer, scope, (context) =>
    getImportReconciliation(context, ref),
  );
  const seen = { readyRows: previewed.validRows, mapping: previewed.mapping, suggested };
  await executeCommand(importer, scope, commitImportJob, { ...ref, seen }, call.options);
  // The worker's batches, run here to the end, one transaction each, with no outbox nudge.
  const done = await commitInBatches((options) =>
    executeCommand(importer, scope, commitImportBatch, ref, options),
  );
  if (done.state !== 'committed') throw new Error(`the import ended ${done.state}`);
  state.volume.nextNumber = first + rows;
  state.volume.imported += done.committedRows;
  deps.save();
  const secs = (performance.now() - started) / 1000;
  deps.log(
    `imported ${String(done.committedRows)} of ${String(rows)} rows ` +
      `(${String(previewed.validRows)} valid) in ${secs.toFixed(1)} s`,
  );
}

/** `rows` rows through the import path, in lists of at most the import limit. */
export async function importVolume(
  deps: VolumeDeps,
  state: LoadState,
  importer: Principal,
  entityId: number,
  rows: number,
): Promise<void> {
  let left = rows;
  while (left > 0) {
    deps.stop.check();
    const size = Math.min(left, IMPORT_LIMITS.maxRows);
    await importOne(deps, state, importer, entityId, size);
    left -= size;
  }
}
