import {
  KNOWLEDGE_TEXT_PARTS,
  newId,
  type KnowledgeSensitivity,
  type KnowledgeSourceType,
  type PermissionKey,
  type PlaybookAudience,
  type PlaybookDirectiveState,
  type PlaybookDirectiveType,
  type Principal,
} from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  principalFor,
  testTag,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fakeEmbedding } from '../../src/ai/transport';
import { chunkText, normaliseText } from '../../src/knowledge/chunk';
import { readKnowledgeFileText } from '../../src/queries/knowledge/file-text';
import { approvedPlaybook, listPlaybook } from '../../src/queries/knowledge/playbook';
import {
  countPlaybook,
  listRulesFromFile,
  loadPlaybookPeople,
} from '../../src/queries/knowledge/playbook-rules';
import {
  getKnowledgeFile,
  KNOWLEDGE_PAGE_SIZE,
  listKnowledgeFiles,
  searchKnowledge,
} from '../../src/queries/knowledge/vault';

// The reads of the Files and Playbook screens (vs-assistants): files by name, kind and company, a
// file's text in parts, the rules made from it, and the Playbook's counts and names. The suite
// works in two archived companies of its own, and for the whole group under names of its own, and
// removes everything it wrote. Every text is synthetic.

const HERE = 48;
const THERE = 49;
const OURS = [HERE, THERE];
const TAG = `kr${testTag(10)}`;

let author: Principal;
let gm: Principal;
let executive: Principal;
let caller: Principal;
let accounts: Principal;
const made = { files: [] as string[], uploads: [] as string[], rules: [] as string[] };

interface FileOver {
  entityId?: number | null;
  sensitivity?: KnowledgeSensitivity;
  sourceType?: KnowledgeSourceType;
  passages?: readonly string[];
  archived?: boolean;
}

