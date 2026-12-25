import {
  ErrorEnvelope,
  newId,
  type IngestKeyDto,
  type Principal,
  type SavedIngestSourceDto,
} from '@shakti/contracts';
import { verhoeffCheckDigit } from '@shakti/contracts/masking';
import { closeWebhookDb } from '@shakti/db/webhooks';
import {
  asMigrator,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  createTestUser,
  PIPELINE_SEED,
  testPhone,
} from '@shakti/db/testing';
import {
  createIngestKey,
  executeCommand,
  executeQuery,
  ingestIdempotencyKey,
  listIngestSources,
  memoryKeyValue,
  newIngestKey,
  revokeIngestKey,
  setIngestSource,
} from '@shakti/domain';
import { createHash, createHmac } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { openedSource } from '../src/screens/lead-sources';
import { fieldCipher, resetFieldCipher } from '../src/crypto/kms-cipher';
import leadFixture from '../src/integrations/meta-leadgen/fixtures/lead.json';
import { logger } from '../src/log';

// I1 on real Postgres (docs/03-roadmap-appendix/phase2.md §6.2 and §14): each provider's recorded
// lead, delivered through its signed route with no queue configured (as locally and in CI), is a
// lead within 10 seconds, with its source, company, attribution and consent; a repeated event makes
// nothing; a form no company connected is set aside and reported, then processed once connected;
// Google's test lead makes none; and the website route refuses a revoked key, another company's
// key and a failed Turnstile check before it writes anything.

const fetched = vi.hoisted(() => ({
  calls: [] as { leadgenId: string; token: string }[],
  // The phone each lead id answers with, when a test gives one.
  phones: new Map<string, string>(),
  // Answers a lead id gives beyond the recorded lead's, when a test gives them.
  answers: new Map<string, { name: string; values: string[] }[]>(),
}));
vi.mock('../src/integrations/meta-leadgen/client', async (original) => {
  const real = await original<Record<string, unknown>>();
  const lead = (await import('../src/integrations/meta-leadgen/fixtures/lead.json')).default;
  return {
    ...real,
    // Meta's Graph API answers the recorded lead, under the id asked for.
    metaLeadClient: () => ({
      fetchLead: (leadgenId: string, token: string) => {
        fetched.calls.push({ leadgenId, token });
        const phone = fetched.phones.get(leadgenId);
        return Promise.resolve({
          ...lead,
          id: leadgenId,
          field_data: [
            ...lead.field_data.map((f) =>
              phone !== undefined && f.name === 'phone_number' ? { ...f, values: [phone] } : f,
            ),
            ...(fetched.answers.get(leadgenId) ?? []),
          ],
        });
      },
    }),
  };
});

// The action outside a Next.js request: the headers and the signed-in person are stand-ins.
const request = vi.hoisted(() => ({ principal: undefined as Principal | undefined }));
vi.mock('next/headers', () => ({
  headers: () => Promise.resolve(new Headers()),
  cookies: () => Promise.resolve({ get: () => undefined, set: () => undefined }),
}));
vi.mock('../src/auth/current-principal', () => ({
  ACTIVE_ENTITY_COOKIE: 'entity',
  TWO_FACTOR_PENDING_COOKIE: 'shakti.two_factor',
  currentPrincipal: () => Promise.resolve(request.principal),
  currentPrincipalQuietly: () => Promise.resolve(request.principal),
  currentSession: () => Promise.resolve(undefined),
  forgetPrincipal: () => Promise.resolve(),
}));

const { TEST_ORIGIN, TEST_WEBHOOK_ENV } = await import('../src/webhooks/signed-deliveries');
const { POST: LEADGEN } = await import('../src/app/api/v1/webhooks/meta/leadgen/route');
const { POST: GOOGLE } = await import('../src/app/api/v1/webhooks/google/leadform/route');
const { setIngestSource: connectForm, archiveIngestSource: disconnectForm } =
  await import('../src/actions/lead-sources');
const { readWaiting } = await import('../src/webhooks/read-waiting');
const { ingestHealthRoute, ingestLeadRoute, INGEST_PER_MINUTE } =
  await import('../src/ingest/routes');

const ENTITY = 3;
const PUMPS = PIPELINE_SEED.find((p) => p.key === 'farmer_pumps');
if (!PUMPS) throw new Error('the seeded pipelines are missing');
const QUEUE = ['QSTASH_TOKEN', 'QSTASH_CURRENT_SIGNING_KEY', 'QSTASH_NEXT_SIGNING_KEY'] as const;
const saved = new Map<string, string | undefined>();
let exec: Principal;
let caller: Principal;

/** A Meta form id and lead id no other run has: digits, as Meta's are. */
let serial = Date.now() * 1000;
const metaId = (): string => String((serial += 1));

