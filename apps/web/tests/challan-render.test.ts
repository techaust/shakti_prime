import {
  newId,
  SYSTEM_WORKERS_PRINCIPAL_ID,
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
  cancelDispatch,
  databaseAuditSink,
  databaseOutboxSink,
  localDiskFileStore,
  runCommand,
  type FileStore,
} from '@shakti/domain';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import en from '../messages/en.json';
import type { PrintRenderer } from '../src/print/renderer';
import type { renderDeps } from '../src/workers/pdf/deps';
import { renderPdfJob } from '../src/workers/pdf/render-job';

// D2's challan through the render worker when its dispatch is cancelled (docs/03-roadmap-appendix/
// phase3.md §7.2): the events, the loader, the commands and the database are real; Chromium is a
// stand-in that keeps the page and the foot it was given.

/** A PDF of one page as Chromium writes its page objects. */
const PDF = new TextEncoder().encode(
  '%PDF-1.4\n1 0 obj << /Type /Pages /Count 1 >> endobj\n2 0 obj << /Type /Page >> endobj\n%%EOF\n',
);

const ENTITY = 2;
const tag = testTag(8).toUpperCase();
const hub = newId();
const otherHub = newId();
const pages: { html: string; foot: string }[] = [];

let dir: string;
let store: FileStore;
let manager: Principal;

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'shakti-challan-pdf-'));
  store = localDiskFileStore(dir, {
    signing: { secret: 'challan suite signing phrase', url: (t) => `http://localhost:3000/${t}` },
  });
  manager = await createTestPrincipal('inventory_manager', [ENTITY]);
  await asMigrator(
    (m) => m`insert into warehouses (id, code, name, kind, state_code, pin_code, created_by) values
      (${hub}, ${`C${tag}`}, ${`Challan hub ${tag}`}, 'godown', '08', '302001', ${manager.id}),
      (${otherHub}, ${`R${tag}`}, ${`Challan receiver ${tag}`}, 'godown', '08', '302002', ${manager.id})`,
  );
});

afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
  await closeOutboxDb();
  await closeDb();
});

beforeEach(() => {
  pages.length = 0;
});

/** The render worker's parts, with Chromium replaced. */
function deps(): ReturnType<typeof renderDeps> {
  const renderer: PrintRenderer = {
    renderPdf: (html, options) => {
      pages.push({ html, foot: options?.footerTemplate ?? '' });
      return Promise.resolve(Buffer.from(PDF));
    },
    renderLabel: () => Promise.reject(new Error('no labels here')),
    renderImage: () => Promise.reject(new Error('no images here')),
    connected: () => true,
    close: () => Promise.resolve(),
  };
  return {
    principal: principalFor('system:workers', [ENTITY], { id: SYSTEM_WORKERS_PRINCIPAL_ID }),
    requestId: newId(),
    store,
    cipher: undefined,
    renderer: () => Promise.resolve(renderer),
    hosted: false,
  };
}

