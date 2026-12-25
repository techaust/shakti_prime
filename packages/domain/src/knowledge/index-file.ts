import {
  DomainError,
  hasGrant,
  isRomanScript,
  KNOWLEDGE_MAX_CHUNKS,
  KNOWLEDGE_PDF_MAX_PAGES,
  KNOWLEDGE_TRANSCRIPT_MAX_CHARS,
  MAX_AUDIO_MS,
  type EmbeddingsIndexJob,
  type KnowledgeErrorReason,
  type KnowledgeSourceType,
  type Principal,
} from '@shakti/contracts';
import { AGENT_DEFAULTS } from '../ai/agent-defaults';
import type { AiProvider, SpendCap } from '../ai/provider';
import type { ModelDocument } from '../ai/transport';
import { executeCommand, executeQuery } from '../command/execute';
import { recordKnowledgeIndex } from '../commands/knowledge/record-index';
import { knowledgeFileForIndex, knowledgeFileTranscript } from '../commands/knowledge/shared';
import { recordKnowledgeTranscript } from '../commands/knowledge/transcript';
import { sha256Hex, type FileStore } from '../ports/file-store';
import type { KeyValue } from '../ports/key-value';
import { jsonLogger, type Logger } from '../ports/logger';
import { getStoredFile } from '../queries/files/file-queries';
import {
  extractWithModel,
  extractWorkbook,
  KNOWLEDGE_EXTRACT_DEADLINE_MS,
  KNOWLEDGE_INDEX_DEADLINE_MS,
  KnowledgeExtractError,
  needsModel,
} from './extract';
import { knowledgePassages, maskWholeText } from './passages';

/** Passages sent to the embedding model in one call (the vendor takes many more). */
export const EMBED_BATCH = 128;
/** Less time than this left, no embedding call is started: the file is recorded timed out. */
const MIN_EMBED_MS = 5_000;

/**
 * How long one reading holds its vault file (`knowledge:reading:{id}`): longer than the index
 * route may run (300 seconds), so a live reading is never taken over, and shorter than the six
 * minutes after which Read again is offered on a waiting file (`KNOWLEDGE_WAITING_STALE_SECONDS`),
 * so a reading whose route was killed never stops the one Read again starts.
 */
export const KNOWLEDGE_READ_CLAIM_SECONDS = 330;

/** The key a reading of one vault file holds while it runs. */
export const knowledgeReadKey = (knowledgeFileId: string): string =>
  `knowledge:reading:${knowledgeFileId}`;

/**
 * The speech service a vault recording is transcribed by (K3): the web app's batch speech-to-text
 * adapter (Sarvam, Roman script only) behind V1's `transcribeRecording()`, which only the web app
 * holds.
 */
export interface RecordingTranscriber {
  /** Who transcribes, for the spend log (`sarvam`). */
  readonly vendor: string;
  /** Paise an hour of audio costs at the vendor's published price, for the spend reservation. */
  readonly paisePerHour: number;
  /** The recording's length; throws a `KnowledgeExtractError` when it cannot be read. */
  durationMs(bytes: Uint8Array, contentType: string): number;
  /**
   * The recording's whole text in Roman script, piece by piece. `sent` is told each piece's length
   * as it goes to the vendor, which bills it. Throws a `KnowledgeExtractError` for a recording it
   * cannot read, a transcript in another script, or a reading `signal` stopped
   * (`knowledge_timed_out`); a vendor that fails throws anything else, and the delivery is tried
   * again.
   */
  transcribe(
    bytes: Uint8Array,
    options: { contentType: string; signal: AbortSignal; sent: (audioMs: number) => void },
  ): Promise<string>;
}

