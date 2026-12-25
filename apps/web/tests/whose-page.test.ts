import { ErrorEnvelope, newId, type Principal } from '@shakti/contracts';
import { closeAuthDb } from '@shakti/db/auth';
import { closeOutboxDb } from '@shakti/db/outbox';
import { asMigrator, closeDb, createTestPrincipal, everyTable } from '@shakti/db/testing';
import {
  createAiProvider,
  fakeModelTransport,
  memoryFileStore,
  memoryKeyValue,
  memoryLogger,
  recordedAskTransport,
  STAND_IN_ASK,
} from '@shakti/domain';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { defaultAuthDeps } from '../src/auth/deps';
import { fromPageOf } from './support/from-page';

// One browser, two people (docs/07-security.md §3.1). The first has a page open; the second signs in
// in another tab, so the session is theirs. What the first one's page sends then is refused before
// anything runs, and what it reads says whom it was read for, so the page does not show it
// (`settle()`). The actions, the routes, the commands and the database are real; the session is a
// stand-in that names the second person. `company-of-a-write.test.ts` sends every command.

const browser = vi.hoisted((): { signedIn: Principal | undefined } => ({ signedIn: undefined }));
const store = memoryFileStore('whose-page');

vi.mock('next/headers', () => ({
  headers: () => Promise.resolve(new Headers()),
  cookies: () =>
    Promise.resolve({ get: () => undefined, set: () => undefined, delete: () => undefined }),
}));
vi.mock('next-intl/server', () => ({
  getTranslations: () => Promise.resolve((key: string) => key),
}));
vi.mock('../src/auth/current-principal', () => {
  const signedIn = () => Promise.resolve(browser.signedIn);
  const session = () =>
    Promise.resolve(
      browser.signedIn && {
        session: { userId: browser.signedIn.id, sessionId: browser.signedIn.id },
        principal: browser.signedIn,
        access: { name: 'Birju', entities: [] },
      },
    );
  return {
    ACTIVE_ENTITY_COOKIE: 'entity',
    TWO_FACTOR_PENDING_COOKIE: 'shakti.two_factor',
    currentPrincipal: signedIn,
    currentPrincipalQuietly: signedIn,
    currentPrincipalIn: signedIn,
    currentSession: session,
    currentSessionQuietly: session,
    forgetPrincipal: () => Promise.resolve(),
  };
});
vi.mock('../src/files/store', () => ({
  fileStore: () => store,
  requireFileStore: () => store,
}));

interface Answer {
  ok: boolean;
  error?: string;
  person?: string;
}
type Action = (...input: unknown[]) => Promise<Answer>;

/** Every action of the BOS's own screens; the sign-in's (`auth.ts`) answer a form, not a page. */
const ACTIONS = join(import.meta.dirname, '../src/actions');
const FILES = readdirSync(ACTIONS).filter(
  (name) =>
    name.endsWith('.ts') &&
    !name.endsWith('.test.ts') &&
    name !== 'auth.ts' &&
    readFileSync(join(ACTIONS, name), 'utf8').includes("'use server'"),
);

/** Read their input before they ask who is there, so each is given a right one. */
const ASKED: Record<string, unknown> = {
  homePipeline: 'manager',
  homeWaitingList: { kind: 'team_calls_late', entityId: 1 },
  listTeamQueues: {},
  teamProgress: {},
};

let first: Principal;
let second: Principal;
beforeAll(async () => {
  first = await createTestPrincipal('executive');
  second = await createTestPrincipal('executive');
  browser.signedIn = second;
});
afterAll(async () => {
  await closeAuthDb();
  await closeOutboxDb();
  await closeDb();
});

describe('what any action answers', () => {
  it.each(FILES)('says in %s whom it was answered for', { timeout: 60_000 }, async (file) => {
    const actions = (await import(`../src/actions/${file.replace('.ts', '')}`)) as Record<
      string,
      Action
    >;
    const silent: string[] = [];
    for (const [name, action] of Object.entries(actions)) {
      // With nothing to go on, a read of a list answers it and everything else refuses its input.
      const answer = await (name in ASKED ? action(ASKED[name]) : action());
      if (answer.person !== second.id) silent.push(`${name}: ${JSON.stringify(answer)}`);
    }
    expect(silent, 'find the caller with signedIn(), inside toResult()').toEqual([]);
  });
});

