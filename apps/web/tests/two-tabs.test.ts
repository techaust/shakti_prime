import { ErrorEnvelope, newId, type Principal } from '@shakti/contracts';
import { loadUserGrants } from '@shakti/db/grants';
import {
  asMigrator,
  closeDb,
  createTestTeam,
  createTestUser,
  roleId,
  type TestUser,
} from '@shakti/db/testing';
import {
  createAiProvider,
  fakeModelTransport,
  memoryFileStore,
  memoryKeyValue,
  memoryLogger,
  recordedAskTransport,
  resolvePrincipalFromGrants,
  STAND_IN_ASK,
} from '@shakti/domain';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// Two tabs of one browser, in two companies (docs/07-security.md §3.1). The company in view is a
// cookie, so a change in one tab holds for all: a form opened for the first company is sent when
// the cookie names the second one, or all of them. The person's roles are rows of the database and
// the caller is worked out from them and the cookie, as the session does; the actions, the routes,
// the commands and the database are real. The cookie and the headers are stand-ins.

const browser = vi.hoisted((): { cookie: number | undefined; person: string } => ({
  cookie: undefined,
  person: '',
}));

async function caller(): Promise<Principal | undefined> {
  const rows = await loadUserGrants(browser.person);
  let found = resolvePrincipalFromGrants(browser.person, rows, browser.cookie);
  if (found.kind === 'entity_not_held') {
    found = resolvePrincipalFromGrants(browser.person, rows, undefined);
  }
  return found.kind === 'principal' ? found.principal : undefined;
}

vi.mock('next/headers', () => ({
  headers: () => Promise.resolve(new Headers()),
  cookies: () => Promise.resolve({ get: () => undefined, set: () => undefined }),
}));
vi.mock('../src/auth/current-principal', () => ({
  ACTIVE_ENTITY_COOKIE: 'entity',
  TWO_FACTOR_PENDING_COOKIE: 'shakti.two_factor',
  currentPrincipal: () => caller(),
  currentPrincipalQuietly: () => caller(),
  currentSession: () => Promise.resolve(undefined),
  forgetPrincipal: () => Promise.resolve(),
}));
const store = memoryFileStore('two-tabs');
vi.mock('../src/files/store', () => ({ fileStore: () => store }));

const { sendFeedback, requestGuide } = await import('../src/actions/help');
const { markAllNoticesRead, markNoticesRead } = await import('../src/actions/notifications');
const { setUserRoles } = await import('../src/actions/admin');
const { archiveTag, createTag } = await import('../src/actions/crm');
const { dialCall, playRecording } = await import('../src/actions/dialling');
const { openWaitingDocument } = await import('../src/actions/document-collection');
const { openDocument } = await import('../src/actions/documents');
const { finishUpload, startUpload } = await import('../src/actions/files');
const { savePresence } = await import('../src/actions/handover');
const { startImport } = await import('../src/actions/imports');
const { exportInventoryReport } = await import('../src/actions/inventory-reports');
const { openKnowledgeFile } = await import('../src/actions/knowledge');
const { openVoiceNote } = await import('../src/actions/messaging');
const { draftFromVaultFile } = await import('../src/actions/playbook');
const { pressOutcome } = await import('../src/actions/press');
const { makeSalarySheetFile } = await import('../src/actions/salary-sheets');
const { confirmVoiceCommand, discardVoiceCommand } = await import('../src/actions/voice');
const { askRoute } = await import('../src/ask/route');
const { askRouteDeps } = await import('../src/ask/route-deps');
const { sessionRouteDeps } = await import('../src/voice/route-deps');

const { openedForHeader } = await import('../src/opened-for');
const { startVoiceSessionRoute } = await import('../src/voice/handlers');
const { newSigningKeyJson } = await import('../src/realtime/test-keys');

const ISSUER = 'http://localhost:3000';
/** What a form sends beside its input: its key, and the companies its page was drawn for. */
const sent = (openedFor: number[]) => ({ key: newId(), openedFor });

let person: TestUser;
let single: TestUser;
let teamOf: (entityId: number) => string;

