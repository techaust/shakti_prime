import {
  newId,
  PdfRenderResult,
  type DeliveredEvent,
  type DiscomPackDto,
  type DiscomPackListDto,
  type PdfRenderJob,
  type Principal,
  type SubsidyFlowDto,
} from '@shakti/contracts';
import { closeOutboxDb } from '@shakti/db/outbox';
import {
  asMigrator,
  asOutboxPublisher,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  createTestUser,
  inLetters,
  PIPELINE_SEED,
  principalFor,
  stageId,
  tierId,
} from '@shakti/db/testing';
import {
  databaseAuditSink,
  databaseOutboxSink,
  listDiscomPacks,
  localDiskFileStore,
  openSubsidy,
  prepareDiscomPack,
  readSubsidyFlow,
  runCommand,
  submitSubsidyGate,
  uploadKey,
  type AnyCommand,
  type FileStore,
} from '@shakti/domain';
import { createHash, createHmac } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../messages/en.json';
import type { PrintRenderer } from '../src/print/renderer';

// J10's pack for the electricity company through the render worker (ADR 0009,
// docs/03-roadmap-appendix/phase4.md §8.3): the render route, the loader's definer, the attach
// command and the database are real; Chromium is a stand-in that keeps the page it was given (the
// security suite runs where no browser is installed; the print budget was measured with the real
// one). The pack prints from the project's records: the system, the sizing, the delivered serials
// and the stage's documents, never a price or an identity digit.
interface RenderState {
  store: FileStore | undefined;
  pages: string[];
}
const state = vi.hoisted((): RenderState => ({ store: undefined, pages: [] }));

/** A PDF of four pages as Chromium writes its page objects. */
const PDF = new TextEncoder().encode(
  '%PDF-1.4\n1 0 obj << /Type /Pages /Count 4 >> endobj\n2 0 obj << /Type /Page >> endobj\n3 0 obj << /Type /Page >> endobj\n4 0 obj << /Type /Page >> endobj\n5 0 obj << /Type /Page >> endobj\n%%EOF\n',
);

