'use server';

import {
  AddKnowledgeFileInput,
  CorrectKnowledgeTranscriptInput,
  DomainError,
  IdSchema,
  KNOWLEDGE_SEARCH_LIMIT,
  KnowledgeFileRefInput,
  ListKnowledgeFilesInput,
  SearchKnowledgeInput,
  ViewKnowledgeFileInput,
  type KnowledgeFileDetailDto,
  type KnowledgeFileDto,
  type KnowledgeFileFactsDto,
  type KnowledgeFilePageDto,
  type KnowledgeFileTextDto,
  type KnowledgeSearchDto,
  type Principal,
} from '@shakti/contracts';
import {
  addKnowledgeFile as addKnowledgeFileCommand,
  archiveKnowledgeFile as archiveKnowledgeFileCommand,
  checkPermission,
  correctKnowledgeTranscript as correctKnowledgeTranscriptCommand,
  executeCommand,
  executeQuery,
  getKnowledgeFile as getKnowledgeFileQuery,
  KNOWLEDGE_FARTHEST_MATCH,
  knowledgeQueryVector,
  listKnowledgeFiles as listKnowledgeFilesQuery,
  reindexKnowledgeFile as reindexKnowledgeFileCommand,
  searchKnowledge as searchKnowledgeQuery,
  openVaultFile,
  readKnowledgeFileText,
  viewKnowledgeFile,
} from '@shakti/domain';
import { countRequest, type CapRule } from '../auth/request-cap';
import { defaultAuthDeps } from '../auth/deps';
import { aiProvider } from '../integrations/ai';
import { signUpload } from '../files/uploads';
import { toResult, type ActionResult } from './result';
import {
  commandOptions,
  parseInput,
  requestMeta,
  signedIn,
  signedInQuietly,
  unkeyedOptions,
} from './support';

/*
 * The Knowledge Vault (docs/03-roadmap-appendix/phase1.md §8.4): thin wrappers (docs/06-api.md §4). Each runs with
 * the companies the caller is viewing; a vault file of the whole group is added, indexed again or
 * archived only while they view All companies.
 */

/**
 * Searches one person may make in a minute: each sends the question to the search service and
 * counts against the vault's daily limit, so a runaway screen must not spend it.
 */
const SEARCH_CAP: CapRule = { window: 60, max: 30 };

/**
 * `/knowledge`: the vault files the caller may read, newest first, by name, kind and company; the
 * next page after `cursor`.
 */
export async function listKnowledgeFiles(
  rawInput: unknown,
): Promise<ActionResult<KnowledgeFilePageDto>> {
  return toResult('listKnowledgeFiles', async () => listFiles(await signedIn(), rawInput));
}

/**
 * The first page again, read while a file is still being read: not the person's doing, so it never
 * extends their session (WEB-8).
 */
export async function recheckKnowledgeFiles(
  rawInput: unknown,
): Promise<ActionResult<KnowledgeFilePageDto>> {
  return toResult('recheckKnowledgeFiles', async () =>
    listFiles(await signedInQuietly(), rawInput),
  );
}

async function listFiles(principal: Principal, rawInput: unknown): Promise<KnowledgeFilePageDto> {
  const input = parseInput(ListKnowledgeFilesInput, rawInput);
  const { requestId } = await requestMeta();
  return executeQuery(
    principal,
    { requestId },
    (context) => listKnowledgeFilesQuery(context, input),
    { name: 'listKnowledgeFiles' },
  );
}

/**
 * One vault file the caller may read, for its page (K3): a recording's transcript with it, and who
 * added it, named to whoever may change the vault.
 */
export async function getKnowledgeFile(
  rawId: unknown,
): Promise<ActionResult<KnowledgeFileFactsDto>> {
  return toResult('getKnowledgeFile', async () => readFile(await signedIn(), rawId));
}

/**
 * The file again, read while a recording is being transcribed and read: not the person's doing,
 * so it never extends their session (WEB-8).
 */
export async function recheckKnowledgeFile(
  rawId: unknown,
): Promise<ActionResult<KnowledgeFileFactsDto>> {
  return toResult('recheckKnowledgeFile', async () => readFile(await signedInQuietly(), rawId));
}

/** The text of a vault file the caller may read, some parts from a place in it. */
export async function getKnowledgeFileText(
  rawInput: unknown,
): Promise<ActionResult<KnowledgeFileTextDto>> {
  return toResult('getKnowledgeFileText', async () => readText(await signedIn(), rawInput));
}

/** The text once a file has been read while its page is open: not the person's doing (WEB-8). */
export async function recheckKnowledgeFileText(
  rawInput: unknown,
): Promise<ActionResult<KnowledgeFileTextDto>> {
  return toResult('recheckKnowledgeFileText', async () =>
    readText(await signedInQuietly(), rawInput),
  );
}

async function readText(principal: Principal, rawInput: unknown): Promise<KnowledgeFileTextDto> {
  const { requestId } = await requestMeta();
  const text = await executeQuery(
    principal,
    { requestId },
    (context) => readKnowledgeFileText(context, rawInput),
    { name: 'readKnowledgeFileText' },
  );
  // The same answer whether the file is not there or not the caller's to read.
  if (text === undefined) {
    throw new DomainError('not_found', 'no such vault file for the caller', {
      reason: 'knowledge_file_missing',
    });
  }
  return text;
}

/**
 * Opens a vault file the caller may read, or saves it with `download`: audited as an opening
 * (`knowledge.file.view`), then through a short-lived signed address of its checked upload.
 */