beforeAll(async () => {
  for (const name of [...QUEUE, ...Object.keys(TEST_WEBHOOK_ENV), 'FIELD_ENCRYPTION_KEY'])
    saved.set(name, process.env[name]);
  for (const name of QUEUE) Reflect.deleteProperty(process.env, name);
  Object.assign(process.env, TEST_WEBHOOK_ENV);
  process.env.FIELD_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString('base64');
  resetFieldCipher();
  exec = await createTestPrincipal('executive', [ENTITY]);
  const team = await createTestTeam(ENTITY, 'lead ingest web team');
  const user = await createTestUser([
    { entityId: ENTITY, roleKey: 'tele_caller_cc', teamId: team },
  ]);
  caller = await createTestPrincipal('tele_caller_cc', [ENTITY], { id: user.id, teamId: team });
  await asMigrator(async (m) => {
    await m`update caller_profiles set presence = 'away' where entity_id = ${ENTITY}`;
    await m`insert into caller_profiles (id, user_id, entity_id, presence)
            values (${newId()}, ${caller.id}, ${ENTITY}, 'present')`;
  });
});

afterAll(async () => {
  for (const [name, value] of saved) {
    if (value === undefined) Reflect.deleteProperty(process.env, name);
    else process.env[name] = value;
  }
  resetFieldCipher();
  await closeWebhookDb();
  await closeDb();
});

async function connect(
  provider: 'meta_leadgen' | 'google_leadform' | 'website',
  externalId: string,
  fieldMap: Record<string, string>,
  extra: Record<string, unknown> = {},
): Promise<SavedIngestSourceDto> {
  const cipher = fieldCipher();
  return executeCommand(
    exec,
    { entityIds: [ENTITY] },
    setIngestSource,
    {
      entityId: ENTITY,
      provider,
      externalId,
      name: `Form ${externalId}`,
      pipelineId: PUMPS?.id,
      fieldMap,
      consent: {
        questionKey: provider === 'google_leadform' ? 'CONSENT' : 'call_consent',
        textVersion: 'v2',
        channels: ['call', 'whatsapp'],
        purpose: 'service',
      },
      ...extra,
    },
    cipher === undefined ? {} : { fieldCipher: cipher },
  );
}

function leadgenRequest(formId: string, leadgenId: string): Request {
  const body = JSON.stringify({
    object: 'page',
    entry: [
      {
        id: '104000000000001',
        time: 1790500000,
        changes: [
          {
            field: 'leadgen',
            value: {
              leadgen_id: leadgenId,
              form_id: formId,
              page_id: '104000000000001',
              ad_id: '666666666666',
              adgroup_id: '777777777777',
              created_time: 1790499990,
            },
          },
        ],
      },
    ],
  });
  const signature = `sha256=${createHmac('sha256', TEST_WEBHOOK_ENV.META_LEADGEN_APP_SECRET)
    .update(body)
    .digest('hex')}`;
  return new Request(`${TEST_ORIGIN}/api/v1/webhooks/meta/leadgen`, {
    method: 'POST',
    body,
    headers: { 'content-type': 'application/json', 'x-hub-signature-256': signature },
  });
}

function googleRequest(
  formId: number,
  leadId: string,
  isTest: boolean,
  phone: string,
  questions: Record<string, string>[] = [],
): Request {
  const body = JSON.stringify({
    lead_id: leadId,
    api_version: '1.0',
    form_id: formId,
    campaign_id: 20000000001,
    adgroup_id: 30000000001,
    creative_id: 50000000001,
    gcl_id: 'Cj0KCQiA-gclid',
    google_key: TEST_WEBHOOK_ENV.GOOGLE_LEADFORM_KEY,
    is_test: isTest,
    user_column_data: [
      { column_id: 'FULL_NAME', column_name: 'Full Name', string_value: 'Suresh Jakhar' },
      { column_id: 'PHONE_NUMBER', column_name: 'User Phone', string_value: phone },
      { column_id: 'POSTAL_CODE', column_name: 'Postal Code', string_value: '331001' },
      { column_id: 'CONSENT', column_name: 'May we call you', string_value: 'Yes' },
      ...questions,
    ],
  });
  return new Request(`${TEST_ORIGIN}/api/v1/webhooks/google/leadform`, {
    method: 'POST',
    body,
    headers: { 'content-type': 'application/json' },
  });
}

interface InboxRow {
  id: string;
  processed: boolean;
  failed: boolean;
  error_code: string | null;
}

/** The delivery stored for an event id, once its in-process handling has finished. */
async function settledRow(eventId: string): Promise<InboxRow> {
  for (let i = 0; i < 100; i += 1) {
    const [row] = await asMigrator(
      (m) => m<InboxRow[]>`
        select id, processed_at is not null as processed, failed_at is not null as failed,
               error_code
          from webhook_inbox where provider_event_id = ${eventId}`,
    );
    if (row !== undefined && (row.processed || row.failed)) return row;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`delivery ${eventId} was not handled`);
}

async function leadsOf(phone: string) {
  return asMigrator(
    (m) => m<
      {
        id: string;
        entity_id: number;
        owner_id: string | null;
        source: string;
        campaign: Record<string, string>;
        created_at: Date;
        consents: number;
        depth: number | null;
      }[]
    >`
      select o.id, o.entity_id, o.owner_id, ls.code as source, o.campaign_json as campaign,
             o.created_at,
             (select count(*)::int from consents c join account_contacts ac on ac.contact_id = c.contact_id
               where ac.account_id = o.account_id) as consents,
             (select q.pump_depth_ft from lead_qualifications q where q.opportunity_id = o.id) as depth
        from opportunities o
        join lead_sources ls on ls.id = o.source_id
        join account_contacts ac on ac.account_id = o.account_id
        join contact_phones cp on cp.contact_id = ac.contact_id
       where cp.e164 = ${phone}`,
  );
}

