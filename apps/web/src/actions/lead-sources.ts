'use server';

// Settings › Lead sources, the qualification card and Integration health's leads with no owner
// (docs/03-roadmap-appendix/phase2.md §6.2). Thin wrappers (docs/06-api.md §4): parse → request
// context → command or query → DTO.

import {
  ArchiveIngestSourceInput,
  CreateIngestKeyRequest,
  ListIngestSourcesInput,
  ReadLeadQualificationInput,
  RevokeIngestKeyInput,
  SetIngestSourceInput,
  SetLeadQualificationInput,
  type IngestKeyDto,
  type IngestSourceDto,
  type IngestSourcesDto,
  type LeadQualificationDto,
  type UnownedIngestLeadsDto,
  type WaitingLeadsDto,
} from '@shakti/contracts';
import {
  archiveIngestSource as archiveIngestSourceCommand,
  createIngestKey as createIngestKeyCommand,
  executeCommand,
  executeQuery,
  listIngestSources as listIngestSourcesQuery,
  listUnownedIngestLeads,
  newIngestKey,
  readLeadQualification,
  readWaitingLeads,
  revokeIngestKey as revokeIngestKeyCommand,
  setIngestSource as setIngestSourceCommand,
  setLeadQualification as setLeadQualificationCommand,
} from '@shakti/domain';
import { fieldCipher } from '../crypto/kms-cipher';
import { logger } from '../log';
import { readWaiting } from '../webhooks/read-waiting';
import { toResult, type ActionResult } from './result';
import { commandOptions, parseInput, requestMeta, signedIn } from './support';

/** A company's connected forms and sites and its website keys. */
export async function listIngestSources(
  rawInput: unknown,
): Promise<ActionResult<IngestSourcesDto>> {
  return toResult('listIngestSources', async () => {
    const principal = await signedIn();
    const input = parseInput(ListIngestSourcesInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (ctx) => listIngestSourcesQuery(ctx, input),
      { name: 'listIngestSources' },
    );
  });
}

/** A form as saved, and what became of the leads that had waited for it, when any had. */
export interface SavedLeadSource {
  source: IngestSourceDto;
  waiting: WaitingLeadsDto | null;
}

/**
 * Connects or changes a form, Page or site; a Page token is sealed before it is stored. The messages
 * the command put back for the form are read before the answer (`readWaiting()`), and what became of
 * them is counted from the database. The form is saved whatever becomes of that: a reading or a count
 * that fails leaves the messages to the sweep, and the answer says they are all still on their way.
 */
export async function setIngestSource(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<SavedLeadSource>> {
  return toResult('setIngestSource', async () => {
    const principal = await signedIn();
    const input = parseInput(SetIngestSourceInput, rawInput);
    const meta = await requestMeta();
    const cipher = fieldCipher();
    const scope = { entityIds: [input.entityId], requestId: meta.requestId };
    const { readAgain, ...source } = await executeCommand(
      principal,
      scope,
      setIngestSourceCommand,
      input,
      {
        ...commandOptions(meta, idempotencyKey),
        ...(cipher === undefined ? {} : { fieldCipher: cipher }),
      },
    );
    if (readAgain.length === 0) return { source, waiting: null };
    try {
      await readWaiting(readAgain, meta.requestId);
      // On the writer's own pool: a replica may not hold yet what was read a moment ago.
      const waiting = await executeQuery(
        principal,
        scope,
        (ctx) =>
          readWaitingLeads(ctx, {
            entityId: source.entityId,
            sourceId: source.id,
            inboxIds: readAgain,
          }),
        { name: 'readWaitingLeads', pool: 'app_user' },
      );
      return { source, waiting };
    } catch (error) {
      logger.log('error', 'lead_sources.waiting_not_read', { requestId: meta.requestId, error });
      return {
        source,
        waiting: { cameIn: 0, tests: 0, setAside: 0, causes: [], waiting: readAgain.length },
      };
    }
  });
}

export async function archiveIngestSource(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<IngestSourceDto>> {
  return toResult('archiveIngestSource', async () => {
    const principal = await signedIn();
    const input = parseInput(ArchiveIngestSourceInput, rawInput);
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { entityIds: [input.entityId], requestId: meta.requestId },
      archiveIngestSourceCommand,
      input,
      commandOptions(meta, idempotencyKey),
    );
  });
}

/**
 * Makes a website key: the key is made here, its hash and last four characters go to the command,
 * and the key itself is answered once, for the Executive to copy into the website's settings.
 */
export async function createIngestKey(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<{ key: IngestKeyDto; secret: string }>> {
  return toResult('createIngestKey', async () => {
    const principal = await signedIn();
    const input = parseInput(CreateIngestKeyRequest, rawInput);
    const meta = await requestMeta();
    const made = newIngestKey();
    const key = await executeCommand(
      principal,
      { entityIds: [input.entityId], requestId: meta.requestId },
      createIngestKeyCommand,
      {
        entityId: input.entityId,
        label: input.label,
        keyHash: made.keyHash,
        keyHint: made.keyHint,
        sourceId: input.sourceId,
      },
      commandOptions(meta, idempotencyKey),
    );
    return { key, secret: made.key };
  });
}

export async function revokeIngestKey(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<IngestKeyDto>> {
  return toResult('revokeIngestKey', async () => {
    const principal = await signedIn();
    const input = parseInput(RevokeIngestKeyInput, rawInput);
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { entityIds: [input.entityId], requestId: meta.requestId },
      revokeIngestKeyCommand,
      input,
      commandOptions(meta, idempotencyKey),
    );
  });
}

/** The qualification card: the lead's facts. */
export async function leadQualification(
  rawInput: unknown,
): Promise<ActionResult<LeadQualificationDto>> {
  return toResult('leadQualification', async () => {
    const principal = await signedIn();
    const input = parseInput(ReadLeadQualificationInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (ctx) => readLeadQualification(ctx, input),
      { name: 'leadQualification' },
    );
  });
}

export async function setLeadQualification(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<LeadQualificationDto>> {
  return toResult('setLeadQualification', async () => {
    const principal = await signedIn();
    const input = parseInput(SetLeadQualificationInput, rawInput);
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { entityIds: [input.entityId], requestId: meta.requestId },
      setLeadQualificationCommand,
      input,
      commandOptions(meta, idempotencyKey),
    );
  });
}

/** Integration health: open leads from an integration with no owner, in the caller's companies. */
export async function unownedIngestLeads(): Promise<ActionResult<UnownedIngestLeadsDto>> {
  return toResult('unownedIngestLeads', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, listUnownedIngestLeads, {
      name: 'unownedIngestLeads',
    });
  });
}