/** An indexed vault file with its passages, written as the owner. */
async function file(title: string, over: FileOver = {}): Promise<string> {
  const [upload, id] = [newId(), newId()];
  const entityId = over.entityId === undefined ? HERE : over.entityId;
  const sensitivity = over.sensitivity ?? 'staff_ai_ok';
  const passages = over.passages ?? [];
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, status, created_by)
        values (${upload}, ${entityId ?? HERE}, 'knowledge', 'test', ${`test/${upload}`}, 'vault file', 'application/pdf',
                10, ${'e'.repeat(64)}, 'ready', ${author.id})`;
      await tx`insert into knowledge_files (id, entity_id, file_id, title, sensitivity, source_type, state, chunks, created_by)
        values (${id}, ${entityId}, ${upload}, ${title}, ${sensitivity}, ${over.sourceType ?? 'pdf'}, 'indexed', ${passages.length}, ${author.id})`;
      const embedding = JSON.stringify(fakeEmbedding(title));
      for (const [position, text] of passages.entries()) {
        await tx`insert into knowledge_chunks (id, knowledge_file_id, entity_id, sensitivity, position, chunk_text, embedding)
          values (${newId()}, ${id}, ${entityId}, ${sensitivity}, ${position}, ${text}, ${embedding}::vector)`;
      }
      if (over.archived === true) {
        await tx`update knowledge_files set state = 'archived', chunks = 0 where id = ${id}`;
      }
    }),
  );
  made.uploads.push(upload);
  made.files.push(id);
  return id;
}

interface RuleOver {
  entityId?: number | null;
  type?: PlaybookDirectiveType;
  audience?: PlaybookAudience;
  state?: PlaybookDirectiveState;
  source?: { file: string; position: number };
}

async function rule(over: RuleOver = {}): Promise<string> {
  const id = newId();
  const state = over.state ?? 'draft';
  const approver = state === 'approved' ? executive.id : null;
  await asMigrator(
    (
      m,
    ) => m`insert into playbook_directives (id, entity_id, type, audience, title, text, source_file_id, source_position,
               state, approved_by, approved_at, checked_at, retired_reason, retired_at, created_by)
      values (${id}, ${over.entityId === undefined ? HERE : over.entityId}, ${over.type ?? 'faq'}, ${over.audience ?? 'staff'},
              ${`Rule ${TAG}`}, ${`Synthetic rule ${id}`}, ${over.source?.file ?? null}, ${over.source?.position ?? null},
              ${state}, ${approver}, ${state === 'approved' ? 'now' : null}::text::timestamptz, now(),
              ${state === 'retired' ? 'No longer so' : null}, ${state === 'retired' ? 'now' : null}::text::timestamptz, ${gm.id})`,
  );
  made.rules.push(id);
  return id;
}

/** One principal acting in fewer companies than it holds. */
const actingIn = (who: Principal, ...entityIds: number[]): Principal => ({ ...who, entityIds });
const without = (who: Principal, ...keys: PermissionKey[]): Principal => ({
  ...who,
  permissions: who.permissions.filter((p) => !keys.includes(p.key)),
});

const files = async (who: Principal, input: object) =>
  (await asPrincipal(who, (ctx) => listKnowledgeFiles(ctx, input))).files.map((f) => f.id);
const textOf = (who: Principal, knowledgeFileId: string, from?: number) =>
  asPrincipal(who, (ctx) =>
    readKnowledgeFileText(ctx, { knowledgeFileId, ...(from === undefined ? {} : { from }) }),
  );
const rulesOf = (who: Principal, knowledgeFileId: string) =>
  asPrincipal(who, (ctx) => listRulesFromFile(ctx, { knowledgeFileId }));
const counts = (who: Principal, input: object = {}) =>
  asPrincipal(who, (ctx) => countPlaybook(ctx, input));

async function clear(): Promise<void> {
  await asMigrator(async (m) => {
    await m`delete from playbook_directives where id = any(${made.rules}) or entity_id = any(${OURS})`;
    await m`delete from knowledge_chunks where knowledge_file_id = any(${made.files})`;
    await m`delete from knowledge_files where id = any(${made.files})`;
    await m`delete from files where id = any(${made.uploads})`;
  });
}

beforeAll(async () => {
  await asMigrator(
    (m) => m`insert into entities (id, code, legal_name, brand_name, state_code, archived_at)
      values (${HERE}, 'INBOX48', 'Inbox Reads Private Limited', 'Inbox Reads', '08', now()),
             (${THERE}, 'INBOX49', 'Inbox Reads Other Private Limited', 'Inbox Reads Other', '08', now())
      on conflict (id) do nothing`,
  );
  author = await createTestPrincipal('executive', OURS);
  executive = await createTestPrincipal('executive', OURS);
  gm = await createTestPrincipal('general_manager', OURS);
  caller = await createTestPrincipal('tele_caller_cc', [HERE]);
  accounts = await createTestPrincipal('accounts', [HERE]);
});

afterAll(async () => {
  await clear();
  // An activity record of another suite's decision in these companies stays, as every record does.
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`delete from entities where id = any(${OURS})`;
    }),
  );
  await closeDb();
});

describe('files by name, kind and company', () => {
  let guide: string;
  let recording: string;
  let margins: string;
  let board: string;
  let there: string;
  let group: string;

  beforeAll(async () => {
    guide = await file(`${TAG} pump care guide 50%_done`);
    recording = await file(`${TAG} Pump talk`, { sourceType: 'audio' });
    margins = await file(`${TAG} pump margins`, { sensitivity: 'management' });
    board = await file(`${TAG} pump board paper`, { sensitivity: 'exec_only' });
    there = await file(`${TAG} pump list elsewhere`, { entityId: THERE });
    group = await file(`${TAG} pump rules for all`, { entityId: null });
    await file(`${TAG} pump old`, { archived: true });
  });

  it.each<[string, () => Principal, () => string[]]>([
    ['a caller', () => caller, () => [group, recording, guide]],
    ['Accounts', () => accounts, () => [group, margins, recording, guide]],
    [
      'a General Manager in one company',
      () => actingIn(gm, HERE),
      () => [group, margins, recording, guide],
    ],
    ['a General Manager in both', () => gm, () => [group, there, margins, recording, guide]],
    [
      'an Executive in both',
      () => executive,
      () => [group, there, board, margins, recording, guide],
    ],
    ['an Executive in the other company', () => actingIn(executive, THERE), () => [group, there]],
  ])('finds for %s the files they may read, newest first', async (_, who, expected) => {
    expect(await files(who(), { query: `${TAG} pump` })).toEqual(expected());
  });

  it('finds by words in any case, each sign as it is written, and nothing for words no name has', async () => {
    expect(await files(caller, { query: `${TAG.toUpperCase()} PUMP TALK` })).toEqual([recording]);
    expect(await files(caller, { query: '50%_done' })).toEqual([guide]);
    expect(await files(caller, { query: `${TAG}%talk` })).toEqual([]);
    expect(await files(caller, { query: `${TAG} tractor` })).toEqual([]);
  });

  it('narrows by kind and company, and a company outside the request has none', async () => {
    const query = `${TAG} pump`;
    expect(await files(executive, { query, sourceType: 'audio' })).toEqual([recording]);
    expect(await files(executive, { query, company: THERE })).toEqual([there]);
    expect(await files(executive, { query, company: 'group' })).toEqual([group]);
    expect(await files(executive, { query, company: HERE, sourceType: 'word' })).toEqual([]);
    expect(await files(caller, { query, company: THERE })).toEqual([]);
  });

  it('keeps the filters over its pages, and no filter lists as before', async () => {
    const ids: string[] = [];
    for (let i = 0; i < KNOWLEDGE_PAGE_SIZE + 2; i += 1)
      ids.push(await file(`${TAG} many ${String(i)}`));
    const first = await asPrincipal(caller, (ctx) =>
      listKnowledgeFiles(ctx, { query: `${TAG} many` }),
    );
    expect(first.files).toHaveLength(KNOWLEDGE_PAGE_SIZE);
    const rest = await files(caller, { query: `${TAG} many`, cursor: first.nextCursor });
    expect([...first.files.map((f) => f.id), ...rest]).toEqual([...ids].reverse());
    expect(await files(caller, {})).toEqual(await files(caller, { query: '', company: null }));
    expect((await files(caller, {}))[0]).toBe(ids.at(-1));
  });

  it('is refused to who holds no vault', async () => {
    await expect(files(without(caller, 'knowledge.vault.read.staff'), {})).rejects.toMatchObject({
      code: 'forbidden',
    });
  });

  it('names who added a file to who may change the vault, and to nobody else', async () => {
    const facts = (who: Principal, id: string) =>
      asPrincipal(who, (ctx) => getKnowledgeFile(ctx, id));
    expect(await facts(gm, guide)).toMatchObject({ id: guide, addedByName: 'test executive' });
    expect(await facts(caller, guide)).toMatchObject({ id: guide, addedByName: null });
    expect(await facts(accounts, margins)).toMatchObject({ addedByName: null });
    expect(await facts(caller, margins)).toBeUndefined();
  });
});

describe('the text of a file, in parts', () => {
  const said = `${TAG} ${Array.from({ length: 5_500 }, (_, i) => `word${String(i)}`).join(' ')}`;
  const passages = chunkText(said);
  const wordsOf = (parts: readonly { text: string }[]) =>
    normaliseText(parts.map((p) => p.text).join(' ')).split(/\s+/);

  it('gives every word once, in order, a read at a time', async () => {
    const id = await file(`${TAG} long`, { passages });
    expect(passages.length).toBeGreaterThan(KNOWLEDGE_TEXT_PARTS);
    const first = await textOf(caller, id);
    expect(first).toMatchObject({ total: passages.length, next: KNOWLEDGE_TEXT_PARTS });
    const parts = [...(first?.parts ?? [])];
    let next = first?.next ?? null;
    while (next !== null) {
      const page = await textOf(caller, id, next);
      parts.push(...(page?.parts ?? []));
      next = page?.next ?? null;
    }
    expect(parts.map((p) => p.position)).toEqual(passages.map((_, i) => i));
    expect(wordsOf(parts)).toEqual(said.split(' '));
  });

  it('reads the same part whichever place the reading starts from', async () => {
    // A short passage between long ones: what the one after it repeats is its every word.
    const long = `${'valve '.repeat(215)}end.`;
    const cut = chunkText(
      `${long}\n\nShort line one.\n\n${long}\n\nShort line two.\n\nEnd ${TAG}.`,
    );
    const id = await file(`${TAG} short lines`, { passages: cut });
    const whole = (await textOf(caller, id))?.parts ?? [];
    expect(whole).toHaveLength(cut.length);
    for (const { position } of whole) {
      expect((await textOf(caller, id, position))?.parts).toEqual(whole.slice(position));
    }
    // Past the end there is nothing, and still the count.
    expect(await textOf(caller, id, 300)).toEqual({
      knowledgeFileId: id,
      total: cut.length,
      parts: [],
      next: null,
    });
  });

  it('is never read by who may not read the file, nor by its address', async () => {
    const one = { passages: [`${TAG} secret words`] };
    const management = await file(`${TAG} for management`, { ...one, sensitivity: 'management' });
    const board = await file(`${TAG} for executives`, { ...one, sensitivity: 'exec_only' });
    const there = await file(`${TAG} of the other`, { ...one, entityId: THERE });
    const group = await file(`${TAG} of all`, { ...one, entityId: null });
    const reads = async (who: Principal) => {
      const out: string[] = [];
      for (const [name, id] of Object.entries({ management, board, there, group })) {
        if ((await textOf(who, id)) !== undefined) out.push(name);
      }
      return out;
    };
    expect(await reads(caller)).toEqual(['group']);
    expect(await reads(accounts)).toEqual(['management', 'group']);
    expect(await reads(actingIn(gm, HERE))).toEqual(['management', 'group']);
    expect(await reads(gm)).toEqual(['management', 'there', 'group']);
    expect(await reads(executive)).toEqual(['management', 'board', 'there', 'group']);
    expect(await reads(actingIn(executive, THERE))).toEqual(['there', 'group']);
    expect(await textOf(caller, newId())).toBeUndefined();
    await expect(
      textOf(without(caller, 'knowledge.vault.read.staff'), group),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('is gone with the file once it is archived, for everybody', async () => {
    const id = await file(`${TAG} put away`, { passages: [`${TAG} old words`] });
    await asMigrator(
      (m) => m`update knowledge_files set state = 'archived', chunks = 0 where id = ${id}`,
    );
    expect(await textOf(caller, id)).toBeUndefined();
    expect(await textOf(executive, id)).toEqual({
      knowledgeFileId: id,
      total: 0,
      parts: [],
      next: null,
    });
  });

  it('leaves what the search gives the assistants as it is stored', async () => {
    const id = await file(`${TAG} searched`, { passages: passages.slice(0, 3) });
    const hits = await asPrincipal(caller, (ctx) =>
      searchKnowledge(ctx, fakeEmbedding(`${TAG} searched`)),
    );
    const mine = hits.filter((h) => h.knowledgeFileId === id);
    expect(mine.map((h) => h.text)).toEqual(mine.map((h) => passages[h.position]));
    expect(mine).toHaveLength(3);
  });
});

describe('the rules made from a file', () => {
  it('are listed in the file’s order to who may draft rules, of the files they read', async () => {
    const id = await file(`${TAG} rules`, { entityId: null, sensitivity: 'management' });
    const other = await file(`${TAG} other rules`);
    const third = await rule({
      source: { file: id, position: 7 },
      state: 'retired',
      audience: 'management',
    });
    const first = await rule({ source: { file: id, position: 0 }, audience: 'management' });
    const second = await rule({
      source: { file: id, position: 2 },
      state: 'approved',
      audience: 'management',
      entityId: THERE,
    });
    await rule({ source: { file: other, position: 1 } });
    await rule();
    const listed = await rulesOf(gm, id);
    expect(listed).toMatchObject({
      more: false,
      rules: [
        { id: first, state: 'draft', sourcePosition: 0, entityId: HERE },
        { id: second, state: 'approved', sourcePosition: 2, entityId: THERE },
        { id: third, state: 'retired', sourcePosition: 7 },
      ],
    });
    // A rule of a company outside the request is not named, whatever file it came from.
    expect((await rulesOf(actingIn(gm, HERE), id)).rules.map((r) => r.id)).toEqual([first, third]);
    // Whoever may not read the file learns of no rule from it.
    const noManagement = without(gm, 'knowledge.vault.read.management');
    expect(await rulesOf(noManagement, id)).toEqual({ rules: [], more: false });
    const there = await file(`${TAG} rules elsewhere`, { entityId: THERE });
    await rule({ source: { file: there, position: 0 }, entityId: null });
    expect(await rulesOf(actingIn(gm, HERE), there)).toEqual({ rules: [], more: false });
    expect(await rulesOf(gm, newId())).toEqual({ rules: [], more: false });
  });

  it('are refused to who drafts none, a reader of the file included', async () => {
    const id = await file(`${TAG} rules for readers`);
    for (const who of [caller, accounts, principalFor('agent:copilot', [HERE])]) {
      await expect(rulesOf(who, id)).rejects.toMatchObject({ code: 'forbidden' });
    }
  });
});

describe('the Playbook’s counts and names', () => {
  it('counts each state as the list shows it, by type and company', async () => {
    await asMigrator((m) => m`delete from playbook_directives where entity_id = any(${OURS})`);
    await rule({ type: 'sop' });
    await rule({ type: 'sop', state: 'approved' });
    await rule({ type: 'faq', state: 'approved' });
    await rule({ type: 'faq', state: 'approved', audience: 'management' });
    await rule({ type: 'faq', state: 'retired' });
    await rule({ entityId: THERE });
    expect(await counts(gm, { company: HERE })).toEqual({ draft: 1, approved: 3, retired: 1 });
    expect(await counts(gm, { company: HERE, type: 'sop' })).toEqual({
      draft: 1,
      approved: 1,
      retired: 0,
    });
    expect(await counts(gm, { company: THERE })).toEqual({ draft: 1, approved: 0, retired: 0 });
    expect(await counts(actingIn(gm, HERE), { company: THERE })).toEqual({
      draft: 0,
      approved: 0,
      retired: 0,
    });
    // A drafter who reads no management rule counts none.
    const staff = without(gm, 'knowledge.vault.read.management');
    expect(await counts(staff, { company: HERE })).toEqual({ draft: 1, approved: 2, retired: 1 });
    // With the group's, whatever other suites left: the sum of the list's own pages.
    const all = await counts(gm);
    for (const state of ['draft', 'approved', 'retired'] as const) {
      let listed = 0;
      let cursor: string | null = null;
      do {
        const page: Awaited<ReturnType<typeof listPlaybook>> = await asPrincipal(gm, (ctx) =>
          listPlaybook(ctx, { state, cursor }),
        );
        listed += page.directives.length;
        cursor = page.nextCursor;
      } while (cursor !== null);
      expect({ state, count: all[state] }).toEqual({ state, count: listed });
    }
  });

  it('names who wrote a rule and who approved it', async () => {
    const people = (who: Principal, directiveId: string) =>
      asPrincipal(who, (ctx) => loadPlaybookPeople(ctx, { directiveId }));
    const waiting = await rule();
    const inForce = await rule({ state: 'approved' });
    const there = await rule({ entityId: THERE });
    const secret = await rule({ audience: 'management' });
    expect(await people(gm, waiting)).toEqual({
      writtenByName: 'test general_manager',
      approvedByName: null,
    });
    expect(await people(gm, inForce)).toEqual({
      writtenByName: 'test general_manager',
      approvedByName: 'test executive',
    });
    await expect(people(actingIn(gm, HERE), there)).rejects.toMatchObject({ code: 'not_found' });
    await expect(
      people(without(gm, 'knowledge.vault.read.management'), secret),
    ).rejects.toMatchObject({
      code: 'not_found',
      details: { reason: 'playbook_directive_missing' },
    });
    await expect(people(caller, waiting)).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('are refused to who drafts none, and leave the rules the assistants read as they are', async () => {
    for (const who of [caller, accounts, principalFor('agent:copilot', [HERE])]) {
      await expect(counts(who)).rejects.toMatchObject({ code: 'forbidden' });
    }
    const id = await rule({ state: 'approved' });
    await rule();
    const page = await asPrincipal(caller, (ctx) => approvedPlaybook(ctx, { limit: 500 }));
    expect(page.directives.find((d) => d.id === id)).toEqual({
      id,
      entityId: HERE,
      type: 'faq',
      audience: 'staff',
      title: `Rule ${TAG}`,
      text: `Synthetic rule ${id}`,
      approvedAt: expect.any(String) as string,
    });
    expect(page.directives.filter((d) => made.rules.includes(d.id)).length).toBeGreaterThan(0);
  });
});