describe('Lead Ads', () => {
  it('makes a lead of a recorded lead within 10 seconds, with its source, company, attribution and consent, and nothing more when the event comes again', async () => {
    const formId = metaId();
    const leadgenId = metaId();
    const token = `EAAG${newId().replaceAll('-', '')}`;
    await connect(
      'meta_leadgen',
      formId,
      {
        full_name: 'fullName',
        phone_number: 'phone',
        zip_code: 'pin',
        city: 'village',
        borewell_depth_in_feet: 'pumpDepthFt',
        monthly_electricity_bill: 'monthlyBillRupees',
      },
      { pageToken: token },
    );
    // A new number for this run, as the recorded lead's.
    const phone = `+91${testPhone()}`;
    leadFixture.field_data[1] = { name: 'phone_number', values: [phone] };
    const started = Date.now();
    const answer = await LEADGEN(leadgenRequest(formId, leadgenId));
    expect(answer.status).toBe(200);
    expect(await settledRow(leadgenId)).toMatchObject({ processed: true, error_code: null });
    const [lead] = await leadsOf(phone);
    expect(Date.now() - started).toBeLessThan(10_000);
    expect(lead).toMatchObject({
      entity_id: ENTITY,
      owner_id: caller.id,
      source: 'meta_ads',
      campaign: {
        campaignId: '888888888888',
        adsetId: '777777777777',
        adId: '666666666666',
        formId,
        pageId: '104000000000001',
      },
      consents: 2,
      depth: 350,
    });
    // The Page token went to Meta, and nowhere else the test can see.
    expect(fetched.calls.at(-1)).toEqual({ leadgenId, token });

    // The same event delivered again: one lead still.
    await LEADGEN(leadgenRequest(formId, leadgenId));
    await settledRow(leadgenId);
    expect(await leadsOf(phone)).toHaveLength(1);
  });

  it('sets aside a form no company connected, and makes its lead once the form is connected', async () => {
    const formId = metaId();
    const leadgenId = metaId();
    const phone = `+91${testPhone()}`;
    leadFixture.field_data[1] = { name: 'phone_number', values: [phone] };
    const logged = vi.spyOn(logger, 'log');
    await LEADGEN(leadgenRequest(formId, leadgenId));
    const row = await settledRow(leadgenId);
    expect(row).toMatchObject({ failed: true, error_code: 'form_unmapped' });
    // Set aside for good, as an error line, so Sentry tells the owner.
    expect(logged).toHaveBeenCalledWith(
      'error',
      'webhooks.set_aside',
      expect.objectContaining({ inboxId: row.id, errorCode: 'form_unmapped' }),
    );
    logged.mockRestore();
    expect(await leadsOf(phone)).toEqual([]);

    // Connecting the form makes the lead in the same press, and the answer says so.
    request.principal = exec;
    const input = {
      entityId: ENTITY,
      provider: 'meta_leadgen',
      externalId: formId,
      name: 'Waiting form',
      pipelineId: PUMPS.id,
      fieldMap: { full_name: 'fullName', phone_number: 'phone' },
      consent: {
        questionKey: 'call_consent',
        textVersion: 'v2',
        channels: ['call', 'whatsapp'],
        purpose: 'service',
      },
      pageToken: `EAAG${newId().replaceAll('-', '')}`,
    };
    const press = newId();
    const [saved, twice] = await Promise.all([
      connectForm(input, press),
      connectForm(input, press),
    ]);
    const done = [saved, twice].filter((r) => r.ok).map((r) => r.data);
    expect(done.length).toBeGreaterThan(0);
    expect(done[0]?.waiting).toMatchObject({ cameIn: 1, tests: 0, setAside: 0, causes: [] });
    expect(await settledRow(leadgenId)).toMatchObject({ processed: true, error_code: null });
    const [made, ...more] = await leadsOf(phone);
    // One lead for the two presses, with its owner and the consent the form's own question gave.
    expect(more).toEqual([]);
    expect(made).toMatchObject({ entity_id: ENTITY, owner_id: caller.id, consents: 2 });
    // The same press once more, long after: the same answer, and nothing made again.
    const late = await connectForm(input, press);
    expect(late).toMatchObject({ ok: true, data: { waiting: { cameIn: 1, waiting: 0 } } });
    expect(await leadsOf(phone)).toHaveLength(1);
  });

  it('says what still holds the leads up when the form is connected without its questions', async () => {
    const formId = metaId();
    const leadgenId = metaId();
    const phone = `+91${testPhone()}`;
    fetched.phones.set(leadgenId, phone);
    await LEADGEN(leadgenRequest(formId, leadgenId));
    await settledRow(leadgenId);
    request.principal = exec;
    const input = {
      entityId: ENTITY,
      provider: 'meta_leadgen',
      externalId: formId,
      name: 'Form without questions',
      pipelineId: PUMPS.id,
      fieldMap: {},
      consent: null,
      pageToken: `EAAG${newId().replaceAll('-', '')}`,
    };
    const first = await connectForm(input, newId());
    expect(first).toMatchObject({
      ok: true,
      data: { waiting: { cameIn: 0, setAside: 1, causes: ['form_not_matched'], waiting: 0 } },
    });
    if (!first.ok) throw new Error('not saved');
    const second = await connectForm(
      {
        ...input,
        sourceId: first.data.source.id,
        opened: openedSource(first.data.source),
        fieldMap: { full_name: 'fullName', phone_number: 'phone' },
      },
      newId(),
    );
    expect(second).toMatchObject({ ok: true, data: { waiting: { cameIn: 1, setAside: 0 } } });
    expect(await leadsOf(phone)).toHaveLength(1);
  });

  it('brings the leads one company left behind to the next one that connects the form', async () => {
    // Two leads came while company 1 had the form with nothing matched; it let the form go, and
    // another company connects it, matched.
    const formId = Number(metaId().slice(-11));
    const phones = [`+91${testPhone()}`, `+91${testPhone()}`];
    const leads = [`h-${newId()}`, `h-${newId()}`];
    const input = {
      entityId: 1,
      provider: 'google_leadform',
      externalId: String(formId),
      name: 'Form that moves',
      pipelineId: PUMPS.id,
      fieldMap: {},
      consent: null,
    };
    request.principal = await createTestPrincipal('executive', [1]);
    const first = await connectForm(input, newId());
    if (!first.ok) throw new Error('not saved');
    for (const [i, leadId] of leads.entries()) {
      await GOOGLE(googleRequest(formId, leadId, false, phones[i] ?? ''));
      expect(await settledRow(leadId)).toMatchObject({ error_code: 'form_map_incomplete' });
    }
    expect(
      await disconnectForm({ entityId: 1, sourceId: first.data.source.id }, newId()),
    ).toMatchObject({ ok: true });
    for (const leadId of leads) {
      expect(await settledRow(leadId)).toMatchObject({ failed: true, error_code: 'form_unmapped' });
    }
    request.principal = exec;
    const next = await connectForm(
      { ...input, entityId: ENTITY, fieldMap: { FULL_NAME: 'fullName', PHONE_NUMBER: 'phone' } },
      newId(),
    );
    expect(next).toMatchObject({
      ok: true,
      data: { waiting: { cameIn: 2, setAside: 0, waiting: 0 } },
    });
    for (const phone of phones) {
      const made = await leadsOf(phone);
      expect(made.map((l) => l.entity_id)).toEqual([ENTITY]);
    }
  });
});