vi.mock('../src/workers/pdf/deps', () => ({
  renderDeps: (principal: Principal, requestId: string) => {
    const renderer: PrintRenderer = {
      renderPdf: (html) => {
        state.pages.push(html);
        return Promise.resolve(Buffer.from(PDF));
      },
      renderLabel: () => Promise.reject(new Error('no labels here')),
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

const { POST } = await import('../src/app/api/v1/workers/pdf/render/route');
const { renderPdfJob } = await import('../src/workers/pdf/render-job');
const { renderDeps } = await import('../src/workers/pdf/deps');
const { renderJobOf } = await import('../src/workers/pdf/job');

// Low-entropy phrases, so the secret scan never mistakes them for real keys (CLAUDE.md).
const CURRENT_KEY = 'discom-pack-route-test-current-signing-key';
const APP = 'http://localhost:3000';
const ROUTE = `${APP}/api/v1/workers/pdf/render`;
const QSTASH_ENV = [
  'QSTASH_TOKEN',
  'QSTASH_CURRENT_SIGNING_KEY',
  'QSTASH_NEXT_SIGNING_KEY',
  'BETTER_AUTH_URL',
] as const;
const saved = new Map<string, string | undefined>();

/** The company whose packs are printed here. */
const ENTITY = 2;
const P = '01990000-0000-7000-8000-000000a3';
const fixed = (n: number) => `${P}${n.toString(16).padStart(4, '0')}`;
let serial = 0x0100;
const nextId = () => fixed((serial += 1));
const PRICE_LIST = fixed(0x0001);
/** The customer's identity paper's last four digits and the order's price: never printed. */
const LAST4 = '5823';
const PRICE = '73519.46';
const SERIALS = ['PKR-SN-0001', 'PKR-SN-0002', 'PKR-SN-0003'];

let dir: string;
let manager: Principal;
let projectId: string;
let gateId: string;
let projectNo: string;

async function removeRows(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`delete from discom_packs where id::text like ${`${P}%`} or project_id::text like ${`${P}%`}`;
      await tx`delete from subsidy_gate_events where project_id::text like ${`${P}%`}`;
      await tx`delete from subsidy_gates where project_id::text like ${`${P}%`}`;
      await tx`delete from subsidy_applications where project_id::text like ${`${P}%`}`;
      await tx`delete from dispatch_serials where id::text like ${`${P}%`}`;
      await tx`delete from serials where id::text like ${`${P}%`}`;
      await tx`delete from dispatch_lines where id::text like ${`${P}%`}`;
      await tx`delete from dispatches where id::text like ${`${P}%`}`;
      await tx`delete from warehouses where id::text like ${`${P}%`}`;
      await tx`delete from identity_documents where id::text like ${`${P}%`}`;
      await tx`delete from documents where id::text like ${`${P}%`}`;
      await tx`delete from projects where id::text like ${`${P}%`}`;
      await tx`delete from sales_order_lines where id::text like ${`${P}%`}`;
      await tx`delete from sales_orders where id::text like ${`${P}%`}`;
      await tx`delete from quotes where id::text like ${`${P}%`}`;
      await tx`delete from sizings where id::text like ${`${P}%`}`;
      await tx`delete from opportunities where id::text like ${`${P}%`}`;
      await tx`delete from tax_rates where id::text like ${`${P}%`}`;
      await tx`delete from items where id::text like ${`${P}%`}`;
      await tx`delete from files where id::text like ${`${P}%`} or account_id::text like ${`${P}%`}`;
      await tx`delete from customer_sites where id::text like ${`${P}%`}`;
      await tx`delete from account_entities where account_id::text like ${`${P}%`}`;
      await tx`delete from accounts where id::text like ${`${P}%`}`;
      await tx`delete from price_lists where id = ${PRICE_LIST}`;
    }),
  );
}

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'shakti-discom-pack-'));
  state.store = localDiskFileStore(dir, {
    signing: { secret: 'discom pack suite signing phrase', url: (t) => `${APP}/files/${t}` },
  });
  await removeRows();
  const user = await createTestUser([{ entityId: ENTITY, roleKey: 'project_manager' }], {
    name: 'pack render manager',
  });
  manager = principalFor('project_manager', [ENTITY], { id: user.id });
  const team = await createTestTeam(ENTITY, 'pack render team');
  const index = PIPELINE_SEED.findIndex((p) => p.segment === 'residential_rooftop');
  const pipeline = PIPELINE_SEED[index];
  if (!pipeline) throw new Error('no pipeline');
  const f = {
    account: nextId(),
    site: nextId(),
    lead: nextId(),
    sizing: nextId(),
    quote: nextId(),
    order: nextId(),
    project: nextId(),
    hub: nextId(),
    dispatch: nextId(),
    line: nextId(),
    photo: nextId(),
    paper: nextId(),
  };
  projectId = f.project;
  projectNo = `PKR/PRJ/2098-99/${inLetters(f.project.slice(-4))}`;
  const owner = manager.id;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into price_lists (id, tier_id, entity_id, version, effective_from, archived_at)
        values (${PRICE_LIST}, ${tierId('dealer')}, ${ENTITY}, 9220, '2090-01-01', now())`;
      await tx`insert into accounts (id, type, name, created_by)
        values (${f.account}, 'farm', 'Pack render customer', ${owner})`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
        values (${nextId()}, ${f.account}, ${ENTITY}, ${owner}, ${team}, ${owner})`;
      await tx`insert into customer_sites (id, account_id, type, address, village, tehsil, district, pin,
                 state_code, created_by)
        values (${f.site}, ${f.account}, 'rooftop', 'House 12, Temple Road', 'Pack render village',
                'Sanganer', 'Jaipur', '302029', '08', ${owner})`;
      await tx`insert into opportunities (id, entity_id, account_id, site_id, pipeline_id, stage_id, owner_id,
                 team_id, created_by)
        values (${f.lead}, ${ENTITY}, ${f.account}, ${f.site}, ${pipeline.id}, ${stageId(index + 1, 1)}, ${owner},
                ${team}, ${owner})`;
      await tx`insert into sizings (id, entity_id, opportunity_id, site_id, kind, inputs_json, result_json,
                 in_bounds, reasons_json, engine_version, created_by)
        values (${f.sizing}, ${ENTITY}, ${f.lead}, ${f.site}, 'rooftop', '{}'::jsonb,
                ${tx.json({ kind: 'rooftop', rooftop: { recommendedKwp: 10, moduleCount: 25 } })}, true,
                '[]'::jsonb, 'pack render', ${owner})`;
      await tx`insert into quotes (id, entity_id, quote_no, fy, opportunity_id, account_id, site_id, tier_id,
                 price_list_id, scheme, place_of_supply_state, supply_kind, valid_until, subtotal, cgst,
                 sgst, igst, tax_total, round_off, grand_total, sizing_id, created_by)
        values (${f.quote}, ${ENTITY}, ${`PKR/Q/2098-99/${inLetters(f.quote.slice(-4))}`}, '2098-99', ${f.lead},
                ${f.account}, ${f.site}, ${tierId('dealer')}, ${PRICE_LIST}, 'pm_surya_ghar', '08', 'intra',
                now() + interval '15 days', 0, 0, 0, 0, 0, 0, 0, ${f.sizing}, ${owner})`;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, quote_id, opportunity_id, account_id,
                 account_type, site_id, tier_id, price_list_id, place_of_supply_state, supply_kind, state,
                 subtotal, cgst, sgst, igst, tax_total, round_off, grand_total, confirmed_at, confirmed_by,
                 created_by)
        values (${f.order}, ${ENTITY}, ${`PKR/SO/2098-99/${inLetters(f.order.slice(-4))}`}, '2098-99', ${f.quote},
                ${f.lead}, ${f.account}, 'farm', ${f.site}, ${tierId('dealer')}, ${PRICE_LIST}, '08', 'intra',
                'confirmed', ${PRICE}, 0, 0, 0, 0, 0, ${PRICE}, now(), ${owner}, ${owner})`;
      const items = [
        ['solar_module', 'Pack render panel 400 Wp', { wp: 400 }, 25, true, 'ALMM-PKR-01'],
        ['inverter', 'Pack render inverter', { kw: 10, phase: 'three' }, 1, false, null],
        [
          'structure',
          'Pack render structure',
          { material: 'Galvanised steel', capacityKwp: 10 },
          1,
          false,
          null,
        ],
        [
          'cable',
          'Pack render DC cable',
          { cores: 1, sizeMm2: 4, conductor: 'copper' },
          50,
          false,
          null,
        ],
      ] as const;
      let position = 0;
      for (const [category, name, specs, qty, dcr, almm] of items) {
        const item = nextId();
        const rate = nextId();
        position += 1;
        await tx`insert into items (id, sku, name, category, hsn, unit, is_dcr, almm_ref, specs_json)
          values (${item}, ${`PKR-${inLetters(item.slice(-6))}`}, ${name}, ${category}, '8541', 'nos', ${dcr},
                  ${almm}, ${tx.json(specs)})`;
        await tx`insert into tax_rates (id, item_id, rate_pct, effective_from, source_ref)
          values (${rate}, ${item}, 0.00, '2090-01-01', 'pack render')`;
        await tx`insert into sales_order_lines (id, entity_id, sales_order_id, position, item_id, sku, description,
                   unit, qty, unit_price, hsn, tax_rate_id, tax_rate_pct, taxable_value, cgst, sgst, igst,
                   line_total)
          values (${nextId()}, ${ENTITY}, ${f.order}, ${position}, ${item}, ${`PKR-${inLetters(item.slice(-6))}`},
                  ${name}, 'nos', ${qty}, ${PRICE}, '8541', ${rate}, 0.00, ${PRICE}, 0, 0, 0, ${PRICE})`;
        if (category === 'solar_module') {
          // Delivered: three of the panels' serials on a delivered dispatch of the order.
          await tx`set local session_replication_role = replica`;
          await tx`insert into warehouses (id, code, name, kind, state_code, pin_code, created_by)
            values (${f.hub}, ${`PKR${inLetters(f.hub.slice(-4))}`}, 'Pack render hub', 'godown', '08', '302001',
                    ${owner})`;
          await tx`insert into dispatches (id, entity_id, dispatch_no, kind, sales_order_id, from_warehouse_id,
                     state, consignment_value, departed_at, delivered_at, arrival_photo_file_id, created_by)
            values (${f.dispatch}, ${ENTITY}, 9220, 'delivery', ${f.order}, ${f.hub}, 'delivered', 0, now(),
                    now(), ${f.photo}, ${owner})`;
          await tx`insert into dispatch_lines (id, entity_id, dispatch_id, position, item_id, qty, qty_picked,
                     created_by)
            values (${f.line}, ${ENTITY}, ${f.dispatch}, 1, ${item}, 25, 25, ${owner})`;
          for (const serialNo of SERIALS) {
            const s = nextId();
            await tx`insert into serials (id, entity_id, item_id, serial_no, state, created_by)
              values (${s}, ${ENTITY}, ${item}, ${serialNo}, 'with_customer', ${owner})`;
            await tx`insert into dispatch_serials (id, entity_id, dispatch_id, dispatch_line_id, serial_id,
                       created_by)
              values (${nextId()}, ${ENTITY}, ${f.dispatch}, ${f.line}, ${s}, ${owner})`;
          }
          await tx`set local session_replication_role = origin`;
        }
      }
      // The customer's identity paper, with its last four digits.
      await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                                  status, account_id, created_by)
        values (${f.paper}, ${ENTITY}, 'customer_document', 'packs', ${`packs/${f.paper}`}, 'paper',
                'image/png', 1, ${'f'.repeat(64)}, 'ready', ${f.account}, ${owner})`;
      await tx`insert into documents (id, entity_id, account_id, requirement_key, kind, file_id, sensitive,
                                      filed_by_kind, filed_by)
        values (${f.paper}, ${ENTITY}, ${f.account}, 'identity_proof', 'identity_proof', ${f.paper}, true,
                'person', ${owner})`;
      await tx`insert into identity_documents (id, entity_id, account_id, document_id, kind, last4,
                                               masked_file_id, created_by)
        values (${f.paper}, ${ENTITY}, ${f.account}, ${f.paper}, 'aadhaar', ${LAST4}, ${f.paper}, ${owner})`;
      await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, site_id, segment,
                 scheme, flow, owner_id, created_by)
        values (${f.project}, ${ENTITY}, ${projectNo}, '2098-99', ${f.order}, ${f.account}, ${f.site},
                'residential_rooftop', 'pm_surya_ghar', 'surya_ghar', ${owner}, ${owner})`;
    }),
  );
  await run(manager, openSubsidy, { entityId: ENTITY, projectId });
  // At the portal registration, with the bill's facts, as the migrator.
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`update subsidy_applications
                  set state = 'portal_registration', discom = 'Jaipur Vidyut Vitran Nigam',
                      consumer_no = '210987654321', sanctioned_load_kw = 10
                where project_id = ${projectId}`;
    }),
  );
  const flow = await asPrincipal(manager, (c) => readSubsidyFlow(c.tx, ENTITY, projectId));
  const gate = flow.gates.find((g) => g.gate === 'portal_registration');
  if (!gate) throw new Error('no gate');
  gateId = gate.id;
});

afterAll(async () => {
  await removeRows();
  await rm(dir, { recursive: true, force: true });
  await closeOutboxDb();
  await closeDb();
});

beforeEach(() => {
  for (const name of QSTASH_ENV) saved.set(name, process.env[name]);
  process.env.QSTASH_TOKEN = 'discom-pack-route-test-token';
  process.env.QSTASH_CURRENT_SIGNING_KEY = CURRENT_KEY;
  process.env.QSTASH_NEXT_SIGNING_KEY = 'discom-pack-route-test-next-signing-key';
  process.env.BETTER_AUTH_URL = APP;
  state.pages.length = 0;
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

/** The pack's print request, as the outbox delivers it. */
async function printEventOf(packId: string): Promise<DeliveredEvent> {
  const [row] = await asOutboxPublisher(
    (m) => m<{ id: string; sequence: string; payload_json: Record<string, unknown> }[]>`
      select id, sequence::text, payload_json from outbox_events
       where aggregate_id = ${packId} and type = 'print.document.requested'
       order by sequence desc limit 1`,
  );
  if (row === undefined) throw new Error('no print event');
  return {
    id: row.id,
    sequence: row.sequence,
    type: 'print.document.requested',
    entityId: ENTITY,
    aggregateType: 'discom_pack',
    aggregateId: packId,
    payload: { ...row.payload_json, v: 1 },
  };
}

async function fileRow(id: string) {
  const [row] = await asMigrator(
    (m) => m<{ purpose: string; status: string; key: string; name: string }[]>`
      select purpose, status, key, name from files where id = ${id}`,
  );
  return row;
}

const packsOf = async (): Promise<DiscomPackDto[]> =>
  (
    await asPrincipal<DiscomPackListDto>(manager, (context) =>
      listDiscomPacks(context, { entityId: ENTITY, projectId }),
    )
  ).packs;

describe('a pack for the electricity company through the render route', () => {
  it('prints the project’s records, records the file under the pack’s id and attaches it, once', async () => {
    const pack = await run<DiscomPackDto>(manager, prepareDiscomPack, {
      entityId: ENTITY,
      gateId,
    });
    const job = renderJobOf(await printEventOf(pack.id));
    expect(job.target).toEqual({
      kind: 'document',
      documentType: 'discom_pack',
      documentId: pack.id,
      version: 1,
    });
    const response = await call(job);
    expect(response.status).toBe(200);
    expect(PdfRenderResult.parse(await response.json())).toEqual({
      eventId: job.eventId,
      outcome: 'done',
      fileId: pack.id,
      pages: 4,
      bytes: PDF.length,
    });
    expect(await fileRow(pack.id)).toEqual({
      purpose: 'discom_pack_pdf',
      status: 'ready',
      key: uploadKey(ENTITY, 'discom_pack_pdf', pack.id, 'application/pdf'),
      name: `Electricity company pack ${projectNo.replaceAll('/', '-')} Portal registration.pdf`,
    });
    expect((await packsOf()).find((p) => p.id === pack.id)).toMatchObject({
      state: 'ready',
      fileId: pack.id,
    });
    const [page] = state.pages;
    if (page === undefined) throw new Error('no page');
    // The records: the project, the site, the connection, the system, the sizing, the serials.
    for (const fact of [
      projectNo,
      'Pack render customer',
      'Pack render village',
      'Jaipur Vidyut Vitran Nigam',
      '210987654321',
      'Pack render panel 400 Wp',
      'ALMM-PKR-01',
      'Galvanised steel',
      '10.00 kWp, 25 panels',
      '10 kWp, 25 panels',
      ...SERIALS,
    ]) {
      expect({ fact, printed: page.includes(fact) }).toEqual({ fact, printed: true });
    }
    // The portal registration comes before the installation: the cover and the diagram, drawn
    // inline, and neither declaration; nothing outside the page.
    expect(page.match(/class="part"/g)).toHaveLength(1);
    expect(page).toContain('<svg');
    expect(page).not.toContain(en.print.discomPack.earthingHeading);
    expect(page).not.toContain(en.print.discomPack.structuralHeading);
    expect(page).not.toMatch(/https?:\/\/(?!www\.w3\.org\/2000\/svg)/);
    // No price and no identity digit.
    expect(page).not.toContain(LAST4);
    expect(page).not.toContain(PRICE.split('.')[0]);
    expect(page).not.toContain('73,519');

    // A repeated delivery records nothing new; another request for the pack finds its file.
    expect(PdfRenderResult.parse(await (await call(job)).json())).toEqual({
      eventId: job.eventId,
      outcome: 'duplicate',
    });
    const again = await call({ ...job, eventId: newId() });
    expect(PdfRenderResult.parse(await again.json())).toMatchObject({
      outcome: 'done',
      fileId: pack.id,
    });
    expect(state.pages).toHaveLength(1);
    const [count] = await asMigrator(
      (m) => m<{ n: number }[]>`select count(*)::int as n from files where id = ${pack.id}`,
    );
    expect(count?.n).toBe(1);
  });

  it('a render that fails leaves the gate sent and its pack waiting', async () => {
    const flow = await run<SubsidyFlowDto>(manager, submitSubsidyGate, {
      entityId: ENTITY,
      gateId,
    });
    expect(flow.gates.find((g) => g.id === gateId)?.state).toBe('submitted');
    const [sent] = await packsOf();
    if (sent === undefined) throw new Error('no pack');
    expect(sent).toMatchObject({ reason: 'submitted', state: 'preparing' });
    // A principal without files.process stores nothing, even the Executive.
    const executive = await createTestPrincipal('executive', [ENTITY]);
    const job = renderJobOf(await printEventOf(sent.id));
    await expect(renderPdfJob(job, renderDeps(executive, newId()))).rejects.toMatchObject({
      code: 'forbidden',
    });
    expect(state.pages).toEqual([]);
    const after = await asPrincipal(manager, (c) => readSubsidyFlow(c.tx, ENTITY, projectId));
    expect(after.gates.find((g) => g.id === gateId)?.state).toBe('submitted');
    expect((await packsOf())[0]).toMatchObject({ id: sent.id, state: 'preparing', fileId: null });
    // The worker prints it when the delivery runs again.
    expect(PdfRenderResult.parse(await (await call(job)).json())).toMatchObject({
      outcome: 'done',
      fileId: sent.id,
    });
    expect((await packsOf())[0]).toMatchObject({ id: sent.id, state: 'ready', fileId: sent.id });
  });
});
