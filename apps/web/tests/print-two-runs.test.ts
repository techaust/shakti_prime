import {
  newId,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type PdfRenderJob,
  type Principal,
} from '@shakti/contracts';
import {
  asMigrator,
  closeDb,
  createTestPrincipal,
  principalFor,
  testTag,
} from '@shakti/db/testing';
import { memoryFileStore, sha256Hex, uploadKey, type FileStore } from '@shakti/domain';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as Domain from '@shakti/domain';
import type { PrintRenderer } from '../src/print/renderer';
import type { RenderDeps } from '../src/workers/pdf/render-job';

/*
 * One job delivered twice at the same moment (docs/04-architecture.md §9): two real runs of the
 * render worker, each on connections of its own to the real database, over one store. Whatever
 * order their steps fall in, no sheet is ever `ready` with no bytes, and none lies in the store
 * with no row. The renderer is a stand-in that prints other bytes on every run, as Chromium does.
 */

/** What happens to a run on its way: by the request id it runs under. */
interface Hooks {
  /** Waited for before the run's own record that makes the sheet ready. */
  beforeRecord?: () => Promise<void>;
  /** The record that makes the sheet ready fails before it writes. */
  recordFails?: boolean;
}
const state = vi.hoisted(() => ({ hooks: new Map<string, Hooks>() }));

vi.mock('@shakti/domain', async (importOriginal) => {
  const real = await importOriginal<typeof Domain>();
  const executeCommand: typeof real.executeCommand = async (principal, scope, command, ...rest) => {
    const [input] = rest;
    const hooks = state.hooks.get(scope.requestId ?? '');
    if (
      hooks !== undefined &&
      command.name === 'files.document.record' &&
      !(typeof input === 'object' && input !== null && 'awaitingBytes' in input)
    ) {
      await hooks.beforeRecord?.();
      if (hooks.recordFails === true) throw new Error('the record failed');
    }
    return real.executeCommand(principal, scope, command, ...rest);
  };
  return { ...real, executeCommand };
});

const { renderPdfJob } = await import('../src/workers/pdf/render-job');

const ENTITY = 2;
const silent = { log: () => undefined };
let worker: Principal;
const tag = testTag(8).toUpperCase();
const packages = [newId(), newId()];