describe('a delivery of several leads', () => {
  it('makes the leads still missing once the other form is connected, and skips one already made', async () => {
    const formA = metaId();
    const formB = metaId();
    const [leadA, leadB] = [metaId(), metaId()];
    const [phoneA, phoneB] = [`+91${testPhone()}`, `+91${testPhone()}`];
    fetched.phones.set(leadA, phoneA);
    fetched.phones.set(leadB, phoneB);
    const token = `EAAG${newId().replaceAll('-', '')}`;
    const source = await connect(
      'meta_leadgen',
      formA,
      { full_name: 'fullName', phone_number: 'phone' },
      { pageToken: token },
    );
    const body = JSON.stringify({
      object: 'page',
      entry: [
        {
          id: '104000000000001',
          time: 1790500000,
          changes: [formA, formB].map((formId, i) => ({
            field: 'leadgen',
            value: {
              leadgen_id: i === 0 ? leadA : leadB,
              form_id: formId,
              page_id: '104000000000001',
              created_time: 1790499990,
            },
          })),
        },
      ],
    });
    const signature = `sha256=${createHmac('sha256', TEST_WEBHOOK_ENV.META_LEADGEN_APP_SECRET)
      .update(body)
      .digest('hex')}`;
    await LEADGEN(
      new Request(`${TEST_ORIGIN}/api/v1/webhooks/meta/leadgen`, {
        method: 'POST',
        body,
        headers: { 'content-type': 'application/json', 'x-hub-signature-256': signature },
      }),
    );
    // Several changes: the delivery is keyed on its body's SHA-256.
    const eventId = createHash('sha256').update(body).digest('hex');
    const row = await settledRow(eventId);
    expect(row).toMatchObject({ failed: true, error_code: 'form_unmapped' });
    expect(await leadsOf(phoneA)).toHaveLength(1);
    expect(await leadsOf(phoneB)).toEqual([]);

    // Form A's map changes (lead A would now read differently), form B is connected.
    await connect(
      'meta_leadgen',
      formA,
      { full_name: 'fullName', phone_number: 'phone', zip_code: 'pin' },
      {
        sourceId: source.id,
        opened: {
          name: source.name,
          pipelineId: source.pipelineId,
          fieldMap: source.fieldMap,
          consent: source.consent,
          pageTokenSet: source.pageTokenSet,
        },
      },
    );
    const saved = await connect(
      'meta_leadgen',
      formB,
      { full_name: 'fullName', phone_number: 'phone' },
      { pageToken: token },
    );
    expect(saved.readAgain).toEqual([row.id]);
    await readWaiting(saved.readAgain, newId());
    expect(await settledRow(eventId)).toMatchObject({ processed: true });
    expect(await leadsOf(phoneA)).toHaveLength(1);
    expect(await leadsOf(phoneB)).toHaveLength(1);
  });
});

