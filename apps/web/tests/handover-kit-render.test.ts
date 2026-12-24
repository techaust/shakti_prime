import {
  newId,
  PdfRenderResult,
  type DeliveredEvent,
  type PdfRenderJob,
  type Principal,
} from '@shakti/contracts';
import { closeOutboxDb } from '@shakti/db/outbox';
import {
  asMigrator,
  asOutboxPublisher,
  asPrincipal,
  closeDb,
  createTestTeam,
  createTestUser,
  inLetters,
  principalFor,
  tierId,
} from '@shakti/db/testing';
import {
  completeProject,
  databaseAuditSink,
  databaseOutboxSink,
  localDiskFileStore,
  prepareHandoverKit,
  runCommand,
  uploadKey,
  type AnyCommand,
  type FileStore,
} from '@shakti/domain';
import { createHash, createHmac } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../messages/en.json';
import type { PrintRenderer } from '../src/print/renderer';

// J11's handover kit through the render worker (ADR 0009, docs/03-roadmap-appendix/phase4.md
// §9.1): the render route, the loader, the attach command and the database are real; Chromium is
// a stand-in that keeps the page it was given (the security suite runs where no browser is
// installed). A completed project's handover asks for its kit; the worker prints it, records the
// file, attaches it to the handover and emits `projects.handover.kit_ready`; a repeated delivery
// records one file.
interface RenderState {
  store: FileStore | undefined;
  pages: string[];
  /** Runs once in the middle of the next print, while Chromium is still at it. */
  meanwhile: (() => Promise<void>) | undefined;
}
const state = vi.hoisted((): RenderState => ({
  store: undefined,
  pages: [],
  meanwhile: undefined,
}));

/** A PDF of one page as Chromium writes its page objects. */
const PDF = new TextEncoder().encode(
  '%PDF-1.4\n1 0 obj << /Type /Pages /Count 1 >> endobj\n2 0 obj << /Type /Page >> endobj\n%%EOF\n',
);

vi.mock('next/headers', () => ({
  headers: () => Promise.resolve(new Headers()),
  cookies: () => Promise.resolve({ get: () => undefined, set: () => undefined }),
}));
vi.mock('../src/files/store', () => ({
  fileStore: () => state.store,
  localFilesSecret: () => 'handover kit suite signing phrase',
}));
vi.mock('../src/workers/pdf/deps', () => ({
  renderDeps: (principal: Principal, requestId: string) => {
    const renderer: PrintRenderer = {
      renderPdf: async (html) => {
        state.pages.push(html);
        const meanwhile = state.meanwhile;
        state.meanwhile = undefined;
        await meanwhile?.();
        return Buffer.from(PDF);
      },
      renderLabel: () => Promise.reject(new Error('no labels here')),
      renderImage: () => Promise.reject(new Error('no images here')),
      connected: () => true,
      close: () => Promise.resolve(),
    };
    const store = state.store;
    if (store === undefined) throw new Error('no store');
    return {
      principal,
      requestId,
      store,
      cipher: undefined,
      renderer: () => Promise.resolve(renderer),
      hosted: false,
    };
  },
}));

const { POST } = await import('../src/app/api/v1/workers/pdf/render/route');
const { renderJobOf } = await import('../src/workers/pdf/job');

// Low-entropy phrases, so the secret scan never mistakes them for real keys (CLAUDE.md).
const CURRENT_KEY = 'handover-kit-route-test-current-signing-key';
const APP = 'http://localhost:3000';
const ROUTE = `${APP}/api/v1/workers/pdf/render`;
const QSTASH_ENV = [
  'QSTASH_TOKEN',
  'QSTASH_CURRENT_SIGNING_KEY',
  'QSTASH_NEXT_SIGNING_KEY',
  'BETTER_AUTH_URL',
] as const;
const saved = new Map<string, string | undefined>();