/** A transfer made ready, its challan numbered. */
async function readyTransfer(): Promise<{ dispatchId: string; challanId: string }> {
  const dispatchId = newId();
  const challanId = newId();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into dispatches (id, entity_id, dispatch_no, kind, from_warehouse_id,
                                       to_warehouse_id, state, created_by, updated_by)
        select ${dispatchId}, ${ENTITY}, coalesce(max(dispatch_no), 0) + 1, 'transfer', ${hub},
               ${otherHub}, 'ready', ${manager.id}, ${manager.id}
          from dispatches where entity_id = ${ENTITY}`;
      await tx`insert into delivery_challans (id, entity_id, dispatch_id, challan_no, fy, seq, created_by)
        values (${challanId}, ${ENTITY}, ${dispatchId}, ${`CR-${challanId}`}, '2097-98',
                ${1 + Math.floor(Math.random() * 2_000_000_000)}, ${manager.id})`;
    }),
  );
  return { dispatchId, challanId };
}

const jobOf = (challanId: string, version: number): PdfRenderJob => ({
  eventId: newId(),
  entityId: ENTITY,
  target: {
    kind: 'document',
    documentType: 'delivery_challan',
    documentId: challanId,
    version,
  },
});

const cancel = (dispatchId: string) =>
  asPrincipal(manager, (context) =>
    runCommand(
      cancelDispatch,
      { context, audit: databaseAuditSink, outbox: databaseOutboxSink },
      { entityId: ENTITY, dispatchId, reason: 'office words only' },
    ),
  );

/** The versions of the challan the dispatch's events ask the worker to print. */
const askedFor = (dispatchId: string) =>
  asOutboxPublisher(
    (m) => m<{ version: number; documentId: string }[]>`
      select (payload_json ->> 'version')::int as version, payload_json ->> 'documentId' as "documentId"
        from outbox_events
       where aggregate_id = ${dispatchId} and type = 'print.document.requested'
       order by sequence`,
  );

async function filesOf(challanId: string) {
  const [row] = await asMigrator(
    (m) => m<{ first: string | null; marked: string | null; ready: number }[]>`
      select c.pdf_file_id as first, c.cancelled_pdf_file_id as marked,
             (select count(*)::int from files f where f.status = 'ready'
                 and f.id in (c.pdf_file_id, c.cancelled_pdf_file_id)) as ready
        from delivery_challans c where c.id = ${challanId}`,
  );
  return row;
}

describe('the challan of a cancelled dispatch', () => {
  it('is printed again, marked cancelled on every page, and both files are kept', async () => {
    const { dispatchId, challanId } = await readyTransfer();
    await renderPdfJob(jobOf(challanId, 1), deps());
    const before = await filesOf(challanId);
    expect(before).toMatchObject({ first: expect.any(String) as unknown, marked: null, ready: 1 });

    await cancel(dispatchId);
    expect(await askedFor(dispatchId)).toEqual([{ version: 2, documentId: challanId }]);
    await renderPdfJob(jobOf(challanId, 2), deps());
    const after = await filesOf(challanId);
    expect(after).toEqual({
      first: before?.first,
      marked: expect.any(String) as unknown,
      ready: 2,
    });
    expect(after?.marked).not.toBe(after?.first);

    expect(pages).toHaveLength(2);
    expect(pages[0]?.html).not.toContain(en.print.challan.cancelledNote);
    expect(pages[0]?.foot).not.toContain('Cancelled');
    expect(pages[1]?.html).toContain(en.print.challan.cancelledNote);
    expect(pages[1]?.html).toMatch(/Cancelled on \d{2}-\d{2}-\d{4}/);
    expect(pages[1]?.foot).toMatch(/Cancelled on \d{2}-\d{2}-\d{4}/);
    expect(pages[1]?.html).not.toContain('office words only');

    // The cancel's event again, under a new id, finds the stored file and prints nothing more.
    await renderPdfJob(jobOf(challanId, 2), deps());
    expect(pages).toHaveLength(2);
    expect(await filesOf(challanId)).toEqual(after);
  });

  it('prints only the marked one when the cancel came before the first was printed', async () => {
    const { dispatchId, challanId } = await readyTransfer();
    await cancel(dispatchId);
    expect(await renderPdfJob(jobOf(challanId, 1), deps())).toMatchObject({ pages: 0, bytes: 0 });
    expect(pages).toEqual([]);
    await renderPdfJob(jobOf(challanId, 2), deps());
    expect(pages).toHaveLength(1);
    expect(await filesOf(challanId)).toMatchObject({ first: null, ready: 1 });
  });

  it('refuses the marked challan of a dispatch that still stands', async () => {
    const { challanId } = await readyTransfer();
    await expect(renderPdfJob(jobOf(challanId, 2), deps())).rejects.toMatchObject({
      code: 'not_found',
    });
    expect(pages).toEqual([]);
    expect(await filesOf(challanId)).toMatchObject({ first: null, marked: null });
  });
});