describe('Google lead forms', () => {
  it("records a test lead's questions and makes no lead; makes a real one with its consent", async () => {
    const formId = Number(metaId().slice(-11));
    const source = await connect('google_leadform', String(formId), {
      FULL_NAME: 'fullName',
      PHONE_NUMBER: 'phone',
      POSTAL_CODE: 'pin',
    });
    const testPhoneNo = `+91${testPhone()}`;
    const testId = `test-${newId()}`;
    expect((await GOOGLE(googleRequest(formId, testId, true, testPhoneNo))).status).toBe(200);
    expect(await settledRow(testId)).toMatchObject({ processed: true, error_code: 'test_lead' });
    expect(await leadsOf(testPhoneNo)).toEqual([]);
    const [questions] = await asMigrator(
      (m) => m<{ q: { key: string; label: string | null }[] }[]>`
        select last_questions_json as q from ingest_sources where id = ${source.id}`,
    );
    expect(questions?.q.map((q) => q.key)).toEqual([
      'FULL_NAME',
      'PHONE_NUMBER',
      'POSTAL_CODE',
      'CONSENT',
    ]);

    const phone = `+91${testPhone()}`;
    const leadId = `lead-${newId()}`;
    await GOOGLE(googleRequest(formId, leadId, false, phone));
    expect(await settledRow(leadId)).toMatchObject({ processed: true, error_code: null });
    expect(await leadsOf(phone)).toMatchObject([
      {
        source: 'google_ads',
        entity_id: ENTITY,
        consents: 2,
        campaign: { gclid: 'Cj0KCQiA-gclid' },
      },
    ]);
  });
});

describe('an identity number typed into a lead form', () => {
  it('is masked in the stored delivery, and the lead made once the form is connected holds it masked', async () => {
    // Made up, its last digit the Verhoeff check digit as a real Aadhaar number's is.
    const aadhaar = `29456789014${verhoeffCheckDigit('29456789014')}`;
    const masked = `Aadhaar XXXXXXXX${aadhaar.slice(8)}, 5 HP pump chahiye`;
    const formId = Number(metaId().slice(-11));
    const phone = `+91${testPhone()}`;
    const leadId = `lead-${newId()}`;
    const need = {
      column_id: 'NEED',
      column_name: 'What do you need',
      string_value: `Aadhaar ${aadhaar}, 5 HP pump chahiye`,
    };
    expect((await GOOGLE(googleRequest(formId, leadId, false, phone, [need]))).status).toBe(200);
    // No company has connected the form yet: set aside, holding the masked answer.
    const row = await settledRow(leadId);
    expect(row).toMatchObject({ failed: true, error_code: 'form_unmapped' });
    const [stored] = await asMigrator(
      (m) => m<{ payload: string }[]>`
        select payload_json::text as payload from webhook_inbox where id = ${row.id}`,
    );
    expect(stored?.payload).toContain(masked);
    expect(stored?.payload).not.toContain(aadhaar.slice(0, 8));
    // The phone column stays as it came: the lead needs it.
    expect(stored?.payload).toContain(phone);

    const saved = await connect('google_leadform', String(formId), {
      FULL_NAME: 'fullName',
      PHONE_NUMBER: 'phone',
      NEED: 'message',
    });
    await readWaiting(saved.readAgain, newId());
    expect(await settledRow(leadId)).toMatchObject({ processed: true });
    const [lead] = await leadsOf(phone);
    expect(lead).toMatchObject({ source: 'google_ads', entity_id: ENTITY });
    const notes = await asMigrator(
      (m) => m<{ body: string }[]>`
        select body from activities where opportunity_id = ${lead?.id ?? ''} and type = 'note'`,
    );
    expect(notes.map((n) => n.body)).toEqual([masked]);
  });
});

describe('an identity number typed into a Lead Ads form', () => {
  it('never reaches the stored delivery, which carries ids only, and the lead holds it masked', async () => {
    const aadhaar = `29456789014${verhoeffCheckDigit('29456789014')}`;
    const formId = metaId();
    const leadgenId = metaId();
    await connect(
      'meta_leadgen',
      formId,
      { full_name: 'fullName', phone_number: 'phone', what_do_you_need: 'message' },
      { pageToken: `EAAG${newId().replaceAll('-', '')}` },
    );
    const phone = `+91${testPhone()}`;
    fetched.phones.set(leadgenId, phone);
    fetched.answers.set(leadgenId, [
      { name: 'what_do_you_need', values: [`Aadhaar ${aadhaar} hai, pump chahiye`] },
    ]);
    await LEADGEN(leadgenRequest(formId, leadgenId));
    const row = await settledRow(leadgenId);
    expect(row).toMatchObject({ processed: true, error_code: null });
    const [stored] = await asMigrator(
      (m) => m<{ payload: string }[]>`
        select payload_json::text as payload from webhook_inbox where id = ${row.id}`,
    );
    expect(stored?.payload).not.toContain(aadhaar.slice(0, 8));
    const [lead] = await leadsOf(phone);
    const notes = await asMigrator(
      (m) => m<{ body: string }[]>`
        select body from activities where opportunity_id = ${lead?.id ?? ''} and type = 'note'`,
    );
    // Masked by the command runner, as every lead's details are.
    expect(notes.map((n) => n.body)).toEqual([
      `Aadhaar XXXXXXXX${aadhaar.slice(8)} hai, pump chahiye`,
    ]);
  });
});