beforeAll(async () => {
  const first = await createTestTeam(1, 'two tabs 1');
  const second = await createTestTeam(2, 'two tabs 2');
  teamOf = (entityId) => (entityId === 1 ? first : second);
  person = await createTestUser(
    [1, 2].map((entityId) => ({ entityId, roleKey: 'executive', teamId: teamOf(entityId) })),
    { twoFactorEnabled: true },
  );
  single = await createTestUser([{ entityId: 1, roleKey: 'executive', teamId: teamOf(1) }], {
    twoFactorEnabled: true,
  });
});
afterAll(async () => {
  await closeDb();
});
beforeEach(() => {
  browser.person = person.id;
  browser.cookie = 1;
});

/** The companies each row of the caller's was filed under. */
const feedbackIn = (text: string) =>
  asMigrator(async (m) =>
    (
      await m<{ entity_id: number }[]>`select entity_id from help_feedback where body = ${text}`
    ).map((r) => r.entity_id),
  );
const rolesOf = (user: string) =>
  asMigrator(async (m) =>
    (
      await m<{ entity_id: number }[]>`select entity_id from user_entity_roles
          where user_id = ${user} order by entity_id`
    ).map((r) => r.entity_id),
  );

describe('a form opened for the first company', () => {
  it('sends feedback to no other company', async () => {
    const text = `Two tabs ${newId()}`;
    browser.cookie = 2;
    expect(await sendFeedback({ screen: 'leads', text }, sent([1]))).toMatchObject({
      ok: false,
      error: 'company_changed',
    });
    expect(await feedbackIn(text)).toEqual([]);
  });

  it('sends feedback to its own company when every company is in view', async () => {
    const text = `Two tabs ${newId()}`;
    browser.cookie = undefined;
    expect(await sendFeedback({ screen: 'leads', text }, sent([1]))).toMatchObject({ ok: true });
    expect(await feedbackIn(text)).toEqual([1]);
  });

  it('files a guide under no other company', async () => {
    const guides = () =>
      asMigrator(
        async (m) =>
          (
            await m<{ n: number }[]>`select count(*)::int as n from files
            where purpose = 'role_guide' and entity_id = 2`
          )[0]?.n,
      );
    const before = await guides();
    browser.cookie = 2;
    const answer = await requestGuide({}, sent([1]));
    expect(await guides()).toBe(before);
    expect(answer).toMatchObject({ ok: false, error: 'company_changed' });
  });

  it('marks no notice of another company read', async () => {
    const [first, second] = [newId(), newId()];
    await asMigrator(async (m) => {
      for (const [id, entity] of [
        [first, 1],
        [second, 2],
      ] as const) {
        await m`insert into notifications (id, user_id, entity_id, type, subject_type, subject_id, dedupe_key)
          values (${id}, ${person.id}, ${entity}, 'lead_assigned', 'opportunity', ${newId()}, ${id})`;
      }
    });
    const unread = () =>
      asMigrator(async (m) =>
        (
          await m<{ id: string }[]>`select id from notifications
              where user_id = ${person.id} and read_at is null order by entity_id`
        ).map((r) => r.id),
      );
    const shown = { ids: [first, second], more: false };
    browser.cookie = 2;
    const refused = await markAllNoticesRead(shown, sent([1]));
    expect(await unread()).toEqual([first, second]);
    expect(refused).toMatchObject({ ok: false, error: 'company_changed' });
    browser.cookie = undefined;
    expect(await markAllNoticesRead(shown, sent([1]))).toMatchObject({ ok: true });
    expect(await unread()).toEqual([second]);
    // By id, a notice of the first company is not in the second one's view: none is marked.
    browser.cookie = 1;
    expect(await markNoticesRead({ ids: [second] }, sent([2]))).toMatchObject({
      ok: true,
      data: { read: 0 },
    });
    expect(await unread()).toEqual([second]);
  });

  it('takes no role away that the person was given in another company meanwhile', async () => {
    const colleague = await createTestUser([
      { entityId: 1, roleKey: 'tele_caller_cc', teamId: teamOf(1) },
    ]);
    // The form was opened while viewing company 1; the role in company 2 was given since.
    await asMigrator(
      (m) => m`insert into user_entity_roles (id, user_id, entity_id, role_id, team_id)
        values (${newId()}, ${colleague.id}, 2, ${roleId('tele_caller_cc')}, ${teamOf(2)})`,
    );
    const input = {
      userId: colleague.id,
      entityRoles: [{ entityId: 1, roleKey: 'tele_caller_cc', teamId: teamOf(1) }],
      rolesRead: [{ entityId: 1, roleKey: 'tele_caller_cc', teamId: teamOf(1) }],
    };
    browser.cookie = undefined;
    const answer = await setUserRoles(input, sent([1]));
    expect(await rolesOf(colleague.id)).toEqual([1, 2]);
    expect(answer).toMatchObject({ ok: false, error: 'user_roles_outside_scope' });
    browser.cookie = 2;
    expect(await setUserRoles(input, sent([1]))).toMatchObject({
      ok: false,
      error: 'company_changed',
    });
    expect(await rolesOf(colleague.id)).toEqual([1, 2]);
  });

  it('says that the company changed when its own company is no longer in view', async () => {
    const name = `Two tabs ${newId().slice(-6)}`;
    const made = () =>
      asMigrator(async (m) =>
        (await m`select entity_id from tags where name = ${name}`).map(
          (r) => r.entity_id as number,
        ),
      );
    browser.cookie = 2;
    const refused = await createTag({ entityId: 1, name }, sent([1]));
    expect(await made()).toEqual([]);
    expect(refused).toMatchObject({ ok: false, error: 'company_changed' });
    // Every company in view holds the form's own too: saved where it was opened for.
    browser.cookie = undefined;
    expect(await createTag({ entityId: 1, name }, sent([1]))).toMatchObject({ ok: true });
    expect(await made()).toEqual([1]);
  });

  it('is refused after the role in its company was taken away', async () => {
    const mover = await createTestUser(
      [1, 2].map((entityId) => ({ entityId, roleKey: 'executive', teamId: teamOf(entityId) })),
      { twoFactorEnabled: true },
    );
    browser.person = mover.id;
    await asMigrator(
      (m) => m`delete from user_entity_roles where user_id = ${mover.id} and entity_id = 1`,
    );
    // The cookie still names company 1; the session falls back to what is left, company 2.
    const text = `Two tabs ${newId()}`;
    const feedback = await sendFeedback({ screen: 'leads', text }, sent([1]));
    expect(await feedbackIn(text)).toEqual([]);
    expect(feedback).toMatchObject({ ok: false, error: 'company_changed' });
    expect(await createTag({ entityId: 1, name: text.slice(0, 20) }, sent([1]))).toMatchObject({
      ok: false,
      error: 'company_changed',
    });
  });
});

