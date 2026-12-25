import { newId, type KnowledgeSensitivity, type Principal } from '@shakti/contracts';
import { asMigrator, closeDb, createTestPrincipal } from '@shakti/db/testing';
import { memoryFileStore, type FileStore } from '@shakti/domain';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { answerTo, fromPageOf } from './support/from-page';

// Opening a vault file outside a Next.js request, as in `files.test.ts`: the request headers, the
// signed-in caller and the file store are stand-ins; the commands and the database are real.
interface RequestState {
  principal: Principal | undefined;
  store: FileStore | undefined;
}

const request = vi.hoisted((): RequestState => ({ principal: undefined, store: undefined }));

vi.mock('next/headers', () => ({
  headers: () => Promise.resolve(new Headers({ origin: 'http://localhost:3000' })),
  cookies: () => Promise.resolve({ get: () => undefined, set: () => undefined }),
}));
vi.mock('../src/auth/current-principal', () => ({
  currentPrincipal: () => Promise.resolve(request.principal),
  currentPrincipalQuietly: () => Promise.resolve(request.principal),
}));
vi.mock('../src/files/store', () => ({
  fileStore: () => request.store,
  localFilesSecret: () => undefined,
}));

const { openFile } = await import('../src/actions/files');
const { openKnowledgeFile, playKnowledgeRecording } = await import('../src/actions/knowledge');

const store = memoryFileStore('knowledge-open');
const made = { files: [] as string[], vault: [] as string[] };
let manager: Principal;
let caller: Principal;

beforeAll(async () => {
  manager = await createTestPrincipal('general_manager', [1]);
  caller = await createTestPrincipal('tele_caller_cc', [1]);
});

beforeEach(() => {
  request.principal = caller;
  request.store = store;
});

afterAll(async () => {
  await asMigrator(async (m) => {
    await m`delete from knowledge_files where id = any(${made.vault})`;
    await m`delete from files where id = any(${made.files})`;
  });
  await closeDb();
});