describe('the website route', () => {
  const keyValue = memoryKeyValue();
  const verdicts: ('human' | 'bot' | 'unavailable')[] = [];
  const deps = {
    keyValue,
    enabled: true,
    verifyTurnstile: () => Promise.resolve(verdicts.shift() ?? 'human'),
    options: () => ({}),
    now: () => new Date(),
  };
  let key: { secret: string; dto: IngestKeyDto };
  let CODE = '';

  beforeAll(async () => {
    const [entity] = await asMigrator(
      (m) => m<{ code: string }[]>`select code from entities where id = ${ENTITY}`,
    );
    CODE = entity?.code ?? '';
    // An earlier run's connection of the site is archived, so this run connects it afresh.
    await asMigrator(
      (m) => m`update ingest_sources set archived_at = now()
                where provider = 'website' and external_id = 'shakti-website.example'
                  and archived_at is null`,
    );
    // The Executive's setting: a tick agrees to calls and WhatsApp, for service.
    const site = await connect('website', 'Shakti-Website.example', {}, {});
    expect(site.externalId).toBe('shakti-website.example');
    const made = newIngestKey();
    const dto = await executeCommand(exec, { entityIds: [ENTITY] }, createIngestKey, {
      entityId: ENTITY,
      label: 'Website',
      keyHash: made.keyHash,
      keyHint: made.keyHint,
      sourceId: site.id,
    });
    key = { secret: made.key, dto };
  });

  function post(body: Record<string, unknown>, headers: Record<string, string> = {}): Request {
    return new Request(`${TEST_ORIGIN}/api/v1/ingest/leads`, {
      method: 'POST',
      body: JSON.stringify(body),
      headers: {
        'content-type': 'application/json',
        'x-ingest-key': key.secret,
        ...headers,
      },
    });
  }

  const enquiry = (phone: string) => ({
    entityCode: CODE,
    name: 'Mohan Lal',
    phone,
    pin: '331001',
    message: 'Please call about a solar pump',
    utm: { source: 'google', campaign: 'rabi' },
    consent: {
      ticked: true,
      text: 'I agree to be called about my enquiry.',
      givenAt: new Date().toISOString(),
    },
    turnstileToken: 'answer',
  });

  /** The purposes of the consents recorded for a number. */
  const purposesOf = (phone: string) =>
    asMigrator(
      (m) => m<{ purpose: string; channel: string }[]>`
        select c.purpose, c.channel from consents c
          join contact_phones cp on cp.contact_id = c.contact_id
         where cp.e164 = ${phone} order by c.channel`,
    );

  it('answers 415 to a body that does not say it is JSON, and records no lead (SR1-L9)', async () => {
    const phone = `+91${testPhone()}`;
    for (const type of ['text/plain', 'application/x-www-form-urlencoded']) {
      const response = await ingestLeadRoute(post(enquiry(phone), { 'content-type': type }), deps);
      expect(response.status).toBe(415);
      expect(response.headers.get('content-disposition')).toBe('attachment');
      expect(ErrorEnvelope.parse(await response.json()).error.details?.reason).toBe(
        'content_type_not_json',
      );
    }
    expect(await purposesOf(phone)).toEqual([]);
    const taken = await ingestLeadRoute(post(enquiry(phone)), deps);
    expect(taken.status).toBe(200);
    expect(taken.headers.get('content-disposition')).toBe('attachment');
  });

  it('records a consent only for a ticked box, with the purpose and channels of the key’s site', async () => {
    const unticked = `+91${testPhone()}`;
    const base = enquiry(unticked);
    expect(
      (await ingestLeadRoute(post({ ...base, consent: { ...base.consent, ticked: false } }), deps))
        .status,
    ).toBe(200);
    const absent = `+91${testPhone()}`;
    expect(
      (await ingestLeadRoute(post({ ...enquiry(absent), consent: undefined }), deps)).status,
    ).toBe(200);
    expect(await purposesOf(unticked)).toEqual([]);
    expect(await purposesOf(absent)).toEqual([]);
    expect(await leadsOf(absent)).toHaveLength(1);

    // A body naming another purpose: the site's is recorded.
    const promo = `+91${testPhone()}`;
    const named = enquiry(promo);
    await ingestLeadRoute(
      post({ ...named, consent: { ...named.consent, purpose: 'promotional' } }),
      deps,
    );
    expect(await purposesOf(promo)).toEqual([
      { purpose: 'service', channel: 'call' },
      { purpose: 'service', channel: 'whatsapp' },
    ]);
  });

  it('takes an empty message as none', async () => {
    const phone = `+91${testPhone()}`;
    const answer = await ingestLeadRoute(post({ ...enquiry(phone), message: '   ' }), deps);
    expect(answer.status).toBe(200);
    const [notes] = await asMigrator(
      (m) => m<{ n: number }[]>`
        select count(*)::int as n from activities a
          join account_contacts ac on ac.account_id = a.account_id
          join contact_phones cp on cp.contact_id = ac.contact_id
         where cp.e164 = ${phone} and a.type = 'note'`,
    );
    expect(notes?.n).toBe(0);
  });

  it('needs the line of business from a key with no website, and records no consent for it', async () => {
    const made = newIngestKey();
    await executeCommand(exec, { entityIds: [ENTITY] }, createIngestKey, {
      entityId: ENTITY,
      label: 'Key with no site',
      keyHash: made.keyHash,
      keyHint: made.keyHint,
      sourceId: null,
    });
    const phone = `+91${testPhone()}`;
    const refused = await ingestLeadRoute(post(enquiry(phone), { 'x-ingest-key': made.key }), deps);
    expect(await refused.json()).toMatchObject({
      error: { code: 'validation_failed', details: { reason: 'lead_source_missing' } },
    });
    const ok = await ingestLeadRoute(
      post({ ...enquiry(phone), segment: 'farmer_pumps' }, { 'x-ingest-key': made.key }),
      deps,
    );
    expect(ok.status).toBe(200);
    expect(await purposesOf(phone)).toEqual([]);
  });

  it('keeps a site’s Idempotency-Key in a space of its own, so it never meets a Lead Ads key', async () => {
    // The key a Lead Ads delivery computes from a public lead id, sent by a site as its own.
    const leadAdsKey = ingestIdempotencyKey('meta_ads', `L${testPhone()}`);
    const phone = `+91${testPhone()}`;
    const body = enquiry(phone);
    const first = await ingestLeadRoute(post(body, { 'idempotency-key': leadAdsKey }), deps);
    expect(first.status).toBe(200);
    const again = await ingestLeadRoute(post(body, { 'idempotency-key': leadAdsKey }), deps);
    expect(((await again.json()) as { leadId: string }).leadId).toBe(
      ((await first.json()) as { leadId: string }).leadId,
    );
    const [stored] = await asMigrator(
      (m) => m<{ n: number }[]>`
        select count(*)::int as n from idempotency_keys where key = ${leadAdsKey}`,
    );
    expect(stored?.n).toBe(0);
  });

  it('makes the lead with its consent and stamps the key as used', async () => {
    const phone = `+91${testPhone()}`;
    const answer = await ingestLeadRoute(post(enquiry(phone)), deps);
    expect(answer.status).toBe(200);
    const body = (await answer.json()) as { leadId: string; outcome: string };
    expect(body.outcome).toBe('created');
    expect(await leadsOf(phone)).toMatchObject([
      { id: body.leadId, source: 'website', entity_id: ENTITY, consents: 2 },
    ]);
    const [used] = await asMigrator(
      (m) => m<{ used: boolean }[]>`
        select last_used_at is not null as used from ingest_keys where id = ${key.dto.id}`,
    );
    expect(used?.used).toBe(true);
    const health = await ingestHealthRoute(
      new Request(`${TEST_ORIGIN}/api/v1/ingest/health`, {
        headers: { 'x-ingest-key': key.secret },
      }),
      deps,
    );
    const allowance = (await health.json()) as {
      keyValid: boolean;
      entityCode: string;
      rateLimit: { limit: number; remaining: number };
    };
    expect(allowance).toMatchObject({
      keyValid: true,
      entityCode: CODE,
      rateLimit: { limit: INGEST_PER_MINUTE },
    });
    // This minute's enquiries with the key are counted; the health check itself is not.
    expect(allowance.rateLimit.remaining).toBeLessThanOrEqual(INGEST_PER_MINUTE - 1);
  });

  it('notes the website’s last lead with the lead, and with nothing else that arrives', async () => {
    const lastLead = async () => {
      const [row] = await asMigrator(
        (m) => m<{ at: Date | null; questions: unknown }[]>`
          select last_lead_at as at, last_questions_json as questions from ingest_sources
           where id = ${key.dto.sourceId}`,
      );
      return row;
    };
    const forget = () =>
      asMigrator(
        (m) => m`update ingest_sources set last_lead_at = null where id = ${key.dto.sourceId}`,
      );
    await forget();
    const phone = `+91${testPhone()}`;
    const once = { 'idempotency-key': newId() };
    const started = Date.now();
    const body = enquiry(phone);
    const made = await ingestLeadRoute(post(body, once), deps);
    expect(await made.json()).toMatchObject({ outcome: 'created' });
    const noted = await lastLead();
    expect(noted?.at?.getTime()).toBeGreaterThanOrEqual(started - 1000);
    expect(noted?.questions).toEqual([]);
    // What the page shows is this moment.
    const { sources } = await executeQuery(exec, { entityIds: [ENTITY] }, (ctx) =>
      listIngestSources(ctx, { entityId: ENTITY }),
    );
    expect(sources.find((s) => s.id === key.dto.sourceId)?.lastLeadAt).toBe(
      noted?.at?.toISOString(),
    );

    // The same enquiry sent twice, one more from the same person, and one that is refused.
    await forget();
    expect((await ingestLeadRoute(post(body, once), deps)).status).toBe(200);
    const joined = await ingestLeadRoute(post(enquiry(phone)), deps);
    expect(await joined.json()).toMatchObject({ outcome: 'attached' });
    verdicts.push('bot');
    expect((await ingestLeadRoute(post(enquiry(`+91${testPhone()}`)), deps)).ok).toBe(false);
    const unknownLine = { ...enquiry(`+91${testPhone()}`), entityCode: 'NOT-OURS' };
    expect((await ingestLeadRoute(post(unknownLine), deps)).ok).toBe(false);
    expect((await lastLead())?.at).toBeNull();
  });

  it.each([
    { names: 'its own line', segment: 'farmer_pumps' },
    { names: 'another line', segment: 'residential_rooftop' },
  ])('notes the website’s last lead when the enquiry names $names', async ({ segment }) => {
    const siteId = key.dto.sourceId;
    await asMigrator((m) => m`update ingest_sources set last_lead_at = null where id = ${siteId}`);
    const phone = `+91${testPhone()}`;
    const started = Date.now();
    const answer = await ingestLeadRoute(post({ ...enquiry(phone), segment }), deps);
    expect(await answer.json()).toMatchObject({ outcome: 'created' });
    // The enquiry's line is the lead's, and the website is the one its key belongs to.
    const [made] = await asMigrator(
      (m) => m<{ line: string }[]>`
        select pl.segment as line from opportunities o
          join pipelines pl on pl.id = o.pipeline_id
          join account_contacts ac on ac.account_id = o.account_id
          join contact_phones cp on cp.contact_id = ac.contact_id
         where cp.e164 = ${phone}`,
    );
    expect(made?.line).toBe(segment);
    const noted = await asMigrator(
      (m) => m<{ id: string }[]>`
        select id from ingest_sources
         where provider = 'website' and last_lead_at >= ${new Date(started - 1000)}
           and entity_id = ${ENTITY}`,
    );
    expect(noted.map((s) => s.id)).toEqual([siteId]);
  });

  it('refuses a failed Turnstile check, another company, an unknown key and a revoked key, writing nothing', async () => {
    const phone = `+91${testPhone()}`;
    verdicts.push('bot');
    const bot = await ingestLeadRoute(post(enquiry(phone)), deps);
    expect(bot.status).toBe(403);
    expect(await bot.json()).toMatchObject({ error: { details: { reason: 'turnstile_failed' } } });
    verdicts.push('unavailable');
    expect((await ingestLeadRoute(post(enquiry(phone)), deps)).status).toBe(503);
    const other = await ingestLeadRoute(post({ ...enquiry(phone), entityCode: 'ZZ' }), deps);
    expect(await other.json()).toMatchObject({
      error: { code: 'forbidden', details: { reason: 'ingest_key_other_company' } },
    });
    const unknown = await ingestLeadRoute(
      post(enquiry(phone), { 'x-ingest-key': newIngestKey().key }),
      deps,
    );
    expect(unknown.status).toBe(401);
    expect(await leadsOf(phone)).toEqual([]);

    const made = newIngestKey();
    const revoked = await executeCommand(exec, { entityIds: [ENTITY] }, createIngestKey, {
      entityId: ENTITY,
      label: 'Old website',
      keyHash: made.keyHash,
      keyHint: made.keyHint,
      sourceId: null,
    });
    await executeCommand(exec, { entityIds: [ENTITY] }, revokeIngestKey, {
      entityId: ENTITY,
      keyId: revoked.id,
    });
    const refused = await ingestLeadRoute(post(enquiry(phone), { 'x-ingest-key': made.key }), deps);
    expect(refused.status).toBe(401);
    expect(await refused.json()).toMatchObject({
      error: { code: 'unauthorized', details: { reason: 'ingest_key_refused' } },
    });
    expect(await leadsOf(phone)).toEqual([]);
  });

  it('allows 60 a minute per key', async () => {
    const made = newIngestKey();
    await executeCommand(exec, { entityIds: [ENTITY] }, createIngestKey, {
      entityId: ENTITY,
      label: 'Busy website',
      keyHash: made.keyHash,
      keyHint: made.keyHint,
      sourceId: null,
    });
    // One instant for every request, so the run never crosses into the next minute.
    const fixed = new Date('2026-11-15T06:30:10Z');
    const steady = { ...deps, now: () => fixed };
    const statuses: number[] = [];
    for (let i = 0; i <= INGEST_PER_MINUTE; i += 1) {
      // A body the contract refuses: counted, but no lead, so the run stays quick.
      const answer = await ingestLeadRoute(post({}, { 'x-ingest-key': made.key }), steady);
      statuses.push(answer.status);
    }
    expect(statuses.slice(0, INGEST_PER_MINUTE).every((s) => s === 400)).toBe(true);
    expect(statuses.at(-1)).toBe(429);
  });
});
