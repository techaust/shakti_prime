import {
  LABEL_KINDS,
  newId,
  PDF_DOCUMENT_TYPES,
  PdfRenderResult,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type DeliveredEvent,
  type FilePurpose,
  type LabelKind,
  type LabelSheetDto,
  type LabelSize,
  type PdfRenderJob,
  type Principal,
} from '@shakti/contracts';
import { closeOutboxDb } from '@shakti/db/outbox';
import {
  asMigrator,
  asOutboxPublisher,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  principalFor,
  testTag,
} from '@shakti/db/testing';
import {
  databaseAuditSink,
  databaseOutboxSink,
  executeCommand,
  executeQuery,
  expirePackageLabels,
  getFile,
  labelPayload,
  localDiskFileStore,
  memoryKeyValue,
  packageLabelsDue,
  printLabels,
  runCommand,
  uploadKey,
  type FileStore,
} from '@shakti/domain';
import { labelColors } from '@shakti/tokens';
import { createHash, createHmac } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as Domain from '@shakti/domain';
import type { PrintRenderer } from '../src/print/renderer';

// Q1's sheets of QR labels through the render worker (docs/03-roadmap-appendix/phase3.md §7.4):
// the route, the loader, the commands and the database are real; Chromium is a stand-in that
// keeps the page and the stock size it was given (the security suite runs where no browser is
// installed; `e2e/labels.spec.ts` prints with the real one and times a sheet of 500).
interface RenderState {
  store: FileStore | undefined;
  sheets: { html: string; size: LabelSize }[];
  /** How `files.document.record` fails when it makes a file ready: before it writes, or after. */
  recordFails: 'before' | 'after' | undefined;
}
const state = vi.hoisted((): RenderState => ({
  store: undefined,
  sheets: [],
  recordFails: undefined,
}));

/** A PDF of two pages as Chromium writes its page objects. */
const PDF = new TextEncoder().encode(
  '%PDF-1.4\n1 0 obj << /Type /Pages /Count 2 >> endobj\n2 0 obj << /Type /Page >> endobj\n3 0 obj << /Type /Page >> endobj\n%%EOF\n',
);

vi.mock('../src/workers/pdf/deps', () => ({
  renderDeps: (principal: Principal, requestId: string) => {
    const renderer: PrintRenderer = {
      renderPdf: () => Promise.reject(new Error('no documents here')),
      renderLabel: (html, size) => {
        state.sheets.push({ html, size });
        return Promise.resolve(Buffer.from(PDF));
      },
      renderImage: () => Promise.reject(new Error('no images here')),
      connected: () => true,
      close: () => Promise.resolve(),
    };
    if (state.store === undefined) throw new Error('no store');
    return {
      principal,
      requestId,
      store: state.store,
      cipher: undefined,
      renderer: () => Promise.resolve(renderer),
      hosted: false,
    };
  },
}));

// The commands are the real ones, unless a test has the file's record fail.
vi.mock('@shakti/domain', async (importOriginal) => {
  const real = await importOriginal<typeof Domain>();
  const executeCommand: typeof real.executeCommand = async (principal, scope, command, ...rest) => {
    const [input] = rest;
    const fails =
      command.name === 'files.document.record' &&
      !(typeof input === 'object' && input !== null && 'awaitingBytes' in input)
        ? state.recordFails
        : undefined;
    if (fails === 'before') throw new Error('the record failed');
    const answer = await real.executeCommand(principal, scope, command, ...rest);
    if (fails === 'after') throw new Error('the answer was lost');
    return answer;
  };
  return { ...real, executeCommand };
});

const { POST } = await import('../src/app/api/v1/workers/pdf/render/route');
const { renderPdfJob } = await import('../src/workers/pdf/render-job');
const { renderDeps } = await import('../src/workers/pdf/deps');
const { deliverEvent } = await import('../src/workers/events/deliver');
const { documentType } = await import('../src/print/documents');
const { sweepAbandonedUploads } = await import('../src/workers/files/sweep-uploads');
const { sweepRetiredFiles } = await import('../src/workers/files/sweep-retired');