beforeAll(async () => {
  worker = principalFor('system:workers', [ENTITY], { id: SYSTEM_WORKERS_PRINCIPAL_ID });
  const by = (await createTestPrincipal('executive')).id;
  const [from, to, dispatch] = [newId(), newId(), newId()];
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into warehouses (id, code, name, kind, address, state_code, pin_code, created_by) values
        (${from}, ${`T${tag}`}, ${`Two runs hub ${tag}`}, 'godown', 'Plot 1', '08', '302001', ${by}),
        (${to}, ${`U${tag}`}, ${`Two runs other ${tag}`}, 'godown', 'Plot 9', '08', '303007', ${by})`;
      const [last] = await tx<{ no: number }[]>`
        select coalesce(max(dispatch_no), 0)::int as no from dispatches where entity_id = ${ENTITY}`;
      await tx`insert into dispatches (id, entity_id, dispatch_no, kind, from_warehouse_id, to_warehouse_id,
                                       state, created_by, updated_by)
        values (${dispatch}, ${ENTITY}, ${(last?.no ?? 0) + 1}, 'transfer', ${from}, ${to}, 'ready', ${by}, ${by})`;
      await tx`insert into delivery_challans (id, entity_id, dispatch_id, challan_no, fy, seq, created_by)
        values (${newId()}, ${ENTITY}, ${dispatch}, ${`TC-${tag}`}, '2096-97',
                ${1 + Math.floor(Math.random() * 2_000_000_000)}, ${by})`;
      for (const [i, id] of packages.entries()) {
        await tx`insert into dispatch_packages (id, entity_id, dispatch_id, package_no, lines, created_by)
          values (${id}, ${ENTITY}, ${dispatch}, ${i + 1},
                  ${tx.json([{ lineId: newId(), qty: '1.000' }])}, ${by})`;
      }
    }),
  );
});
afterAll(closeDb);
beforeEach(() => {
  state.hooks.clear();
});

let printed = 0;
/** A one-page PDF no other run prints. */
function page(): Buffer {
  printed += 1;
  return Buffer.from(
    `%PDF-1.4\n1 0 obj << /Type /Page >> endobj\n% run ${String(printed)}\n%%EOF\n`,
  );
}

function depsOf(store: FileStore, hooks: Hooks = {}): RenderDeps {
  const requestId = newId();
  state.hooks.set(requestId, hooks);
  const renderer: PrintRenderer = {
    renderPdf: () => Promise.resolve(page()),
    renderLabel: () => Promise.resolve(page()),
    renderImage: () => Promise.reject(new Error('no images here')),
    connected: () => true,
    close: () => Promise.resolve(),
  };
  return {
    principal: worker,
    requestId,
    store,
    cipher: undefined,
    renderer: () => Promise.resolve(renderer),
    hosted: false,
    logger: silent,
  };
}

function sheet(): { job: PdfRenderJob; id: string; key: string } {
  const id = newId();
  const job: PdfRenderJob = {
    eventId: newId(),
    entityId: ENTITY,
    target: { kind: 'labels', sheetId: id, labelKind: 'package', size: '100x50', ids: packages },
  };
  return { job, id, key: uploadKey(ENTITY, 'package_label_sheet', id, 'application/pdf') };
}

async function rowOf(id: string) {
  const [row] = await asMigrator(
    (m) => m<{ status: string; size: number; sha256: string }[]>`
      select status, size, sha256 from files where id = ${id}`,
  );
  return row;
}

/** What must hold whenever nothing runs: a ready sheet has its bytes, and bytes have a row. */
async function expectWhole(store: FileStore, id: string, key: string, note: string) {
  const [row, bytes] = [await rowOf(id), await store.get(key)];
  if (row?.status === 'ready') {
    expect(bytes, `${note}: a ready sheet with no bytes`).toBeDefined();
    expect(sha256Hex(bytes ?? new Uint8Array()), `${note}: other bytes than recorded`).toBe(
      row.sha256,
    );
  }
  if (bytes !== undefined) expect(row, `${note}: bytes with no row`).toBeDefined();
}

const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

function gate(): { open: () => void; opened: Promise<void> } {
  let open: () => void = () => undefined;
  const opened = new Promise<void>((done) => {
    open = done;
  });
  return { open, opened };
}

/** A minute goes by, in which the store may still carry out a deletion it did not answer. */
const aMinuteLater = (id: string) =>
  asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`select set_config('app.permissions', 'files.process:entity', true)`;
      await tx`update files set delete_refused_since = now() - interval '61 seconds'
                where id = ${id} and delete_refused_since is not null`;
    }),
  );

describe('a paper the store lost', () => {
  it('is printed again by the next delivery, though its row stood ready', async () => {
    const store = memoryFileStore();
    const { job, id, key } = sheet();
    await renderPdfJob(job, depsOf(store));
    const first = await rowOf(id);
    expect(first).toMatchObject({ status: 'ready' });
    // A deletion that was ended at its limit, and that the store carried out all the same.
    await store.delete(key);
    await renderPdfJob(job, depsOf(store));
    expect(await rowOf(id)).toMatchObject({ status: 'ready' });
    expect((await rowOf(id))?.sha256).not.toBe(first?.sha256);
    await expectWhole(store, id, key, 'printed again');
  });

  it('waits a minute after a deletion the store did not answer, for it may still come', async () => {
    const store = memoryFileStore();
    const { job, id, key } = sheet();
    const silentStore: FileStore = {
      ...store,
      delete: () => Promise.reject(new Error('no answer')),
    };
    await expect(renderPdfJob(job, depsOf(silentStore, { recordFails: true }))).rejects.toThrow(
      'the record failed',
    );
    await expect(renderPdfJob(job, depsOf(store))).rejects.toMatchObject({
      code: 'integration_unavailable',
    });
    expect(await rowOf(id)).toMatchObject({ status: 'pending' });
    await store.delete(key);
    await aMinuteLater(id);
    await renderPdfJob(job, depsOf(store));
    expect(await rowOf(id)).toMatchObject({ status: 'ready' });
    await expectWhole(store, id, key, 'a minute later');
  });
});

describe('two runs of one print job beside each other', () => {
  it('leave the second’s sheet whole when the first drops its bytes just before the second’s record', async () => {
    const store = memoryFileStore();
    const { job, id, key } = sheet();
    const [secondStored, firstDone] = [gate(), gate()];
    const second = renderPdfJob(
      job,
      depsOf(store, {
        beforeRecord: async () => {
          secondStored.open();
          await firstDone.opened;
        },
      }),
    );
    await secondStored.opened;
    await expect(renderPdfJob(job, depsOf(store, { recordFails: true }))).rejects.toThrow(
      'the record failed',
    );
    firstDone.open();
    await second;
    expect(await rowOf(id)).toMatchObject({ status: 'ready' });
    await expectWhole(store, id, key, 'first order');
  });

  it('leave it whole when the first has read the row and its deletion comes after the second’s record', async () => {
    const store = memoryFileStore();
    const { job, id, key } = sheet();
    const [deleting, secondDone] = [gate(), gate()];
    // The store takes its time over the deletion: until the second run is done, or for a second
    // when the second waits for this very deletion.
    const slow: FileStore = {
      ...store,
      delete: async (k) => {
        deleting.open();
        await Promise.race([secondDone.opened, pause(1_000)]);
        await store.delete(k);
      },
    };
    const first = renderPdfJob(job, depsOf(slow, { recordFails: true })).catch(() => undefined);
    await deleting.opened;
    await renderPdfJob(job, depsOf(store));
    secondDone.open();
    await first;
    expect(await rowOf(id)).toMatchObject({ status: 'ready' });
    await expectWhole(store, id, key, 'second order');
  });

  it('never leave a ready sheet with no bytes, in 120 random orders', async () => {
    const seed = Number(process.env.TWO_RUNS_SEED ?? Date.now() % 2_147_483_647);
    // eslint-disable-next-line no-console -- the seed brings a failing order back
    console.info(`print-two-runs: TWO_RUNS_SEED=${String(seed)}`);
    let s = seed;
    // A small generator of its own (mulberry32), so a seed gives the same choices again.
    const random = () => {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
    };
    const wait = () => pause(Math.floor(random() * 12));
    let ready = 0;
    for (let round = 0; round < 120; round += 1) {
      const store = memoryFileStore();
      const { job, id, key } = sheet();
      const slow: FileStore = {
        ...store,
        put: async (...args) => {
          await wait();
          await store.put(...args);
        },
        get: async (k) => {
          const bytes = await store.get(k);
          await wait();
          return bytes;
        },
        delete: async (k) => {
          await wait();
          // Now and then the store refuses.
          if (random() < 0.1) throw new Error('the store refused');
          await store.delete(k);
          await wait();
        },
      };
      const run = async (fails: boolean) => {
        await wait();
        await renderPdfJob(job, depsOf(slow, { recordFails: fails, beforeRecord: wait })).catch(
          () => undefined,
        );
      };
      await Promise.all([run(random() < 0.7), run(random() < 0.4)]);
      const note = `seed ${String(seed)}, round ${String(round)}`;
      await expectWhole(store, id, key, note);
      // The queue delivers it once more, and then the sheet stands.
      await aMinuteLater(id);
      await renderPdfJob(job, depsOf(store));
      expect(await rowOf(id), note).toMatchObject({ status: 'ready' });
      await expectWhole(store, id, key, note);
      ready += 1;
    }
    expect(ready).toBe(120);
  }, 120_000);
});