describe('a write that a screen sends without a form, opened for the first company', () => {
  // Each names a record nobody made, or a company alone: what it is refused for is what is tried.
  const id = newId();
  const upload = {
    purpose: 'import',
    name: 'leads.csv',
    contentType: 'text/csv',
    size: 5,
    sha256: 'ab'.repeat(32),
  };
  const writes: [string, (entityId: number, beside: unknown) => Promise<unknown>][] = [
    ['an upload', (entityId, beside) => startUpload({ entityId, ...upload }, beside)],
    ['the end of one', (_, beside) => finishUpload({ fileId: id, purpose: 'import' }, beside)],
    [
      'an import',
      (entityId, beside) => startImport({ entityId, kind: 'leads', fileId: id }, beside),
    ],
    [
      'taking new leads',
      (entityId, beside) => savePresence({ entityId, presence: 'present' }, beside),
    ],
    [
      'a dial',
      (entityId, beside) =>
        dialCall({ entityId, opportunityId: id, seen: { phoneLast4: '0001' } }, beside),
    ],
    [
      'listening to a call',
      (entityId, beside) => playRecording({ entityId, providerCallId: id }, beside),
    ],
    ['a paper opened', (entityId, beside) => openDocument({ entityId, documentId: id }, beside)],
    [
      'a waiting paper opened',
      (entityId, beside) => openWaitingDocument({ entityId, intakeId: id }, beside),
    ],
    ['a vault file opened', (_, beside) => openKnowledgeFile(id, false, beside)],
    [
      'a draft from one',
      (entityId, beside) => draftFromVaultFile({ entityId, knowledgeFileId: id }, beside),
    ],
    [
      'a voice note played',
      (entityId, beside) => openVoiceNote({ entityId, messageId: id }, false, beside),
    ],
    [
      'a stock report',
      (entityId, beside) =>
        exportInventoryReport({ report: 'stock_on_hand', entityId, filters: {} }, beside),
    ],
    [
      'the file of a salary sheet',
      (entityId, beside) => makeSalarySheetFile({ entityId, sheetId: id }, beside),
    ],
    [
      'a proposal confirmed',
      (entityId, beside) => confirmVoiceCommand({ id, entityIds: [entityId] }, beside),
    ],
    [
      'a proposal put aside',
      (entityId, beside) => discardVoiceCommand({ id, entityIds: [entityId] }, beside),
    ],
  ];

  it.each(writes)('says that the company changed: %s', async (_name, write) => {
    browser.cookie = 2;
    expect(await write(1, sent([1]))).toEqual({ ok: false, error: 'company_changed' });
    // The company is the reason: with its own in view the same is answered for what it is.
    browser.cookie = 1;
    expect(await write(1, sent([1]))).not.toMatchObject({ error: 'company_changed' });
  });
});

