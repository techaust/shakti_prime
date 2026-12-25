import { describe, expect, it, vi } from 'vitest';

// The two ways an action finds its caller, told apart: a person's own use answers nobody here, the
// quiet read answers the caller. An action that resolves through `signedIn()` therefore fails with
// `unauthorized`, and only one that reads quietly reaches its query (WEB-8).
const caller = vi.hoisted(() => ({
  id: '01990000-0000-7000-8000-00000000c001',
  entityIds: [1],
  permissions: [],
}));
const resolvers = vi.hoisted(() => ({
  loud: vi.fn(() => Promise.resolve(undefined)),
  quiet: vi.fn(() => Promise.resolve(caller)),
}));

vi.mock('next/headers', () => ({
  headers: () => Promise.resolve(new Headers()),
  cookies: () => Promise.resolve({ get: () => undefined }),
}));
vi.mock('../workers/outbox', () => ({ nudgeOutbox: () => undefined }));
vi.mock('../auth/current-principal', () => ({
  currentPrincipal: resolvers.loud,
  currentPrincipalQuietly: resolvers.quiet,
  currentSession: () => Promise.resolve(undefined),
  currentPrincipalIn: () => Promise.resolve(undefined),
}));
vi.mock('@shakti/domain', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  // An empty part of a list too, for the reads a team lead makes company by company.
  executeQuery: vi.fn(() =>
    Promise.resolve({ marker: 'read', items: [], rows: [], more: false, waiting: 0 }),
  ),
}));

const { recheckAnsweredMessages } = await import('./agents');
const { noticeCount } = await import('./notifications');
const { getImportJob } = await import('./imports');
const { recheckKnowledgeFile, recheckKnowledgeFiles, recheckKnowledgeFileText } =
  await import('./knowledge');
const { recheckChats } = await import('./messaging');
const { recheckConciergeDraft } = await import('./concierge');
const { recheckCallQueue } = await import('./calling');
const { recheckConvertingBoard } = await import('./converting');
const { recheckLeadPage } = await import('./leads-page');
const { ringingTicket } = await import('./screen-pop');

describe('the background reads never extend the session (WEB-8)', () => {
  it.each([
    ['the bell’s count', () => noticeCount()],
    [
      'the import progress check',
      () => getImportJob({ entityId: 1, jobId: '01990000-0000-7000-8000-00000000c002' }),
    ],
    ['the vault’s re-read', () => recheckKnowledgeFiles({ sourceType: 'pdf' })],
    ['a vault file’s re-read', () => recheckKnowledgeFile('01990000-0000-7000-8000-00000000c003')],
    [
      'the re-read of its text',
      () => recheckKnowledgeFileText({ knowledgeFileId: '01990000-0000-7000-8000-00000000c003' }),
    ],
    ['the drafted replies’ re-read', () => recheckAnsweredMessages()],
    ['the waiting chats’ re-read', () => recheckChats({ view: 'waiting', limit: 25 })],
    [
      'the assistant’s draft on an open chat',
      () =>
        recheckConciergeDraft({ entityId: 1, threadId: '01990000-0000-7000-8000-00000000c004' }),
    ],
    ['the calling queue’s re-read', () => recheckCallQueue({ limit: 50 })],
    ['the converters’ list’s re-read', () => recheckConvertingBoard({})],
    [
      'the open lead’s re-read',
      () => recheckLeadPage({ entityId: 1, opportunityId: '01990000-0000-7000-8000-00000000c003' }),
    ],
  ])('%s resolves its caller quietly', async (_name, read) => {
    resolvers.loud.mockClear();
    resolvers.quiet.mockClear();
    const result = await read();
    expect(result).toMatchObject({ ok: true });
    expect(resolvers.quiet).toHaveBeenCalled();
    expect(resolvers.loud).not.toHaveBeenCalled();
  });

  it('the screen-pop’s ticket resolves its caller quietly, and only for a person who places calls', async () => {
    resolvers.loud.mockClear();
    resolvers.quiet.mockClear();
    expect(await ringingTicket()).toMatchObject({ ok: false, error: 'forbidden' });
    expect(resolvers.quiet).toHaveBeenCalled();
    expect(resolvers.loud).not.toHaveBeenCalled();
  });
});