/** The company whose kits are printed here. */
const ENTITY = 2;
const P = '01990000-0000-7000-8000-000000e3';
let serial = 0x0100;
const nextId = () => `${P}${(serial += 1).toString(16).padStart(4, '0')}`;
const like = `${P}%`;

let dir: string;
let manager: Principal;
let teamId: string;

async function removeRows(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const projects = tx`select id from projects where id::text like ${like}`;
      await tx`delete from project_handovers where project_id in (${projects})`;
      await tx`delete from documents where account_id::text like ${like}`;
      await tx`delete from projects where id::text like ${like}`;
      await tx`delete from sales_orders where id::text like ${like}`;
      await tx`delete from files where id::text like ${like}`;
      await tx`delete from customer_sites where id::text like ${like}`;
      await tx`delete from account_entities where account_id::text like ${like}`;
      await tx`delete from accounts where id::text like ${like}`;
    }),
  );
}

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'shakti-handover-kit-'));
  state.store = localDiskFileStore(dir, {
    signing: { secret: 'handover kit suite signing phrase', url: (t) => `${APP}/files/${t}` },
  });
  await removeRows();
  teamId = await createTestTeam(ENTITY, 'handover kit suite team');
  const user = await createTestUser([{ entityId: ENTITY, roleKey: 'project_manager' }], {
    name: 'handover kit manager',
  });
  manager = principalFor('project_manager', [ENTITY], { id: user.id });
});

afterAll(async () => {
  await removeRows();
  await rm(dir, { recursive: true, force: true });
  await closeOutboxDb();
  await closeDb();
});