export interface IndexKnowledgeDeps {
  /** `system:workers` for the job's file company (`knowledge.index`), never a person. */
  principal: Principal;
  store: FileStore;
  provider: AiProvider;
  /** Reads a Word document's text (the web app's `mammoth`); throws when it cannot. */
  readWord: (bytes: Uint8Array) => Promise<string>;
  /**
   * Draws the pages of a PDF the file checks have masked (a PDF of pictures) as JPEG images, in
   * order; throws when it cannot (the web app's PDFium, which only the web app holds).
   */
  pdfPages: (bytes: Uint8Array) => Promise<Uint8Array[]>;
  /** Transcribes a recording; left out where no speech service key is set (`unavailable`). */
  transcriber?: RecordingTranscriber | undefined;
  requestId: string;
  hosted: boolean;
  logger?: Logger;
  /** The times one reading may take; the route's own limits when left out (tests shorten them). */
  deadlinesMs?: { extract: number; job: number };
  /**
   * Where a reading claims its vault file, so two readings of one file never run at once (a
   * queue's redelivery and Read again); the shared store event ids use. Left out, nothing is
   * claimed (a single process, or a test of one reading).
   */
  keyValue?: KeyValue;
}

export interface IndexKnowledgeOutcome {
  knowledgeFileId: string;
  chunks: number;
  replaced: number;
}

/** The daily cap the vault's reading and embedding is held to, for the whole group. */
function indexCaps(): SpendCap[] {
  return [{ paise: AGENT_DEFAULTS.knowledge.indexDailyCapPaise, entityId: null }];
}

/** Transcribing's own share of the index's spend, a cap of its own beside the index's. */
const TRANSCRIBE_PART = {
  name: AGENT_DEFAULTS.knowledge.transcribePart,
  capPaise: AGENT_DEFAULTS.knowledge.transcribeDailyCapPaise,
} as const;

/** What a stretch of audio costs at the vendor's price, in paise. */
const audioPaise = (transcriber: RecordingTranscriber, audioMs: number): number =>
  (audioMs / 3_600_000) * transcriber.paisePerHour;

const PHOTO_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

/**
 * What the model is shown of a vault file: a masked photo as it is, a masked PDF as its pages drawn
 * as pictures, one each. A PDF's own bytes are never sent. Only a file the checks masked is shown:
 * anything else is refused as having failed its checks.
 */
async function asDocuments(
  file: { contentType: string; sanitising?: string | undefined },
  bytes: Uint8Array,
  deps: Pick<IndexKnowledgeDeps, 'pdfPages'>,
): Promise<ModelDocument[]> {
  if (file.sanitising !== 'masked') {
    throw new KnowledgeExtractError('knowledge_file_rejected', 'the file was not masked');
  }
  if (PHOTO_TYPES.has(file.contentType)) {
    return [{ mediaType: file.contentType as ModelDocument['mediaType'], bytes }];
  }
  if (file.contentType !== 'application/pdf') {
    throw new KnowledgeExtractError(
      'knowledge_unreadable',
      `the model does not read ${file.contentType}`,
    );
  }
  let pages: Uint8Array[];
  try {
    pages = await deps.pdfPages(bytes);
  } catch (error) {
    throw new KnowledgeExtractError('knowledge_unreadable', 'the pages could not be drawn', {
      cause: error,
    });
  }
  if (pages.length === 0) {
    throw new KnowledgeExtractError('knowledge_unreadable', 'the PDF has no pages');
  }
  if (pages.length > KNOWLEDGE_PDF_MAX_PAGES) {
    throw new KnowledgeExtractError('knowledge_too_long', 'the PDF has too many pages');
  }
  return pages.map((page) => ({ mediaType: 'image/jpeg', bytes: page }));
}

