'use server';

import {
  ArchiveEntityChannelInput,
  DomainError,
  ListEntityChannelsInput,
  CLICK_TO_DIAL_FLAG,
  ReadBankDetailsInput,
  RestoreEntityChannelInput,
  SetClickToDialInput,
  SetEntityChannelInput,
  type EntityChannelDto,
  RequestPrintProofInput,
  UpdateEntityInput,
  type EntityBankDetailsDto,
  type EntityDto,
  type PrintProofDto,
} from '@shakti/contracts';
import {
  archiveEntityChannel as archiveEntityChannelCommand,
  checkPermission,
  clickToDialOn,
  executeCommand,
  executeQuery,
  listEntityChannels,
  listOutOfUseEntityChannels,
  restoreEntityChannel as restoreEntityChannelCommand,
  setEntityChannel as setEntityChannelCommand,
  setFeatureFlag,
  listEntities as listEntitiesQuery,
  readEntityBankDetails,
  requestPrintProof as requestPrintProofCommand,
  updateEntity as updateEntityCommand,
} from '@shakti/domain';
import { fieldCipher } from '../crypto/kms-cipher';
import { toResult, type ActionResult } from './result';
import { commandOptions, parseInput, requestMeta, signedIn } from './support';

/** Thin wrapper (docs/06-api.md §4): parse → request context → command → DTO. No business logic here. */
export async function updateEntity(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<EntityDto>> {
  return toResult('updateEntity', async () => {
    const principal = await signedIn();
    const input = parseInput(UpdateEntityInput, rawInput);
    const meta = await requestMeta();
    const cipher = fieldCipher();
    return executeCommand(
      principal,
      { entityIds: [input.entityId], requestId: meta.requestId },
      updateEntityCommand,
      input,
      {
        ...commandOptions(meta, idempotencyKey),
        ...(cipher === undefined ? {} : { fieldCipher: cipher }),
      },
    );
  });
}

/** Settings › Companies: the companies the caller can see. */
export async function listEntities(): Promise<ActionResult<EntityDto[]>> {
  return toResult('listEntities', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, listEntitiesQuery, { name: 'listEntities' });
  });
}

/**
 * Settings › Companies, Bank account: the company's account in clear, for the Executive changing
 * it (docs/07-security.md §5). Anyone else is refused, by the query and by the database.
 */
export async function readCompanyBankDetails(
  rawInput: unknown,
): Promise<ActionResult<EntityBankDetailsDto>> {
  return toResult('readCompanyBankDetails', async () => {
    const principal = await signedIn();
    const input = parseInput(ReadBankDetailsInput, rawInput);
    const { requestId } = await requestMeta();
    const cipher = fieldCipher();
    if (cipher === undefined) {
      throw new DomainError('integration_unavailable', 'no field cipher on this runtime');
    }
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (ctx) => readEntityBankDetails(ctx, cipher, input.entityId),
      { name: 'readCompanyBankDetails' },
    );
  });
}

/**
 * Settings › Companies, Print a proof page: the render worker prints the company's letterhead,
 * logo, address, GSTIN and bank account on one page. Without a queue the page is printed before
 * this answers; with one, the screen waits for the proof's file.
 */
export async function requestPrintProof(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<PrintProofDto>> {
  return toResult('requestPrintProof', async () => {
    const principal = await signedIn();
    const input = parseInput(RequestPrintProofInput, rawInput);
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { entityIds: [input.entityId], requestId: meta.requestId },
      requestPrintProofCommand,
      input,
      commandOptions(meta, idempotencyKey),
    );
  });
}

/** What Settings › Companies › Numbers shows of a company. */
export interface CompanyNumbers {
  inUse: EntityChannelDto[];
  /** Those that may be brought back, the last taken out of use first within a channel. */
  outOfUse: EntityChannelDto[];
  /** Whether its callers may call from the screen. */
  clickToDial: boolean;
}

/**
 * Settings › Companies › Numbers: a company's numbers and its calling switch, for the Executive who
 * may change them (`admin.entities.write`). The numbers in use alone are read by everyone who
 * calls or writes from them, through reads of their own.
 */
export async function loadCompanyNumbers(rawInput: unknown): Promise<ActionResult<CompanyNumbers>> {
  return toResult('loadCompanyNumbers', async () => {
    const principal = await signedIn();
    const input = parseInput(ListEntityChannelsInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      async (ctx) => {
        checkPermission(principal, 'admin.entities.write', 'all');
        return {
          inUse: await listEntityChannels(ctx, input),
          outOfUse: await listOutOfUseEntityChannels(ctx, input),
          clickToDial: await clickToDialOn(ctx, input.entityId),
        };
      },
      { name: 'loadCompanyNumbers' },
    );
  });
}

/** Settings › Companies › Channels: an Executive sets a company's number on one channel. */
export async function setEntityChannel(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<EntityChannelDto>> {
  return toResult('setEntityChannel', async () => {
    const principal = await signedIn();
    const input = parseInput(SetEntityChannelInput, rawInput);
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { entityIds: [input.entityId], requestId: meta.requestId },
      setEntityChannelCommand,
      input,
      commandOptions(meta, idempotencyKey),
    );
  });
}

/** Settings › Companies › Channels: an Executive takes a company's number out of use. */
export async function archiveEntityChannel(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<EntityChannelDto>> {
  return toResult('archiveEntityChannel', async () => {
    const principal = await signedIn();
    const input = parseInput(ArchiveEntityChannelInput, rawInput);
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { entityIds: [input.entityId], requestId: meta.requestId },
      archiveEntityChannelCommand,
      input,
      commandOptions(meta, idempotencyKey),
    );
  });
}

/** Settings › Companies › Numbers: an Executive brings back a number taken out of use. */
export async function restoreEntityChannel(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<EntityChannelDto>> {
  return toResult('restoreEntityChannel', async () => {
    const principal = await signedIn();
    const input = parseInput(RestoreEntityChannelInput, rawInput);
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { entityIds: [input.entityId], requestId: meta.requestId },
      restoreEntityChannelCommand,
      input,
      commandOptions(meta, idempotencyKey),
    );
  });
}

/** Settings › Companies › Numbers: an Executive turns calling from the screen on or off. */
export async function setClickToDial(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<{ enabled: boolean }>> {
  return toResult('setClickToDial', async () => {
    const principal = await signedIn();
    const { entityId, enabled } = parseInput(SetClickToDialInput, rawInput);
    const meta = await requestMeta();
    const flag = await executeCommand(
      principal,
      { entityIds: [entityId], requestId: meta.requestId },
      setFeatureFlag,
      { key: CLICK_TO_DIAL_FLAG, entityId, enabled },
      commandOptions(meta, idempotencyKey),
    );
    return { enabled: flag.enabled };
  });
}