describe('a question to the assistant and a talk opened for the first company', () => {
  const ask = async (companies: number[]) => {
    const keyValue = memoryKeyValue();
    const provider = createAiProvider({
      claude: recordedAskTransport(() => STAND_IN_ASK),
      voyage: fakeModelTransport(),
      keyValue,
      logger: memoryLogger(),
    });
    const response = await askRoute(
      new Request(`${ISSUER}/api/v1/ask`, {
        method: 'POST',
        headers: {
          origin: ISSUER,
          'content-type': 'application/json',
          ...openedForHeader(companies),
        },
        body: JSON.stringify({ question: 'How many leads came in this week?' }),
      }),
      { ...askRouteDeps(), keyValue, provider: () => provider, env: { BETTER_AUTH_URL: ISSUER } },
    );
    return { status: response.status, text: await response.text() };
  };
  const conversations = () =>
    asMigrator(async (m) =>
      (await m`select entity_ids from ask_conversations where user_id = ${person.id}`).map((r) =>
        (r.entity_ids as number[]).join(),
      ),
    );

  it('answers no question from another company', async () => {
    browser.cookie = 2;
    const refused = await ask([1]);
    expect(await conversations()).toEqual([]);
    expect(refused.status).toBe(403);
    expect(ErrorEnvelope.parse(JSON.parse(refused.text)).error.details).toEqual({
      reason: 'company_changed',
    });
    browser.cookie = undefined;
    expect((await ask([1])).status).toBe(200);
    expect(await conversations()).toEqual(['1']);
  });

  it('starts no talk about another company', async () => {
    const env = {
      BETTER_AUTH_URL: ISSUER,
      BOS_JWT_CURRENT_KEY: await newSigningKeyJson('current'),
      LIVEKIT_URL: 'wss://shakti-test.livekit.cloud',
      LIVEKIT_API_KEY: 'APItestkey',
      LIVEKIT_API_SECRET: 'a test secret that is long enough for the room tokens',
    };
    const start = (companies: number[]) =>
      startVoiceSessionRoute(
        new Request(`${ISSUER}/api/v1/voice/session`, {
          method: 'POST',
          headers: {
            origin: ISSUER,
            'content-type': 'application/json',
            ...openedForHeader(companies),
          },
          body: JSON.stringify({ mode: 'ask', consentRecording: false }),
        }),
        {
          ...sessionRouteDeps(),
          keyValue: memoryKeyValue(),
          rooms: () => ({
            createRoom: () => Promise.resolve({ ms: 1 }),
            createAgentRoom: () => Promise.resolve({ ms: 1 }),
            deleteRoom: () => Promise.resolve({ ms: 1 }),
            listRooms: () => Promise.resolve({ ms: 1, count: 0 }),
          }),
          env,
        },
      );
    const talks = () =>
      asMigrator(async (m) =>
        (await m`select entity_ids from voice_sessions where user_id = ${person.id}`).map((r) =>
          (r.entity_ids as number[]).join(),
        ),
      );
    browser.cookie = 2;
    const refused = await start([1]);
    expect(await talks()).toEqual([]);
    expect(refused.status).toBe(403);
    expect(ErrorEnvelope.parse(await refused.json()).error.details).toEqual({
      reason: 'company_changed',
    });
    browser.cookie = undefined;
    expect((await start([1])).status).toBe(200);
    expect(await talks()).toEqual(['1']);
  });
});