/**
 * Reads, cuts and embeds one vault file (docs/03-roadmap-appendix/phase1.md §8.4, `/api/v1/workers/embeddings/
 * index`), as `system:workers` of the company the upload is stored in:
 *
 * 1. the vault file's facts through `app.knowledge_file_for_index()`; one no longer waiting (a
 *    repeated delivery, an archive) is answered as it stands, and one whose upload has not passed
 *    its checks waits for them, which send it again;
 * 2. without the keys the file needs (Voyage always, Claude for a PDF or a photo) it is recorded
 *    `unavailable` and nothing calls out;
 * 3. its text by type (a PDF's masked pages, drawn as pictures by `pdfPages`, and a masked photo by
 *    Claude, a workbook sheet by sheet, a Word document by `readWord`, a recording by its kept
 *    transcript or else by `transcriber`, whose transcript is masked and kept first through
 *    `knowledge.file.record_transcript`, so a delivery tried again never pays for it twice), masked whole, cut into
 *    passages and masked again passage by passage (`knowledgePassages`), then embedded as a document through the provider wrapper, the spend counted under the vault's own
 *    name for its company (or the group only, for a file of the whole group);
 * 4. `knowledge.file.record_index` replaces its passages in one transaction, or records why it
 *    could not be read. A vendor that does not answer is left to the queue's retries; a reading
 *    that runs past its deadline (under the route's limit) is recorded `knowledge_timed_out`.
 *
 * With `keyValue`, the reading first claims the vault file (`knowledgeReadKey`, `SET NX`, for
 * `KNOWLEDGE_READ_CLAIM_SECONDS`) and gives the claim back when it ends, however it ends. A
 * reading that finds the file claimed stops at once, reading, spending and recording nothing, and
 * fails as a `conflict` the queue tries again: another reading of the same file is running, and a
 * later delivery finds the file read (and answers it as it stands) or the claim lapsed, as when the
 * holder was a redelivery whose route died after its claim outlived the six-minute mark. A store
 * that cannot be reached fails the delivery, which is tried again.
 */
export async function indexKnowledgeFile(
  job: EmbeddingsIndexJob,
  deps: IndexKnowledgeDeps,
): Promise<IndexKnowledgeOutcome> {
  if (!hasGrant(deps.principal.permissions, 'knowledge.index', 'entity')) {
    throw new DomainError('forbidden', 'indexing a vault file needs knowledge.index');
  }
  const { keyValue } = deps;
  if (keyValue === undefined) return readVaultFile(job, deps);
  const key = knowledgeReadKey(job.knowledgeFileId);
  let held: boolean;
  try {
    held = await keyValue.setIfAbsent(key, job.eventId, KNOWLEDGE_READ_CLAIM_SECONDS);
  } catch (error) {
    throw new DomainError(
      'integration_unavailable',
      'the vault file could not be claimed',
      {},
      { cause: error },
    );
  }
  if (!held) {
    (deps.logger ?? jsonLogger()).log('info', 'knowledge.reading_taken', {
      requestId: deps.requestId,
      eventId: job.eventId,
      knowledgeFileId: job.knowledgeFileId,
    });
    throw new DomainError('conflict', 'another reading of the vault file is running');
  }
  try {
    return await readVaultFile(job, deps);
  } finally {
    // A claim that cannot be given back lapses after its time.
    await keyValue.del(key).catch(() => undefined);
  }
}