beforeEach(() => {
  for (const name of QSTASH_ENV) saved.set(name, process.env[name]);
  process.env.QSTASH_TOKEN = 'handover-kit-route-test-token';
  process.env.QSTASH_CURRENT_SIGNING_KEY = CURRENT_KEY;
  process.env.QSTASH_NEXT_SIGNING_KEY = 'handover-kit-route-test-next-signing-key';
  process.env.BETTER_AUTH_URL = APP;
  state.pages.length = 0;
  state.meanwhile = undefined;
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

function call(job: PdfRenderJob): Promise<Response> {
  const body = JSON.stringify(job);
  const headers = new Headers({ 'content-type': 'application/json' });
  headers.set('upstash-signature', sign(body));
  return POST(new Request(ROUTE, { method: 'POST', headers, body }));
}

function run<T>(who: Principal, command: AnyCommand, input: unknown): Promise<T> {
  return asPrincipal(who, (context) =>
    runCommand(command, { context, audit: databaseAuditSink, outbox: databaseOutboxSink }, input),
  ) as Promise<T>;
}

interface Project {
  id: string;
  projectNo: string;
  customer: string;
  report: string;
}

/**
 * A completed standard project of company 2 with no step left, whose customer's commissioning
 * report (a photo) is filed and stored; written as the migrator, then completed by its manager.
 */
async function handedOver(): Promise<Project> {
  const account = nextId();
  const site = nextId();
  const order = nextId();
  const project = nextId();
  const report = nextId();
  const projectNo = `HK/PRJ/2098-99/${inLetters(project.slice(-4))}`;
  const customer = `Handover kit customer ${inLetters(project.slice(-4))}`;
  const reportKey = uploadKey(ENTITY, 'customer_document', report, 'image/png');
  const png = await sharp({
    create: { width: 4, height: 4, channels: 3, background: { r: 240, g: 240, b: 240 } },
  })
    .png()
    .toBuffer();
  await state.store?.put(reportKey, new Uint8Array(png), 'image/png');
  const owner = manager.id;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into accounts (id, type, name, created_by)
        values (${account}, 'household', ${customer}, ${owner})`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
        values (${nextId()}, ${account}, ${ENTITY}, ${owner}, ${teamId}, ${owner})`;
      await tx`insert into customer_sites (id, account_id, type, village, district, created_by)
        values (${site}, ${account}, 'rooftop', 'Kit suite village', 'Jaipur', ${owner})`;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, site_id, tier_id,
                 place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst, tax_total, round_off,
                 grand_total, confirmed_at, confirmed_by, created_by)
        values (${order}, ${ENTITY}, ${`HK/SO/2098-99/${inLetters(order.slice(-4))}`}, '2098-99', ${account},
                'household', ${site}, ${tierId('dealer')}, '08', 'intra', 'confirmed', 0, 0, 0, 0, 0, 0, 0,
                now(), ${owner}, ${owner})`;
      await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, site_id,
                 segment, scheme, flow, owner_id, created_by)
        values (${project}, ${ENTITY}, ${projectNo}, '2098-99', ${order}, ${account}, ${site},
                'residential_rooftop', 'none', 'standard', ${owner}, ${owner})`;
      await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size,
                                  sha256, status, account_id, created_by)
        values (${report}, ${ENTITY}, 'customer_document', ${state.store?.bucket ?? 'local'}, ${reportKey},
                'commissioning report', 'image/png', ${png.length},
                ${createHash('sha256').update(png).digest('hex')}, 'ready', ${account}, ${owner})`;
      await tx`insert into documents (id, entity_id, account_id, project_id, requirement_key, kind, file_id,
                                      sensitive, filed_by_kind, filed_by)
        values (${nextId()}, ${ENTITY}, ${account}, ${project}, 'commissioning_report',
                'commissioning_report', ${report}, false, 'person', ${owner})`;
    }),
  );
  await run(manager, completeProject, { entityId: ENTITY, projectId: project });
  return { id: project, projectNo, customer, report };
}

/** The project's handover and the kit it names. */
async function handoverOf(
  projectId: string,
): Promise<{ id: string; kitFileId: string | null; kitReady: boolean }> {
  const [row] = await asMigrator(
    (m) => m<{ id: string; kitFileId: string | null; kitReady: boolean }[]>`
      select id::text as id, kit_file_id::text as "kitFileId", kit_ready_at is not null as "kitReady"
        from project_handovers where project_id = ${projectId}`,
  );
  if (row === undefined) throw new Error('no handover');
  return row;
}

/** The handover's events of `type`, as the outbox delivers them, oldest first. */
async function eventsOf(handoverId: string, type: string): Promise<DeliveredEvent[]> {
  const rows = await asOutboxPublisher(
    (m) => m<{ id: string; sequence: string; payload_json: Record<string, unknown> }[]>`
      select id, sequence::text, payload_json from outbox_events
       where aggregate_id = ${handoverId} and type = ${type}
       order by sequence`,
  );
  return rows.map(
    (row) =>
      ({
        id: row.id,
        sequence: row.sequence,
        type,
        entityId: ENTITY,
        aggregateType: 'project_handover',
        aggregateId: handoverId,
        payload: { ...row.payload_json, v: 1 },
      }) as DeliveredEvent,
  );
}

async function fileRow(id: string) {
  const [row] = await asMigrator(
    (m) => m<{ purpose: string; status: string; key: string; name: string }[]>`
      select purpose, status, key, name from files where id = ${id}`,
  );
  return row;
}

describe('a handover kit through the render route', () => {
  it('prints the kit, records its file, attaches it and says it is ready, once', async () => {
    const project = await handedOver();
    const handover = await handoverOf(project.id);
    expect(handover).toMatchObject({ kitFileId: null, kitReady: false });
    const [requested] = await eventsOf(handover.id, 'print.document.requested');
    if (requested === undefined) throw new Error('no request to print');
    const job = renderJobOf(requested);
    expect(job.target).toEqual({
      kind: 'document',
      documentType: 'handover_kit',
      documentId: handover.id,
      version: 1,
    });
    const response = await call(job);
    expect(response.status).toBe(200);
    expect(PdfRenderResult.parse(await response.json())).toEqual({
      eventId: job.eventId,
      outcome: 'done',
      fileId: job.eventId,
      pages: 1,
      bytes: PDF.length,
    });
    expect(await fileRow(job.eventId)).toEqual({
      purpose: 'handover_kit_pdf',
      status: 'ready',
      key: uploadKey(ENTITY, 'handover_kit_pdf', job.eventId, 'application/pdf'),
      name: `Handover kit ${project.projectNo.replaceAll('/', '-')}.pdf`,
    });
    expect(await handoverOf(project.id)).toMatchObject({
      kitFileId: job.eventId,
      kitReady: true,
    });
    const ready = await eventsOf(handover.id, 'projects.handover.kit_ready');
    expect(ready.map((e) => e.payload)).toEqual([
      { projectId: project.id, fileId: job.eventId, v: 1 },
    ]);

    // The kit's pages: the cover, the commissioning report as its photo, and nothing of the
    // net meter certificate, which is not filed; never a price.
    const [page] = state.pages;
    const kit = en.print.handoverKit;
    expect(page).toContain(project.projectNo);
    expect(page).toContain(project.customer);
    expect(page).toContain(kit.certificates.commissioning_report);
    expect(page).toContain('data:image/png;base64,');
    expect(page).not.toContain(kit.certificates.net_meter_certificate);
    expect(page).not.toMatch(/not recorded yet/i);
    expect(page).toContain(kit.noSerials);
    expect(page).not.toContain('₹');

    // The same delivery again records nothing more and says nothing more.
    expect(PdfRenderResult.parse(await (await call(job)).json())).toEqual({
      eventId: job.eventId,
      outcome: 'duplicate',
    });
    const [count] = await asMigrator(
      (m) => m<{ n: number }[]>`select count(*)::int as n from files
        where purpose = 'handover_kit_pdf' and id = ${job.eventId}`,
    );
    expect(count?.n).toBe(1);
    expect(await eventsOf(handover.id, 'projects.handover.kit_ready')).toHaveLength(1);
    expect(state.pages).toHaveLength(1);
  });
});

describe('a kit asked for again while the first is still printing', () => {
  it('is the one asked for last, though the first print ends after it', async () => {
    const project = await handedOver();
    const handover = await handoverOf(project.id);
    const [first] = await eventsOf(handover.id, 'print.document.requested');
    if (first === undefined) throw new Error('no request to print');
    let again: DeliveredEvent | undefined;
    state.meanwhile = async () => {
      await run(manager, prepareHandoverKit, { entityId: ENTITY, projectId: project.id });
      again = (await eventsOf(handover.id, 'print.document.requested'))[1];
      if (again === undefined) throw new Error('no second request to print');
      expect((await call(renderJobOf(again))).status).toBe(200);
    };
    expect((await call(renderJobOf(first))).status).toBe(200);
    expect(state.pages).toHaveLength(2);
    expect(await handoverOf(project.id)).toMatchObject({ kitFileId: again?.id, kitReady: true });
    // The customer is told of the kit the handover names, once.
    const ready = await eventsOf(handover.id, 'projects.handover.kit_ready');
    expect(ready.map((e) => e.payload)).toEqual([
      { projectId: project.id, fileId: again?.id, v: 1 },
    ]);
  });
});

describe('who prints a kit', () => {
  it('only the render worker of the handover’s company', async () => {
    const project = await handedOver();
    const handover = await handoverOf(project.id);
    const [requested] = await eventsOf(handover.id, 'print.document.requested');
    if (requested === undefined) throw new Error('no request to print');
    // Another company's job naming this handover finds nothing to print, for good.
    const elsewhere: PdfRenderJob = { ...renderJobOf(requested), eventId: newId(), entityId: 1 };
    const response = await call(elsewhere);
    expect(response.status).toBe(404);
    expect(response.headers.get('upstash-nonretryable-error')).toBe('true');
    expect(state.pages).toEqual([]);
    expect(await handoverOf(project.id)).toMatchObject({ kitFileId: null });
  });
});