describe('the companies a page says it was drawn for', () => {
  it('widen nothing, and are asked for', async () => {
    const text = `Two tabs ${newId()}`;
    // A person of company 1 alone who names company 2 as theirs.
    browser.person = single.id;
    for (const openedFor of [[2], [2, 1], [1, 2]]) {
      const answer = await sendFeedback({ screen: 'leads', text }, sent(openedFor));
      if (openedFor[0] === 1) continue;
      expect(answer).toMatchObject({ ok: false, error: 'company_changed' });
    }
    expect(await feedbackIn(text)).toEqual([1]);
    expect(await createTag({ entityId: 2, name: 'Two tabs' }, sent([2]))).toMatchObject({
      ok: false,
      error: 'company_changed',
    });
    // Nothing said, or a key alone as an older page sends it: not guessed.
    browser.person = person.id;
    for (const unsaid of [undefined, newId()]) {
      expect(await sendFeedback({ screen: 'leads', text }, unsaid)).toMatchObject({
        ok: false,
        error: 'company_changed',
      });
      expect(await markAllNoticesRead(undefined, unsaid)).toMatchObject({ ok: false });
    }
    expect(
      await sendFeedback({ screen: 'leads', text }, { key: 'x', openedFor: [1] }),
    ).toMatchObject({ ok: false, error: 'validation_failed' });
    expect(await feedbackIn(text)).toEqual([1]);
  });

  it('refuse a page drawn again for another company around what was typed', async () => {
    // The page now hands the form company 2; the form was opened for company 1.
    browser.cookie = 2;
    const name = `Two tabs ${newId().slice(-6)}`;
    expect(await createTag({ entityId: 2, name }, sent([1]))).toMatchObject({
      ok: false,
      error: 'company_changed',
    });
    browser.cookie = undefined;
    expect(await createTag({ entityId: 2, name }, sent([1]))).toMatchObject({ ok: false });
    const made = await createTag({ entityId: 2, name }, sent([1, 2]));
    expect(made).toMatchObject({ ok: true });
    // A form that names only its record is of the record's company, and held to the same.
    const tagId = made.ok ? made.data.id : '';
    const archived = () =>
      asMigrator(
        async (m) =>
          (await m`select 1 from tags where id = ${tagId} and archived_at is not null`).length,
      );
    for (const cookie of [2, undefined]) {
      browser.cookie = cookie;
      expect(await archiveTag({ tagId }, sent([1]))).toMatchObject({
        ok: false,
        error: 'company_changed',
      });
      expect(await archived()).toBe(0);
    }
    expect(await archiveTag({ tagId }, sent([2]))).toMatchObject({ ok: true });
    expect(await archived()).toBe(1);
  });

  it('never tell a lost press that nothing was saved, whichever company is in view', async () => {
    const form = sent([1]);
    expect(await createTag({ entityId: 1, name: `Lost ${newId().slice(-6)}` }, form)).toMatchObject(
      {
        ok: true,
      },
    );
    for (const inView of [1, undefined]) {
      browser.cookie = inView;
      expect(await pressOutcome({ key: form.key })).toMatchObject({
        ok: true,
        data: { state: 'saved', answer: { entityId: 1 } },
      });
    }
    // Another tab went over to the second company: the first one's record is not told there, but
    // not denied either, so that nobody presses again in the belief that nothing was made.
    browser.cookie = 2;
    const there = await pressOutcome({ key: form.key });
    expect(there.ok ? there.data.state : 'refused').not.toBe('none');
  });

  it('leave a repeat of a save its own answer', async () => {
    const form = sent([1]);
    const name = `Two tabs ${newId().slice(-6)}`;
    const first = await createTag({ entityId: 1, name }, form);
    expect(first).toMatchObject({ ok: true });
    browser.cookie = undefined;
    expect(await createTag({ entityId: 1, name }, form)).toEqual(first);
  });
});

it('changes nothing for a person of one company', async () => {
  browser.person = single.id;
  browser.cookie = undefined;
  const text = `Two tabs ${newId()}`;
  expect(await sendFeedback({ screen: 'leads', text }, sent([1]))).toMatchObject({ ok: true });
  expect(await feedbackIn(text)).toEqual([1]);
});