async function vaultFile(
  sensitivity: KnowledgeSensitivity,
  contentType = 'application/pdf',
  sourceType = 'pdf',
  over: { wholeGroup?: boolean; state?: string } = {},
): Promise<{ id: string; fileId: string }> {
  const [id, fileId] = [newId(), newId()];
  await asMigrator(async (m) => {
    await m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, status, created_by)
      values (${fileId}, 1, 'knowledge', ${store.bucket}, ${`1/knowledge/${fileId}`}, 'Pump care guide.pdf', ${contentType}, 10, ${'a'.repeat(64)}, 'ready', ${manager.id})`;
    await m`insert into knowledge_files (id, entity_id, file_id, title, sensitivity, source_type, state, chunks, created_by)
      values (${id}, ${over.wholeGroup === true ? null : 1}, ${fileId}, 'Pump care guide', ${sensitivity}, ${sourceType}, ${over.state ?? 'indexed'}, 1, ${manager.id})`;
  });
  made.files.push(fileId);
  made.vault.push(id);
  return { id, fileId };
}

const openings = async (id: string): Promise<number> => {
  const [row] = await asMigrator(
    (m) => m<{ n: number }[]>`select count(*)::int as n from audit_logs
      where command = 'knowledge.file.view' and aggregate_id = ${id} and outcome = 'ok'`,
  );
  return row?.n ?? 0;
};

describe('opening a file of the Knowledge Vault', () => {
  it('signs its address to show it or to save it, each on the Activity log', async () => {
    const signed = vi.spyOn(store, 'presignGet');
    const vault = await vaultFile('staff_ai_ok');
    expect(
      await openKnowledgeFile(vault.id, undefined, fromPageOf(request.principal)),
    ).toMatchObject({ ok: true });
    expect(await openKnowledgeFile(vault.id, true, fromPageOf(request.principal))).toMatchObject({
      ok: true,
    });
    expect(signed.mock.calls.map(([key, how]) => [key, how.disposition])).toEqual([
      [`1/knowledge/${vault.fileId}`, 'inline'],
      [`1/knowledge/${vault.fileId}`, 'attachment'],
    ]);
    signed.mockRestore();
    expect(await openings(vault.id)).toBe(2);
  });

  it('gives staff no address of a file for management, by its page or by its upload', async () => {
    const vault = await vaultFile('management');
    expect(await openKnowledgeFile(vault.id, undefined, fromPageOf(request.principal))).toEqual(
      answerTo(request.principal, {
        ok: false,
        error: 'knowledge_file_missing',
      }),
    );
    expect(await openFile(vault.fileId)).toEqual(
      answerTo(request.principal, { ok: false, error: 'file_missing' }),
    );
    expect(await openings(vault.id)).toBe(0);
    request.principal = manager;
    expect(
      await openKnowledgeFile(vault.id, undefined, fromPageOf(request.principal)),
    ).toMatchObject({ ok: true });
  });

  it('signs no vault upload by its own address, a recording neither', async () => {
    const vault = await vaultFile('staff_ai_ok');
    const recording = await vaultFile('staff_ai_ok', 'audio/wav', 'audio');
    for (const { fileId } of [vault, recording]) {
      expect(await openFile(fileId)).toEqual(
        answerTo(request.principal, { ok: false, error: 'file_missing' }),
      );
      expect(await openFile(fileId, true)).toEqual(
        answerTo(request.principal, { ok: false, error: 'file_missing' }),
      );
    }
  });

  it('plays a recording without a line on the Activity log, and nothing else', async () => {
    const recording = await vaultFile('staff_ai_ok', 'audio/wav', 'audio');
    expect(await playKnowledgeRecording(recording.id)).toMatchObject({ ok: true });
    expect(await openings(recording.id)).toBe(0);
    const document = await vaultFile('staff_ai_ok');
    expect(await playKnowledgeRecording(document.id)).toEqual(
      answerTo(request.principal, { ok: false, error: 'file_missing' }),
    );
    const management = await vaultFile('management', 'audio/wav', 'audio');
    expect(await playKnowledgeRecording(management.id)).toEqual(
      answerTo(request.principal, {
        ok: false,
        error: 'knowledge_file_missing',
      }),
    );
  });

  it('plays and opens an archived recording for nobody but who may add files', async () => {
    const recording = await vaultFile('staff_ai_ok', 'audio/wav', 'audio', { state: 'archived' });
    const hidden = answerTo(request.principal, { ok: false, error: 'knowledge_file_missing' });
    expect(await playKnowledgeRecording(recording.id)).toEqual(hidden);
    expect(await openKnowledgeFile(recording.id, undefined, fromPageOf(request.principal))).toEqual(
      hidden,
    );
    request.principal = manager;
    expect(await playKnowledgeRecording(recording.id)).toMatchObject({ ok: true });
    expect(
      await openKnowledgeFile(recording.id, undefined, fromPageOf(request.principal)),
    ).toMatchObject({ ok: true });
  });

  it('opens and plays the whole group’s files for a person of another company', async () => {
    const guide = await vaultFile('staff_ai_ok', 'application/pdf', 'pdf', { wholeGroup: true });
    const recording = await vaultFile('staff_ai_ok', 'audio/wav', 'audio', { wholeGroup: true });
    const management = await vaultFile('management', 'application/pdf', 'pdf', {
      wholeGroup: true,
    });
    request.principal = await createTestPrincipal('tele_caller_cc', [2]);
    expect(
      await openKnowledgeFile(guide.id, undefined, fromPageOf(request.principal)),
    ).toMatchObject({ ok: true });
    expect(await playKnowledgeRecording(recording.id)).toMatchObject({ ok: true });
    expect(
      await openKnowledgeFile(management.id, undefined, fromPageOf(request.principal)),
    ).toEqual(
      answerTo(request.principal, {
        ok: false,
        error: 'knowledge_file_missing',
      }),
    );
  });

  it('refuses a file kept in another store, and a deployment without one', async () => {
    const vault = await vaultFile('staff_ai_ok');
    request.store = memoryFileStore('another-store');
    expect(await openKnowledgeFile(vault.id, undefined, fromPageOf(request.principal))).toEqual(
      answerTo(request.principal, {
        ok: false,
        error: 'file_missing',
      }),
    );
    request.store = undefined;
    expect(
      await openKnowledgeFile(vault.id, undefined, fromPageOf(request.principal)),
    ).toMatchObject({
      ok: false,
      error: 'files_unavailable',
    });
  });

  it('takes nothing but a file’s id, and asks for a sign-in', async () => {
    expect(await openKnowledgeFile('../1', undefined, fromPageOf(request.principal))).toMatchObject(
      { ok: false },
    );
    request.principal = undefined;
    expect(
      await openKnowledgeFile(newId(), undefined, fromPageOf(request.principal)),
    ).toMatchObject({ ok: false });
  });
});