describe('a page of the first person, once the second has signed in', () => {
  const crm = () => import('../src/actions/crm');
  /** One of each way out of a page: a form, a press outside one, a file, a paper, a call. */
  const SENT: [name: string, send: (beside: unknown) => Promise<Answer>][] = [
    ['a tag', async (b) => (await crm()).createTag({ entityId: 1, name: newId().slice(-9) }, b)],
    [
      'feedback',
      async (b) =>
        (await import('../src/actions/help')).sendFeedback({ screen: 'leads', text: newId() }, b),
    ],
    [
      'the theme',
      async (b) => (await import('../src/actions/profile')).saveTheme({ theme: 'dark' }, b),
    ],
    [
      'all notices read',
      async (b) => (await import('../src/actions/notifications')).markAllNoticesRead(undefined, b),
    ],
    [
      'a stock report to download',
      async (b) =>
        (await import('../src/actions/inventory-reports')).exportInventoryReport(
          { entityId: 1, report: 'stock_on_hand', filters: {} },
          b,
        ),
    ],
    [
      'a customer paper to open',
      async (b) =>
        (await import('../src/actions/documents')).openDocument(
          { entityId: 1, documentId: newId() },
          b,
        ),
    ],
    [
      'a waiting paper to open',
      async (b) =>
        (await import('../src/actions/document-collection')).openWaitingDocument(
          { entityId: 1, intakeId: newId() },
          b,
        ),
    ],
    [
      'a vault file to open',
      async (b) =>
        (await import('../src/actions/knowledge')).openKnowledgeFile(newId(), undefined, b),
    ],
    [
      'a voice note to play',
      async (b) =>
        (await import('../src/actions/messaging')).openVoiceNote(
          { entityId: 1, messageId: newId() },
          undefined,
          b,
        ),
    ],
    [
      'a recorded call to play',
      async (b) =>
        (await import('../src/actions/dialling')).playRecording(
          { entityId: 1, providerCallId: newId() },
          b,
        ),
    ],
    [
      'a call to place',
      async (b) =>
        (await import('../src/actions/dialling')).dialCall(
          { entityId: 1, opportunityId: newId() },
          b,
        ),
    ],
    [
      'a salary sheet file to make',
      async (b) =>
        (await import('../src/actions/salary-sheets')).makeSalarySheetFile(
          { entityId: 1, sheetId: newId() },
          b,
        ),
    ],
    [
      'a spoken command to confirm',
      async (b) =>
        (await import('../src/actions/voice')).confirmVoiceCommand(
          { id: newId(), entityIds: [1] },
          b,
        ),
    ],
    [
      'a file to upload',
      async (b) =>
        (await import('../src/actions/files')).startUpload(
          {
            entityId: 1,
            purpose: 'knowledge',
            name: 'Pump.pdf',
            contentType: 'application/pdf',
            size: 10,
            sha256: 'ab'.repeat(32),
          },
          b,
        ),
    ],
    [
      'an upload that has landed',
      async (b) =>
        (await import('../src/actions/files')).finishUpload(
          { fileId: newId(), purpose: 'knowledge' },
          b,
        ),
    ],
    [
      'a vault file to draft rules from',
      async (b) =>
        (await import('../src/actions/playbook')).draftFromVaultFile(
          { knowledgeFileId: newId(), entityId: 1 },
          b,
        ),
    ],
    [
      'a question to the vault',
      async (b) =>
        (await import('../src/actions/knowledge')).searchKnowledge({ query: 'pump depth' }, b),
    ],
    [
      'its own company back in view',
      async (b) => (await import('../src/actions/company')).stayInCompany({ company: null }, b),
    ],
    [
      'a phone signed out, with the first one’s password',
      async (b) =>
        (await import('../src/actions/sign-ins')).signOutOwnPhone(
          { deviceId: newId(), currentPassword: 'the first one’s own password' },
          b,
        ),
    ],
  ];

  it.each(SENT)('sends %s, and nothing anywhere is written', async (_name, send) => {
    // Counts, spend and locks stand in the store beside the database, and a model is paid.
    const { keyValue } = defaultAuthDeps();
    const stored = (['incr', 'set', 'del'] as const)
      .filter((write) => typeof keyValue[write] === 'function')
      .map((write) => vi.spyOn(keyValue, write));
    const before = await everyTable();
    const page = fromPageOf(first, newId());
    // Whose page it is, one that does not say, a name made up, and a key alone as an older page sent.
    for (const beside of [
      page,
      { ...page, person: undefined },
      { ...page, person: 'x' },
      newId(),
    ]) {
      expect(await send(beside)).toMatchObject({
        ok: false,
        error: expect.stringMatching(/^(person|company)_changed$/) as string,
      });
    }
    expect(await send(page)).toMatchObject({ error: 'person_changed' });
    expect(await send(undefined)).toMatchObject({ ok: false });
    expect(await everyTable()).toEqual(before);
    for (const write of stored) {
      expect(write).not.toHaveBeenCalled();
      write.mockRestore();
    }
  });

  it('is told so by the routes of a question, a talk and the live updates', async () => {
    const issuer = 'http://localhost:3000';
    const { openedForHeader } = await import('../src/opened-for-said');
    const { askRoute } = await import('../src/ask/route');
    const { askRouteDeps } = await import('../src/ask/route-deps');
    const { startVoiceSessionRoute } = await import('../src/voice/handlers');
    const { sessionRouteDeps } = await import('../src/voice/route-deps');
    const { issueRealtimeToken } = await import('../src/realtime/handlers');
    const { issueGrantThroughCommand } = await import('../src/realtime/issue');
    const { newSigningKeyJson } = await import('../src/realtime/test-keys');
    const keyValue = memoryKeyValue();
    const env = {
      BETTER_AUTH_URL: issuer,
      BOS_JWT_CURRENT_KEY: await newSigningKeyJson('current'),
    };
    const provider = createAiProvider({
      claude: recordedAskTransport(() => STAND_IN_ASK),
      voyage: fakeModelTransport(),
      keyValue,
      logger: memoryLogger(),
    });
    const from = (body: object, of: Principal | undefined) =>
      new Request(`${issuer}/api/v1`, {
        method: 'POST',
        headers: {
          origin: issuer,
          'content-type': 'application/json',
          ...openedForHeader(of && { person: of.id, companies: of.entityIds }),
        },
        body: JSON.stringify(body),
      });
    const routes: ((of: Principal | undefined) => Promise<Response>)[] = [
      (of) =>
        askRoute(from({ question: 'How many leads came in this week?' }, of), {
          ...askRouteDeps(),
          keyValue,
          provider: () => provider,
          env,
        }),
      (of) =>
        startVoiceSessionRoute(from({ mode: 'ask', consentRecording: false }, of), {
          ...sessionRouteDeps(),
          keyValue,
          env,
        }),
      (of) =>
        issueRealtimeToken(from({}, of), {
          principal: () => Promise.resolve(browser.signedIn),
          issue: issueGrantThroughCommand,
          keyValue,
          env,
        }),
    ];
    const before = await everyTable();
    for (const send of routes) {
      for (const of of [first, undefined]) {
        const response = await send(of);
        expect(response.status).toBe(403);
        expect(ErrorEnvelope.parse(await response.json()).error.details).toEqual({
          reason: 'person_changed',
        });
      }
    }
    expect(await everyTable()).toEqual(before);
  });

  it('saves again under the same key once the first person is back', async () => {
    const { createTag } = await crm();
    const input = { entityId: 1, name: `Whose ${newId().slice(-6)}` };
    const page = fromPageOf(first, newId());
    expect(await createTag(input, page)).toMatchObject({ ok: false, error: 'person_changed' });
    // A new sign-in of the same person is the same person: nothing but who it is was compared.
    browser.signedIn = { ...first };
    try {
      const saved = await createTag(input, page);
      expect(saved).toMatchObject({ ok: true, person: first.id });
      expect(await createTag(input, page)).toEqual(saved);
    } finally {
      browser.signedIn = second;
    }
    const by = await asMigrator(
      (m) => m`select a.actor_principal_id, a.outcome from audit_logs a
               where a.command = 'crm.tag.create' and a.after_json->>'name' = ${input.name}`,
    );
    expect([...by]).toEqual([{ actor_principal_id: first.id, outcome: 'ok' }]);
  });
});
