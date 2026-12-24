import {
  newId,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type DeliveredEvent,
  type PdfRenderJob,
  type Principal,
  type ProformaDto,
} from '@shakti/contracts';
import { closeOutboxDb } from '@shakti/db/outbox';
import {
  asMigrator,
  asOutboxPublisher,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  inLetters,
  principalFor,
  testTag,
  tierId,
} from '@shakti/db/testing';
import {
  cancelProforma,
  databaseAuditSink,
  databaseOutboxSink,
  issueProforma,
  localDiskFileStore,
  readOrderPayments,
  runCommand,
  type AnyCommand,
  type FileStore,
} from '@shakti/domain';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import en from '../messages/en.json';
import type { PrintRenderer } from '../src/print/renderer';
import type { renderDeps } from '../src/workers/pdf/deps';
import { renderJobOf } from '../src/workers/pdf/job';
import { renderPdfJob } from '../src/workers/pdf/render-job';

// FN1's proforma through the render worker when it is cancelled (docs/03-roadmap-appendix/phase5.md
// §6.1): the commands, their events, the loader and the database are real; Chromium is a stand-in
// that keeps the page it was given and can be held in the middle of a print, so that two prints of
// one proforma end in the order a test chooses.

/** A PDF of one page as Chromium writes its page objects. */
const PDF = new TextEncoder().encode(
  '%PDF-1.4\n1 0 obj << /Type /Pages /Count 1 >> endobj\n2 0 obj << /Type /Page >> endobj\n%%EOF\n',
);

const ENTITY = 3;
const pages: string[] = [];

let dir: string;
let store: FileStore;
let accounts: Principal;
let itemId: string;
let rateId: string;

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'shakti-proforma-pdf-'));
  store = localDiskFileStore(dir, {
    signing: { secret: 'proforma suite signing phrase', url: (t) => `http://localhost:3000/${t}` },
  });
  accounts = await createTestPrincipal('accounts', [ENTITY]);
  itemId = newId();
  rateId = newId();
  const sku = `PR-${testTag(8).toUpperCase()}`;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into items (id, sku, name, category, hsn, unit, is_dcr, specs_json)
        values (${itemId}, ${sku}, 'proforma print cable', 'cable', '8544', 'metre', false, '{}'::jsonb)`;
      await tx`insert into tax_rates (id, item_id, rate_pct, effective_from, source_ref)
        values (${rateId}, ${itemId}, 18.00, '2026-04-01', 'proforma print test')`;
    }),
  );
});

afterAll(async () => {
  // The run's own item leaves the catalogue, which the field app's suites read whole.
  await asMigrator((m) => m`update items set archived_at = now() where id = ${itemId}`);
  await rm(dir, { recursive: true, force: true });
  await closeOutboxDb();
  await closeDb();
});

beforeEach(() => {
  pages.length = 0;
});

/** The render worker's parts, with Chromium replaced; `meanwhile` runs in the middle of a print. */
function deps(meanwhile?: () => Promise<void>): ReturnType<typeof renderDeps> {
  const renderer: PrintRenderer = {
    renderPdf: async (html) => {
      pages.push(html);
      await meanwhile?.();
      return Buffer.from(PDF);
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

function run<T>(who: Principal, command: AnyCommand, input: unknown): Promise<T> {
  return asPrincipal(who, (context) =>
    runCommand(command, { context, audit: databaseAuditSink, outbox: databaseOutboxSink }, input),
  ) as Promise<T>;
}

/** A proforma issued by Accounts from a dealer's confirmed order of ₹1,180, no payment planned. */
async function issued(): Promise<{ id: string; orderId: string }> {
  const orderId = newId();
  const account = newId();
  const by = accounts.id;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into accounts (id, type, name, created_by)
        values (${account}, 'dealer', 'Proforma print dealer', ${by})`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
        values (${newId()}, ${account}, ${ENTITY}, ${by}, ${by})`;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id,
                 place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst, tax_total,
                 round_off, grand_total, confirmed_at, confirmed_by, created_by)
        values (${orderId}, ${ENTITY}, ${`PR/SO/2026-27/${inLetters(orderId.slice(-8))}`}, '2026-27',
                ${account}, 'dealer', ${tierId('dealer')}, '08', 'intra', 'confirmed', 1000.00, 90.00,
                90.00, 0, 180.00, 0, 1180.00, now(), ${by}, ${by})`;
      await tx`insert into sales_order_lines (id, entity_id, sales_order_id, position, item_id, sku,
                 description, unit, qty, unit_price, hsn, tax_rate_id, tax_rate_pct, taxable_value,
                 cgst, sgst, igst, line_total)
        select ${newId()}, ${ENTITY}, ${orderId}, 1, i.id, i.sku, i.name, 'metre', 10, 100.00, '8544',
               ${rateId}, 18.00, 1000.00, 90.00, 90.00, 0, 1180.00
          from items i where i.id = ${itemId}`;
    }),
  );
  const proforma = await run<ProformaDto>(accounts, issueProforma, { entityId: ENTITY, orderId });
  return { id: proforma.id, orderId };
}