export async function openKnowledgeFile(
  rawId: unknown,
  rawDownload?: unknown,
  sentWith?: unknown,
): Promise<ActionResult<{ url: string }>> {
  return toResult('openKnowledgeFile', async () => {
    const principal = await signedIn();
    const input = parseInput(ViewKnowledgeFileInput, { knowledgeFileId: rawId });
    // Only a literal true downloads, as `openFile` takes it.
    const download = rawDownload === true;
    const meta = await requestMeta();
    const scope = { requestId: meta.requestId };
    await executeCommand(
      principal,
      scope,
      viewKnowledgeFile,
      input,
      unkeyedOptions(meta, sentWith),
    );
    const file = await executeQuery(
      principal,
      scope,
      (ctx) => openVaultFile(ctx, input.knowledgeFileId),
      { name: 'openKnowledgeFile' },
    );
    return signUpload(file.upload, download);
  });
}

/**
 * The address the player of a vault recording plays, for whoever may open the recording
 * (`openVaultFile()`). Not an opening on the Activity log: the page asks for it as it is shown and
 * again when the address lapses.
 */
export async function playKnowledgeRecording(
  rawId: unknown,
): Promise<ActionResult<{ url: string }>> {
  return toResult('playKnowledgeRecording', async () => {
    const principal = await signedIn();
    const { knowledgeFileId } = parseInput(ViewKnowledgeFileInput, { knowledgeFileId: rawId });
    const { requestId } = await requestMeta();
    const file = await executeQuery(
      principal,
      { requestId },
      (ctx) => openVaultFile(ctx, knowledgeFileId),
      { name: 'playKnowledgeRecording' },
    );
    if (file.sourceType !== 'audio') {
      throw new DomainError('not_found', 'not a recording', { reason: 'file_missing' });
    }
    return signUpload(file.upload, false);
  });
}

async function readFile(principal: Principal, rawId: unknown): Promise<KnowledgeFileFactsDto> {
  const id = parseInput(IdSchema, rawId);
  const { requestId } = await requestMeta();
  const file = await executeQuery(
    principal,
    { requestId },
    (context) => getKnowledgeFileQuery(context, id),
    { name: 'getKnowledgeFile' },
  );
  if (file === undefined) {
    throw new DomainError('not_found', 'vault file not visible', {
      reason: 'knowledge_file_missing',
    });
  }
  return file;
}

/**
 * The staff search: the question embedded through the provider wrapper, then the nearest passages
 * the caller may read, found on their own context. Without the search service's key the answer
 * says search is not available yet.
 */
export async function searchKnowledge(
  rawInput: unknown,
): Promise<ActionResult<KnowledgeSearchDto>> {
  return toResult('searchKnowledge', async () => {
    const principal = await signedIn();
    const input = parseInput(SearchKnowledgeInput, rawInput);
    // Before the question is counted or sent anywhere: a role without the search spends nothing.
    checkPermission(principal, 'knowledge.vault.read.staff', 'all');
    const counted = await countRequest(
      defaultAuthDeps().keyValue,
      `knowledge-search:${principal.id}`,
      SEARCH_CAP,
    );
    if (!counted.allowed) {
      throw new DomainError('rate_limited', 'too many searches', {
        retryAfter: counted.retryAfter,
      });
    }
    const vector = await knowledgeQueryVector(aiProvider(), input.query, principal.id);
    if (vector === undefined) return { available: false, hits: [] };
    const { requestId } = await requestMeta();
    const hits = await executeQuery(
      principal,
      { requestId },
      (context) =>
        searchKnowledgeQuery(context, vector, KNOWLEDGE_SEARCH_LIMIT, KNOWLEDGE_FARTHEST_MATCH),
      { name: 'searchKnowledge' },
    );
    return { available: true, hits };
  });
}

/** Adds the caller's finished vault upload to the vault, with its title and sensitivity. */
export async function addKnowledgeFile(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<KnowledgeFileDto>> {
  return toResult('addKnowledgeFile', async () => {
    const principal = await signedIn();
    const input = parseInput(AddKnowledgeFileInput, rawInput);
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { requestId: meta.requestId },
      addKnowledgeFileCommand,
      input,
      commandOptions(meta, idempotencyKey),
    );
  });
}

/** Sends a vault file to be read again (after a key is set, or a failure). */
export async function reindexKnowledgeFile(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<KnowledgeFileDto>> {
  return toResult('reindexKnowledgeFile', async () => {
    const principal = await signedIn();
    const input = parseInput(KnowledgeFileRefInput, rawInput);
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { requestId: meta.requestId },
      reindexKnowledgeFileCommand,
      input,
      commandOptions(meta, idempotencyKey),
    );
  });
}

/** Takes a vault file out of search. */
export async function archiveKnowledgeFile(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<KnowledgeFileDto>> {
  return toResult('archiveKnowledgeFile', async () => {
    const principal = await signedIn();
    const input = parseInput(KnowledgeFileRefInput, rawInput);
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { requestId: meta.requestId },
      archiveKnowledgeFileCommand,
      input,
      commandOptions(meta, idempotencyKey),
    );
  });
}

/**
 * Replaces a recording's transcript with a person's correction (K3); the file is read again from
 * it, and its passages replaced once it is. Answers the file with the transcript as kept, masked.
 */
export async function correctKnowledgeTranscript(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<KnowledgeFileDetailDto>> {
  return toResult('correctKnowledgeTranscript', async () => {
    const principal = await signedIn();
    const input = parseInput(CorrectKnowledgeTranscriptInput, rawInput);
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { requestId: meta.requestId },
      correctKnowledgeTranscriptCommand,
      input,
      commandOptions(meta, idempotencyKey),
    );
  });
}