// Low-entropy phrases, so the secret scan never mistakes them for real keys (CLAUDE.md).
const CURRENT_KEY = 'label-route-test-current-signing-key';
const APP = 'http://localhost:3000';
const ROUTE = `${APP}/api/v1/workers/pdf/render`;
const QSTASH_ENV = [
  'QSTASH_TOKEN',
  'QSTASH_CURRENT_SIGNING_KEY',
  'QSTASH_NEXT_SIGNING_KEY',
  'BETTER_AUTH_URL',
] as const;
const saved = new Map<string, string | undefined>();

/** The company whose labels are printed here; company 3 holds a serial it must never print. */
const ENTITY = 2;
const OTHER = 3;

let dir: string;
let worker: Principal;
let manager: Principal;
const tag = testTag(8).toUpperCase();
const f = {
  hub: newId(),
  binA: newId(),
  binB: newId(),
  archived: newId(),
  item: newId(),
  serialA: newId(),
  serialB: newId(),
  serialOther: newId(),
  otherHub: newId(),
  dispatch: newId(),
  packageA: newId(),
  packageB: newId(),
};

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'shakti-labels-'));
  state.store = localDiskFileStore(dir, {
    signing: { secret: 'label suite signing phrase', url: (t) => `${APP}/files/${t}` },
  });
  worker = principalFor('system:workers', [ENTITY], { id: SYSTEM_WORKERS_PRINCIPAL_ID });
  manager = await createTestPrincipal('inventory_manager', [ENTITY]);
  const by = (await createTestPrincipal('executive')).id;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into warehouses (id, code, name, kind, state_code, pin_code, created_by)
        values (${f.hub}, ${`L${tag}`}, ${`Label hub ${tag}`}, 'godown', '08', '302001', ${by})`;
      await tx`insert into bins (id, warehouse_id, code, kind, created_by) values
        (${f.binA}, ${f.hub}, 'R01-S01', 'storage', ${by}),
        (${f.binB}, ${f.hub}, 'R01-S02', 'storage', ${by}),
        (${f.archived}, ${f.hub}, 'R09-S09', 'storage', ${by})`;
      await tx`update bins set archived_at = now() where id = ${f.archived}`;
      await tx`insert into items (id, sku, name, category, hsn, unit, is_serial_tracked)
        values (${f.item}, ${`LP-${tag}`}, ${`Label pump ${tag}`}, 'pump', '8413', 'nos', true)`;
      await tx`insert into serials (id, entity_id, item_id, serial_no, state, bin_id, created_by, updated_by) values
        (${f.serialA}, ${ENTITY}, ${f.item}, ${`LS-${tag}-1`}, 'in_stock', ${f.binA}, ${by}, ${by}),
        (${f.serialB}, ${ENTITY}, ${f.item}, ${`LS-${tag}-2`}, 'in_stock', ${f.binA}, ${by}, ${by}),
        (${f.serialOther}, ${OTHER}, ${f.item}, ${`LS-${tag}-3`}, 'in_stock', ${f.binA}, ${by}, ${by})`;
      // A transfer packed in two, its challan numbered.
      await tx`insert into warehouses (id, code, name, kind, address, state_code, pin_code, created_by)
        values (${f.otherHub}, ${`M${tag}`}, ${`Receiving hub ${tag}`}, 'godown', 'Plot 9, Bagru', '08',
                '303007', ${by})`;
      const [last] = await tx<{ no: number }[]>`
        select coalesce(max(dispatch_no), 0)::int as no from dispatches where entity_id = ${ENTITY}`;
      await tx`insert into dispatches (id, entity_id, dispatch_no, kind, from_warehouse_id, to_warehouse_id,
                                       state, created_by, updated_by)
        values (${f.dispatch}, ${ENTITY}, ${(last?.no ?? 0) + 1}, 'transfer', ${f.hub}, ${f.otherHub},
                'ready', ${by}, ${by})`;
      await tx`insert into delivery_challans (id, entity_id, dispatch_id, challan_no, fy, seq, created_by)
        values (${newId()}, ${ENTITY}, ${f.dispatch}, ${`LC-${tag}`}, '2097-98',
                ${1 + Math.floor(Math.random() * 2_000_000_000)}, ${by})`;
      for (const [i, id] of [f.packageA, f.packageB].entries()) {
        await tx`insert into dispatch_packages (id, entity_id, dispatch_id, package_no, lines, created_by)
          values (${id}, ${ENTITY}, ${f.dispatch}, ${i + 1},
                  ${tx.json([{ lineId: newId(), qty: '1.000' }])}, ${by})`;
      }
    }),
  );
});

afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
  await closeOutboxDb();
  await closeDb();
});

beforeEach(() => {
  for (const name of QSTASH_ENV) saved.set(name, process.env[name]);
  process.env.QSTASH_TOKEN = 'label-route-test-token';
  process.env.QSTASH_CURRENT_SIGNING_KEY = CURRENT_KEY;
  process.env.QSTASH_NEXT_SIGNING_KEY = 'label-route-test-next-signing-key';
  process.env.BETTER_AUTH_URL = APP;
  state.sheets.length = 0;
  state.recordFails = undefined;
});
afterEach(() => {
  for (const [name, value] of saved) {
    if (value === undefined) Reflect.deleteProperty(process.env, name);
    else process.env[name] = value;
  }
});

const base64url = (value: string | Buffer) => Buffer.from(value).toString('base64url');

/** A signature as QStash makes it: an HS256 token naming the address and the body's hash. */
function sign(body: string): string {
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const claims = base64url(
    JSON.stringify({
      iss: 'Upstash',
      sub: ROUTE,
      iat: now,
      nbf: now,
      exp: now + 300,
      jti: newId(),
      body: createHash('sha256').update(body).digest('base64url'),
    }),
  );
  const signature = createHmac('sha256', CURRENT_KEY)
    .update(`${header}.${claims}`)
    .digest('base64url');
  return `${header}.${claims}.${signature}`;
}

function call(body: string): Promise<Response> {
  const headers = new Headers({ 'content-type': 'application/json' });
  headers.set('upstash-signature', sign(body));
  return POST(new Request(ROUTE, { method: 'POST', headers, body }));
}

function sheetJob(labelKind: LabelKind, ids: string[]): PdfRenderJob {
  return {
    eventId: newId(),
    entityId: ENTITY,
    target: {
      kind: 'labels',
      sheetId: newId(),
      labelKind,
      size: labelKind === 'package' ? '100x50' : '50x25',
      ids,
    },
  };
}

/** A sheet asked for as a person asks for it. */
const askAs = (who: Principal, input: Parameters<typeof runCommand>[2]): Promise<LabelSheetDto> =>
  asPrincipal<LabelSheetDto>(who, (context) =>
    runCommand(
      printLabels,
      { context, audit: databaseAuditSink, outbox: databaseOutboxSink },
      input,
    ),
  );

async function fileRow(id: string) {
  const [row] = await asMigrator(
    (m) => m<{ purpose: string; status: string; key: string; name: string }[]>`
      select purpose, status, key, name from files where id = ${id}`,
  );
  return row;
}

describe('a sheet of labels through the render route', () => {
  it('prints a hub’s bins at the stock size, stores the sheet under its id, once', async () => {
    const job = sheetJob('bin', [f.binB, f.binA]);
    if (job.target.kind !== 'labels') throw new Error('a sheet');
    const body = JSON.stringify(job);
    const response = await call(body);
    expect(response.status).toBe(200);
    expect(PdfRenderResult.parse(await response.json())).toEqual({
      eventId: job.eventId,
      outcome: 'done',
      fileId: job.target.sheetId,
      pages: 2,
      bytes: PDF.length,
    });
    expect(await fileRow(job.target.sheetId)).toEqual({
      purpose: 'label_sheet',
      status: 'ready',
      key: uploadKey(ENTITY, 'label_sheet', job.target.sheetId, 'application/pdf'),
      name: '2 labels.pdf',
    });
    expect(state.sheets).toHaveLength(1);
    const [sheet] = state.sheets;
    expect(sheet?.size).toBe('50x25');
    // In the order asked: bin B's label first.
    const html = sheet?.html ?? '';
    expect(html.indexOf('R01-S02')).toBeGreaterThan(-1);
    expect(html.indexOf('R01-S02')).toBeLessThan(html.indexOf('R01-S01'));
    expect(html).toContain(`Label hub ${tag}`);
    expect(html.match(/<svg/g)).toHaveLength(2);

    const again = await call(body);
    expect(PdfRenderResult.parse(await again.json())).toEqual({
      eventId: job.eventId,
      outcome: 'duplicate',
    });
    expect(state.sheets).toHaveLength(1);
  });

  it('prints only the company’s own serials, and leaves out an archived bin', async () => {
    const serials = sheetJob('serial', [f.serialA, f.serialOther, f.serialB]);
    await renderPdfJob(serials, renderDeps(worker, newId()));
    const html = state.sheets[0]?.html ?? '';
    expect(html).toContain(`LS-${tag}-1`);
    expect(html).toContain(`LS-${tag}-2`);
    expect(html).toContain(`LP-${tag}`);
    expect(html).not.toContain(`LS-${tag}-3`);
    expect(html.match(/<svg/g)).toHaveLength(2);

    await renderPdfJob(sheetJob('bin', [f.archived, f.binA]), renderDeps(worker, newId()));
    expect(state.sheets[1]?.html).not.toContain('R09-S09');
  });

  it('prints a dispatch’s packages on their own stock, and only for their company', async () => {
    const job = sheetJob('package', [f.packageA, f.packageB]);
    await renderPdfJob(job, renderDeps(worker, newId()));
    const [sheet] = state.sheets;
    expect(sheet?.size).toBe('100x50');
    const html = sheet?.html ?? '';
    for (const text of [
      `LC-${tag}`,
      '1 of 2',
      '2 of 2',
      `Receiving hub ${tag}`,
      'Plot 9, Bagru, 303007',
      `Label hub ${tag}`,
    ]) {
      expect(html).toContain(text);
    }
    const other = principalFor('system:workers', [OTHER], { id: SYSTEM_WORKERS_PRINCIPAL_ID });
    await expect(
      renderPdfJob(
        { ...sheetJob('package', [f.packageA]), entityId: OTHER },
        renderDeps(other, newId()),
      ),
    ).rejects.toMatchObject({ details: { reason: 'label_target_missing' } });
  });

  it('refuses, for good, a sheet with nothing the worker may print', async () => {
    const job = sheetJob('serial', [f.serialOther]);
    if (job.target.kind !== 'labels') throw new Error('a sheet');
    const response = await call(JSON.stringify(job));
    expect(response.status).toBe(404);
    expect(response.headers.get('upstash-nonretryable-error')).toBe('true');
    expect(state.sheets).toEqual([]);
    expect(await fileRow(job.target.sheetId)).toBeUndefined();
  });

  it('stores nothing for a principal without files.process, even the Executive', async () => {
    const executive = await createTestPrincipal('executive', [ENTITY]);
    const job = sheetJob('bin', [f.binA]);
    await expect(renderPdfJob(job, renderDeps(executive, newId()))).rejects.toMatchObject({
      code: 'forbidden',
    });
    expect(state.sheets).toEqual([]);
  });
});

describe('Print labels, from the command to the sheet a person opens', () => {
  /** A sheet asked for by the Inventory Manager, and the event its command left for the worker. */
  async function asked(
    labelKind: LabelKind,
    ids: string[],
  ): Promise<{ sheet: LabelSheetDto; event: DeliveredEvent }> {
    const sheet = await askAs(manager, { entityId: ENTITY, labelKind, ids });
    const [row] = await asOutboxPublisher(
      (m) => m<{ id: string; sequence: string; payload_json: Record<string, unknown> }[]>`
        select id, sequence::text, payload_json from outbox_events
         where aggregate_id = ${sheet.sheetId} and type = 'print.labels.requested'`,
    );
    if (row === undefined) throw new Error('no event');
    const event: DeliveredEvent = {
      id: row.id,
      sequence: row.sequence,
      type: 'print.labels.requested',
      entityId: ENTITY,
      aggregateType: 'label_sheet',
      aggregateId: sheet.sheetId,
      payload: { ...row.payload_json, v: 1 },
    };
    return { sheet, event };
  }

  it('stores each kind of label under its own purpose, the packages’ apart from the others', async () => {
    const kinds: [LabelKind, string[], FilePurpose][] = [
      ['serial', [f.serialA], 'label_sheet'],
      ['bin', [f.binA], 'label_sheet'],
      ['package', [f.packageA, f.packageB], 'package_label_sheet'],
    ];
    expect(kinds.map(([kind]) => kind).sort()).toEqual([...LABEL_KINDS].sort());
    for (const [labelKind, ids, purpose] of kinds) {
      const { sheet, event } = await asked(labelKind, ids);
      const result = await deliverEvent(event, { keyValue: memoryKeyValue(), requestId: newId() });
      expect(result, labelKind).toMatchObject({ outcome: 'done' });
      expect(await fileRow(sheet.sheetId), labelKind).toMatchObject({
        purpose,
        status: 'ready',
        key: uploadKey(ENTITY, purpose, sheet.sheetId, 'application/pdf'),
      });
      const read = (who: Principal) =>
        executeQuery(who, {}, (ctx) => getFile(ctx, sheet.sheetId), { name: 'labels.test' });
      expect(await read(manager), labelKind).toMatchObject({ id: sheet.sheetId, purpose });
      expect(
        await read(await createTestPrincipal('store_manager', [ENTITY])),
        labelKind,
      ).toBeUndefined();
    }
  });

  it('prints no other paper under the packages’ purpose, whose files are deleted', () => {
    for (const type of PDF_DOCUMENT_TYPES) {
      expect(documentType(type)?.purpose, type).not.toBe('package_label_sheet');
    }
  });

  it('prints in the process that committed it, and only a stock handler opens the sheet', async () => {
    const { sheet, event } = await asked('serial', [f.serialA]);
    const result = await deliverEvent(event, { keyValue: memoryKeyValue(), requestId: newId() });
    expect(result).toEqual({ eventId: event.id, outcome: 'done' });
    expect(await fileRow(sheet.sheetId)).toMatchObject({ purpose: 'label_sheet', status: 'ready' });
    expect(state.sheets[0]?.html).toContain(`LS-${tag}-1`);
    // The code carries the serial's id alone.
    const { QUIET_ZONE, qrSvg } = await import('../src/print/qr');
    expect(state.sheets[0]?.html).toContain(
      await qrSvg(labelPayload('serial', f.serialA), QUIET_ZONE, {
        dark: labelColors.ink,
        light: labelColors.paper,
      }),
    );

    const read = (who: Principal) =>
      executeQuery(who, {}, (ctx) => getFile(ctx, sheet.sheetId), { name: 'labels.test' });
    expect(await read(manager)).toMatchObject({ id: sheet.sheetId, purpose: 'label_sheet' });
    for (const roleKey of ['store_manager', 'general_manager', 'tele_caller_cc'] as const) {
      expect(await read(await createTestPrincipal(roleKey, [ENTITY])), roleKey).toBeUndefined();
    }
    // The Inventory Manager of another company does not see it either.
    expect(await read(await createTestPrincipal('inventory_manager', [OTHER]))).toBeUndefined();
  });
});

describe('a sheet of package labels once its 30 days are over', () => {
  /** Makes the sheet's file 31 days old. */
  async function aged(sheetId: string): Promise<void> {
    await asMigrator(
      (m) => m`update files set created_at = now() - interval '31 days' where id = ${sheetId}`,
    );
  }
  // `gone`, then `expire`, is what the hourly files sweep does with a sheet past its days.
  const gone = (sheetId: string) => {
    if (state.store === undefined) throw new Error('no store');
    return state.store.delete(uploadKey(ENTITY, 'package_label_sheet', sheetId, 'application/pdf'));
  };
  const bytesOf = (sheetId: string) =>
    state.store?.get(uploadKey(ENTITY, 'package_label_sheet', sheetId, 'application/pdf'));
  const dueNow = () => {
    const bucket = state.store?.bucket ?? '';
    return executeQuery(
      worker,
      { entityIds: [ENTITY] },
      async (ctx) => (await packageLabelsDue(ctx, bucket, new Date(), 500)).map((s) => s.fileId),
      { name: 'labels.test' },
    );
  };
  const expire = (sheetId: string) =>
    executeCommand(worker, { entityIds: [ENTITY], requestId: newId() }, expirePackageLabels, {
      entityId: ENTITY,
      fileIds: [sheetId],
      before: new Date().toISOString(),
    });
  const deletedAt = async (sheetId: string) => {
    const [row] = await asMigrator(
      (m) => m<{ at: Date | null }[]>`select deleted_at as at from files where id = ${sheetId}`,
    );
    return row?.at;
  };

  it('is not printed or stored again by its own job delivered late', async () => {
    const job = sheetJob('package', [f.packageA, f.packageB]);
    if (job.target.kind !== 'labels') throw new Error('a sheet');
    const { sheetId } = job.target;
    await renderPdfJob(job, renderDeps(worker, newId()));
    expect(state.sheets).toHaveLength(1);
    await aged(sheetId);
    await gone(sheetId);
    expect(await expire(sheetId)).toEqual({ deleted: 1 });
    const at = await deletedAt(sheetId);
    expect(at).toBeInstanceOf(Date);

    // The job again, straight to the renderer and through the route the queue calls.
    expect(await renderPdfJob(job, renderDeps(worker, newId()))).toMatchObject({ fileId: sheetId });
    expect((await call(JSON.stringify({ ...job, eventId: newId() }))).status).toBe(200);
    expect(state.sheets).toHaveLength(1);
    expect(await bytesOf(sheetId)).toBeUndefined();
    expect(await deletedAt(sheetId)).toEqual(at);
    expect(await fileRow(sheetId)).toMatchObject({ status: 'ready' });
  });

  it('is printed anew, with days of its own, when the labels are asked for again', async () => {
    const ask = async () => {
      const sheet = await askAs(manager, {
        entityId: ENTITY,
        labelKind: 'package',
        ids: [f.packageA],
      });
      const job = { ...sheetJob('package', [f.packageA]) };
      await renderPdfJob(
        { ...job, target: { ...job.target, sheetId: sheet.sheetId } as typeof job.target },
        renderDeps(worker, newId()),
      );
      return sheet.sheetId;
    };
    const first = await ask();
    await aged(first);
    // Asked for again before the sweep came to the first: two files, each with its own days.
    const second = await ask();
    expect(second).not.toBe(first);
    const due = await dueNow();
    expect(due).toContain(first);
    expect(due).not.toContain(second);
    await gone(first);
    expect(await expire(first)).toEqual({ deleted: 1 });
    expect(await bytesOf(first)).toBeUndefined();
    expect(await bytesOf(second)).toBeDefined();

    // And once the first is gone, a third is a new file again.
    const third = await ask();
    expect(await deletedAt(third)).toBeNull();
    expect(await bytesOf(third)).toBeDefined();
    expect(await dueNow()).not.toContain(third);
  });
});

describe('a sheet of package labels whose bytes and record part', () => {
  const store = () => {
    if (state.store === undefined) throw new Error('no store');
    return state.store;
  };
  const silent = { log: () => undefined };
  const keyOf = (id: string, purpose: 'package_label_sheet' | 'label_sheet' | 'challan_pdf') =>
    uploadKey(ENTITY, purpose, id, 'application/pdf');
  const ageBy = (id: string, age: string) =>
    asMigrator((m) => m`update files set created_at = now() - ${age}::interval where id = ${id}`);
  /** The hourly files sweep's two steps that touch such a sheet. */
  const sweep = async (from = store()) => {
    const call = { store: from, requestId: newId(), logger: silent };
    const { packageLabels } = await sweepRetiredFiles(call);
    await sweepAbandonedUploads(call);
    return packageLabels;
  };
  const sheetIdOf = (job: PdfRenderJob) => {
    if (job.target.kind !== 'labels') throw new Error('a sheet');
    return job.target.sheetId;
  };
  /** A process that is gone marks nothing either. */
  const unmarked = (id: string) =>
    asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`select set_config('app.permissions', 'files.process:entity', true)`;
        await tx`update files set delete_refused_since = null where id = ${id}`;
      }),
    );
  /** A render whose process dies once the store has the bytes, before the record. */
  const cut = async () => {
    const job = sheetJob('package', [f.packageA]);
    const dying: FileStore = {
      ...store(),
      // The process is gone: nothing after the bytes happens, the clean-up included.
      head: () => Promise.reject(new Error('the process died')),
      get: () => Promise.reject(new Error('the process died')),
      delete: () => Promise.reject(new Error('the process died')),
    };
    await expect(
      renderPdfJob(job, { ...renderDeps(worker, newId()), store: dying, logger: silent }),
    ).rejects.toThrow('the process died');
    const id = sheetIdOf(job);
    await unmarked(id);
    expect(await store().get(keyOf(id, 'package_label_sheet'))).toBeDefined();
    expect(await fileRow(id)).toMatchObject({ status: 'pending' });
    return { job, id };
  };

  it('deletes what it stored when the record fails, and the next delivery prints it', async () => {
    const job = sheetJob('package', [f.packageA]);
    const id = sheetIdOf(job);
    state.recordFails = 'before';
    await expect(renderPdfJob(job, renderDeps(worker, newId()))).rejects.toThrow(
      'the record failed',
    );
    expect(await store().get(keyOf(id, 'package_label_sheet'))).toBeUndefined();
    // Its row stands, and nobody can open it.
    expect(await fileRow(id)).toMatchObject({ status: 'pending' });

    state.recordFails = undefined;
    await renderPdfJob(job, renderDeps(worker, newId()));
    expect(await store().get(keyOf(id, 'package_label_sheet'))).toBeDefined();
    expect(await fileRow(id)).toMatchObject({ status: 'ready' });
  });

  it('keeps the bytes of a sheet that was recorded though the answer was lost', async () => {
    const job = sheetJob('package', [f.packageB]);
    const id = sheetIdOf(job);
    state.recordFails = 'after';
    await expect(renderPdfJob(job, renderDeps(worker, newId()))).rejects.toThrow(
      'the answer was lost',
    );
    expect(await fileRow(id)).toMatchObject({ status: 'ready' });
    expect(await store().get(keyOf(id, 'package_label_sheet'))).toBeDefined();
  });

  it('is deleted by the sweep a day later when the process died between the two, and no other', async () => {
    const [old, young] = [await cut(), await cut()];
    await ageBy(old.id, '25 hours');
    await ageBy(young.id, '23 hours');
    // A sheet with its record, and other papers' bytes: a challan's, a serial sheet's, and a key
    // of another folder no row names.
    const kept = sheetJob('package', [f.packageB]);
    await renderPdfJob(kept, renderDeps(worker, newId()));
    await ageBy(sheetIdOf(kept), '25 hours');
    const serials = sheetJob('serial', [f.serialA]);
    await renderPdfJob(serials, renderDeps(worker, newId()));
    await ageBy(sheetIdOf(serials), '400 days');
    const challan = keyOf(newId(), 'challan_pdf');
    await store().put(challan, PDF, 'application/pdf');

    await sweep();
    expect(await store().get(keyOf(old.id, 'package_label_sheet'))).toBeUndefined();
    expect(await fileRow(old.id)).toMatchObject({ status: 'rejected' });
    for (const key of [
      keyOf(young.id, 'package_label_sheet'),
      keyOf(sheetIdOf(kept), 'package_label_sheet'),
      keyOf(sheetIdOf(serials), 'label_sheet'),
      challan,
    ]) {
      expect(await store().get(key), key).toBeDefined();
    }
    expect(await fileRow(young.id)).toMatchObject({ status: 'pending' });

    // Its job, delivered after that, prints and stores nothing; the young one's still does its work.
    state.sheets.length = 0;
    await renderPdfJob(old.job, renderDeps(worker, newId()));
    expect(state.sheets).toHaveLength(0);
    expect(await store().get(keyOf(old.id, 'package_label_sheet'))).toBeUndefined();
    await renderPdfJob(young.job, renderDeps(worker, newId()));
    expect(await fileRow(young.id)).toMatchObject({ status: 'ready' });
  });

  it('still goes after its 30 days when the store refused it that day', async () => {
    const { id } = await cut();
    await ageBy(id, '25 hours');
    const refusing: FileStore = {
      ...store(),
      delete: () => Promise.reject(new Error('the store is down')),
    };
    await sweep(refusing);
    expect(await fileRow(id)).toMatchObject({ status: 'rejected' });
    expect(await store().get(keyOf(id, 'package_label_sheet'))).toBeDefined();
    await ageBy(id, '31 days');
    expect((await sweep()).deleted).toBeGreaterThanOrEqual(1);
    expect(await store().get(keyOf(id, 'package_label_sheet'))).toBeUndefined();
  });
});