const cancel = (proformaId: string) =>
  run(accounts, cancelProforma, { entityId: ENTITY, proformaId, reason: 'office words only' });

/** The jobs of the proforma's own events, oldest first: the first print, then the marked one's. */
async function jobsOf(proformaId: string): Promise<PdfRenderJob[]> {
  const rows = await asOutboxPublisher(
    (m) => m<{ id: string; payload: Record<string, unknown> }[]>`
      select id, payload_json as payload from outbox_events
       where aggregate_id = ${proformaId} and type = 'print.document.requested'
       order by sequence`,
  );
  return rows.map((row) =>
    renderJobOf({ id: row.id, entityId: ENTITY, payload: row.payload } as DeliveredEvent),
  );
}

/** The file the proforma names, and the one the Payments tab offers to open. */
async function opens(proforma: { id: string; orderId: string }) {
  const [row] = await asMigrator(
    (m) => m<{ named: string | null }[]>`
      select pdf_file_id as named from proformas where id = ${proforma.id}`,
  );
  const tab = await asPrincipal(accounts, (ctx) =>
    readOrderPayments(ctx, { entityId: ENTITY, orderId: proforma.orderId }),
  );
  return { named: row?.named, offered: tab.proformas[0]?.pdfFileId };
}

const asksToPay = (page: string | undefined) => page?.includes(en.print.proforma.pay.total);
const saysCancelled = (page: string | undefined) =>
  /Cancelled on \d{2}-\d{2}-\d{4}/.test(page ?? '');

describe('the PDF of a cancelled proforma', () => {
  it('is the marked one, though the first print ends after it', async () => {
    const proforma = await issued();
    const [first] = await jobsOf(proforma.id);
    if (first === undefined) throw new Error('no first print');
    let marked: PdfRenderJob | undefined;
    // Chromium is still at the first print when Accounts cancel and the marked one is done.
    await renderPdfJob(
      first,
      deps(async () => {
        await cancel(proforma.id);
        marked = (await jobsOf(proforma.id))[1];
        if (marked === undefined) throw new Error('no marked print');
        await renderPdfJob(marked, deps());
      }),
    );
    expect(pages.map((p) => [asksToPay(p), saysCancelled(p)])).toEqual([
      [true, false],
      [false, true],
    ]);
    const expected = { named: marked?.eventId, offered: marked?.eventId };
    expect(await opens(proforma)).toEqual(expected);
    // Each event delivered again is done at once: nothing printed, nothing replaced, no failure.
    await renderPdfJob(first, deps());
    if (marked !== undefined) await renderPdfJob(marked, deps());
    expect(pages).toHaveLength(2);
    expect(await opens(proforma)).toEqual(expected);
  });

  it('is not offered until the marked one is printed, when the first print ends after the cancel', async () => {
    const proforma = await issued();
    const [first] = await jobsOf(proforma.id);
    if (first === undefined) throw new Error('no first print');
    await renderPdfJob(
      first,
      deps(async () => {
        await cancel(proforma.id);
      }),
    );
    // The paper that asks for payment is never the cancelled proforma's.
    expect(await opens(proforma)).toEqual({ named: null, offered: null });
    const marked = (await jobsOf(proforma.id))[1];
    if (marked === undefined) throw new Error('no marked print');
    await renderPdfJob(marked, deps());
    expect(await opens(proforma)).toEqual({ named: marked.eventId, offered: marked.eventId });
  });

  it('takes the place of the first, which its event delivered again does not bring back', async () => {
    const proforma = await issued();
    const [first] = await jobsOf(proforma.id);
    if (first === undefined) throw new Error('no first print');
    await renderPdfJob(first, deps());
    expect(await opens(proforma)).toEqual({ named: first.eventId, offered: first.eventId });
    await cancel(proforma.id);
    expect((await opens(proforma)).offered).toBeNull();
    const marked = (await jobsOf(proforma.id))[1];
    if (marked === undefined) throw new Error('no marked print');
    await renderPdfJob(marked, deps());
    await renderPdfJob(first, deps());
    expect(pages).toHaveLength(2);
    expect(await opens(proforma)).toEqual({ named: marked.eventId, offered: marked.eventId });
  });

  it('is the only one printed when the cancel came before the first print', async () => {
    const proforma = await issued();
    await cancel(proforma.id);
    const [first, marked] = await jobsOf(proforma.id);
    if (first === undefined || marked === undefined) throw new Error('two prints are asked for');
    expect(await renderPdfJob(first, deps())).toMatchObject({ pages: 0, bytes: 0 });
    expect(pages).toEqual([]);
    await renderPdfJob(marked, deps());
    expect(pages.map(saysCancelled)).toEqual([true]);
    expect(await opens(proforma)).toEqual({ named: marked.eventId, offered: marked.eventId });
  });
});