/** One reading of a vault file, once it is this reading's (`indexKnowledgeFile`). */
async function readVaultFile(
  job: EmbeddingsIndexJob,
  deps: IndexKnowledgeDeps,
): Promise<IndexKnowledgeOutcome> {
  const log = deps.logger ?? jsonLogger();
  const started = Date.now();
  const deadlines = deps.deadlinesMs ?? {
    extract: KNOWLEDGE_EXTRACT_DEADLINE_MS,
    job: KNOWLEDGE_INDEX_DEADLINE_MS,
  };
  const scope = { entityIds: [job.fileEntityId], requestId: deps.requestId };
  const facts = await executeQuery(
    deps.principal,
    scope,
    ({ tx }) => knowledgeFileForIndex(tx, job.knowledgeFileId),
    { name: 'knowledge.index.read', pool: 'app_user' },
  );
  if (facts === undefined) {
    throw new DomainError('not_found', `vault file ${job.knowledgeFileId} is not here`, {
      reason: 'knowledge_file_missing',
    });
  }
  const unchanged = { knowledgeFileId: facts.knowledgeFileId, chunks: facts.chunks, replaced: 0 };
  if (facts.state !== 'waiting') return unchanged;
  const file = await executeQuery(
    deps.principal,
    scope,
    (ctx) => getStoredFile(ctx, facts.fileId),
    {
      name: 'knowledge.index.file',
    },
  );
  // The upload's checks have not finished: they send the file again when they pass.
  if (file?.status !== 'ready') return unchanged;

  const record = async (input: object): Promise<IndexKnowledgeOutcome> => {
    const result = await executeCommand(
      deps.principal,
      scope,
      recordKnowledgeIndex,
      { entityId: job.fileEntityId, knowledgeFileId: facts.knowledgeFileId, ...input },
      { drawnFor: undefined, hosted: deps.hosted },
    );
    return {
      knowledgeFileId: result.knowledgeFileId,
      chunks: result.chunks,
      replaced: result.replaced,
    };
  };
  const fail = (reason: KnowledgeErrorReason) => record({ outcome: 'failed', reason });

  const source = facts.sourceType as KnowledgeSourceType;
  // A recording's transcript, once kept, is its text: read again without the speech service.
  const kept =
    source === 'audio'
      ? await executeQuery(
          deps.principal,
          scope,
          ({ tx }) => knowledgeFileTranscript(tx, facts.knowledgeFileId),
          { name: 'knowledge.index.transcript', pool: 'app_user' },
        )
      : null;
  const { transcriber } = deps;
  if (
    !deps.provider.embeddingsAvailable ||
    (needsModel(source) && !deps.provider.claudeAvailable) ||
    (source === 'audio' && kept === null && transcriber === undefined)
  ) {
    return record({ outcome: 'unavailable', reason: 'knowledge_service_missing' });
  }

  const upload = async (): Promise<Uint8Array> => {
    const bytes = await deps.store.get(file.key);
    if (bytes === undefined || sha256Hex(bytes) !== file.sha256) {
      throw new DomainError('integration_unavailable', `vault upload ${file.id} could not be read`);
    }
    return bytes;
  };

  const spend = {
    agent: AGENT_DEFAULTS.knowledge.indexName,
    entityId: facts.entityId,
    caps: indexCaps(),
  } as const;

  /**
   * A recording's transcript, masked, or undefined when nothing was heard: its length checked
   * again (`MAX_AUDIO_MS`, as the upload's checks did), the most it can cost reserved against the
   * index's cap and transcribing's own, and the pieces sent counted as they go.
   */
  const transcribe = async (
    speech: RecordingTranscriber,
    contentType: string,
    bytes: Uint8Array,
  ): Promise<string | undefined> => {
    const audioMs = speech.durationMs(bytes, contentType);
    if (audioMs > MAX_AUDIO_MS) {
      throw new KnowledgeExtractError('knowledge_too_long', 'the recording is too long');
    }
    const left = Math.min(deadlines.extract, deadlines.job - (Date.now() - started));
    const heard = await deps.provider.metered(
      {
        ...spend,
        purpose: 'knowledge_transcribe',
        vendor: speech.vendor,
        part: TRANSCRIBE_PART,
        maxPaise: audioPaise(speech, audioMs),
      },
      (paid) =>
        speech.transcribe(bytes, {
          contentType,
          signal: AbortSignal.timeout(Math.max(0, left)),
          sent: (pieceMs) => {
            paid(audioPaise(speech, pieceMs));
          },
        }),
    );
    // The adapter answers Roman script only; a transcript that is not is never kept (ADR 0014).
    if (!isRomanScript(heard)) {
      throw new KnowledgeExtractError('knowledge_unreadable', 'the transcript is not Roman script');
    }
    const masked = maskWholeText(heard).trim();
    if (masked.length > KNOWLEDGE_TRANSCRIPT_MAX_CHARS) {
      throw new KnowledgeExtractError('knowledge_too_long', 'the transcript is too long to keep');
    }
    return masked === '' ? undefined : masked;
  };
  try {
    let text: string;
    if (source === 'audio') {
      if (kept !== null) text = kept;
      else if (transcriber === undefined) {
        return await record({ outcome: 'unavailable', reason: 'knowledge_service_missing' });
      } else {
        const heard = await transcribe(transcriber, file.contentType, await upload());
        if (heard === undefined) return await fail('knowledge_empty');
        // Kept before it is cut, so a delivery tried again reads it; another kept first wins.
        const result = await executeCommand(
          deps.principal,
          scope,
          recordKnowledgeTranscript,
          { entityId: job.fileEntityId, knowledgeFileId: facts.knowledgeFileId, transcript: heard },
          { drawnFor: undefined, hosted: deps.hosted },
        );
        const stored = result.stored
          ? heard
          : await executeQuery(
              deps.principal,
              scope,
              ({ tx }) => knowledgeFileTranscript(tx, facts.knowledgeFileId),
              { name: 'knowledge.index.transcript', pool: 'app_user' },
            );
        // No longer waiting: recording the outcome would be skipped, so stop here.
        if (stored === null) return unchanged;
        text = stored;
      }
    } else if (source === 'excel') text = await extractWorkbook(await upload());
    else if (source === 'word') {
      const bytes = await upload();
      try {
        text = await deps.readWord(bytes);
      } catch (error) {
        throw new KnowledgeExtractError('knowledge_unreadable', 'the document could not be read', {
          cause: error,
        });
      }
    } else {
      const documents = await asDocuments(file, await upload(), deps);
      text = await extractWithModel(
        (call) => deps.provider.complete({ ...spend, purpose: 'knowledge_extract', ...call }),
        documents,
        Math.min(deadlines.extract, deadlines.job - (Date.now() - started)),
      );
    }
    // Masked whole, cut, and masked again passage by passage (SECURITY §5, §6).
    const passages = knowledgePassages(text);
    if (passages.length === 0) return await fail('knowledge_empty');
    if (passages.length > KNOWLEDGE_MAX_CHUNKS) return await fail('knowledge_too_long');
    const vectors: number[][] = [];
    for (let i = 0; i < passages.length; i += EMBED_BATCH) {
      const batch = passages.slice(i, i + EMBED_BATCH);
      const left = deadlines.job - (Date.now() - started);
      if (left < MIN_EMBED_MS) return await fail('knowledge_timed_out');
      const embedded = await deps.provider.embed({
        ...spend,
        purpose: 'knowledge_embed',
        texts: batch,
        inputType: 'document',
        totalTimeoutMs: left,
      });
      vectors.push(...embedded.vectors);
    }
    const outcome = await record({
      outcome: 'indexed',
      chunks: passages.map((text, i) => ({ text, embedding: vectors[i] ?? [] })),
    });
    log.log('info', 'knowledge.indexed', {
      requestId: deps.requestId,
      eventId: job.eventId,
      knowledgeFileId: facts.knowledgeFileId,
      source,
      transcribed: source === 'audio' && kept === null,
      chunks: outcome.chunks,
      replaced: outcome.replaced,
      durationMs: Date.now() - started,
    });
    return outcome;
  } catch (error) {
    if (error instanceof KnowledgeExtractError) return fail(error.reason);
    // The deadline stopped an embedding call: settled by the wrapper, recorded so it can be read again.
    if (
      error instanceof DomainError &&
      error.code === 'integration_unavailable' &&
      error.details?.reason === 'ai_deadline_exceeded'
    ) {
      return fail('knowledge_timed_out');
    }
    if (
      error instanceof DomainError &&
      error.code === 'rate_limited' &&
      error.details?.reason === 'agent_spend_cap_reached'
    ) {
      return fail('knowledge_spend_cap_reached');
    }
    throw error;
  }
}
