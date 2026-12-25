'use server';

import {
  DomainError,
  HandOffWhatsAppThreadInput,
  ListAccountThreadsInput,
  PlayVoiceNoteInput,
  ReadThreadInput,
  ReturnWhatsAppThreadInput,
  SendWhatsAppMessageInput,
  type CustomerChatFactsDto,
  type Principal,
  type ThreadViewDto,
  type WaitingThreadDto,
  type WaitingThreadPageDto,
  type WhatsAppMessageDto,
  type WhatsAppThreadDto,
} from '@shakti/contracts';
import {
  chatScope,
  executeCommand,
  executeQuery,
  handOffWhatsAppThread,
  listAccountThreads as listAccountThreadsQuery,
  listWaitingThreadsAcross,
  playVoiceNote,
  readCustomerChatFacts,
  returnWhatsAppThread,
  sendWhatsAppMessage as sendWhatsAppMessageCommand,
} from '@shakti/domain';
import { defaultAuthDeps } from '../auth/deps';
import { fileStore } from '../files/store';
import { readThreadView } from '../screens/messaging/thread-view';
import { toResult, type ActionResult } from './result';
import {
  commandOptions,
  companyRead,
  parseInput,
  requestMeta,
  signedIn,
  signedInQuietly,
} from './support';

/*
 * WhatsApp chats (docs/03-roadmap-appendix/phase2.md §6.1): thin wrappers (docs/06-api.md §4). Each
 * runs with the companies the caller is viewing; a chat is read by who works with its customer,
 * so a chat of one customer is read and answered in the customer's scope (`chatScope()`), as their
 * page is.
 */

/** `/messages`: the chats waiting for a reply that the caller may answer, newest first. */
export async function listWaitingThreads(
  rawInput: unknown,
): Promise<ActionResult<WaitingThreadPageDto>> {
  return toResult('listWaitingThreads', async () => waitingPage(await signedIn(), rawInput));
}

/** The same list read again while the page is in view, which never extends the session (WEB-8). */
export async function recheckWaitingThreads(
  rawInput: unknown,
): Promise<ActionResult<WaitingThreadPageDto>> {
  return toResult('recheckWaitingThreads', async () =>
    waitingPage(await signedInQuietly(), rawInput),
  );
}

async function waitingPage(principal: Principal, rawInput: unknown): Promise<WaitingThreadPageDto> {
  const { requestId } = await requestMeta();
  return listWaitingThreadsAcross(
    principal,
    companyRead(principal, requestId, 'listWaitingThreads'),
    rawInput,
  );
}

/**
 * `messaging.voice_note.play`: a 15-minute address that plays a customer's voice note, for whoever
 * may read its chat; `download` makes the browser save it instead (one it cannot play). Each
 * opening is audited by the command.
 */
export async function openVoiceNote(
  rawInput: unknown,
  rawDownload?: unknown,
): Promise<ActionResult<{ url: string }>> {
  return toResult('openVoiceNote', async () => {
    const principal = await signedIn();
    const input = parseInput(PlayVoiceNoteInput, rawInput);
    const meta = await requestMeta();
    const store = fileStore();
    if (store === undefined) {
      throw new DomainError('integration_unavailable', 'no file store', {
        reason: 'recording_missing',
      });
    }
    const stored = await executeCommand(
      principal,
      { ...chatScope(principal, input.entityId), requestId: meta.requestId },
      playVoiceNote,
      input,
      { client: meta.client },
    );
    // Signed by the store that holds the note's bucket; one kept elsewhere is not played here.
    if (stored.bucket !== store.bucket) {
      throw new DomainError('not_found', 'voice note kept in another store', {
        reason: 'recording_missing',
      });
    }
    const get = await store.presignGet(stored.key, {
      filename: stored.name,
      disposition: rawDownload === true ? 'attachment' : 'inline',
    });
    return { url: get.url };
  });
}

/** A customer's chats in one company (Account 360, the Converting workspace). */
export async function listAccountThreads(
  rawInput: unknown,
): Promise<ActionResult<WaitingThreadDto[]>> {
  return toResult('listAccountThreads', async () => {
    const principal = await signedIn();
    const input = parseInput(ListAccountThreadsInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { ...chatScope(principal, input.entityId), requestId },
      (context) => listAccountThreadsQuery(context, input),
      { name: 'listAccountThreads' },
    );
  });
}

/**
 * When a customer and the company last wrote to each other on WhatsApp, for whoever may open the
 * customer and not their chats; null when there is no chat.
 */
export async function customerChatFacts(
  rawInput: unknown,
): Promise<ActionResult<CustomerChatFactsDto | null>> {
  return toResult('customerChatFacts', async () => {
    const principal = await signedIn();
    const input = parseInput(ListAccountThreadsInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { ...chatScope(principal, input.entityId), requestId },
      (context) => readCustomerChatFacts(context, input),
      { name: 'customerChatFacts' },
    );
  });
}

/** One chat with a page of its messages, its holders when unmatched and the templates to send. */
export async function loadThread(rawInput: unknown): Promise<ActionResult<ThreadViewDto>> {
  return toResult('loadThread', async () => {
    const principal = await signedIn();
    const input = parseInput(ReadThreadInput, rawInput);
    const { requestId } = await requestMeta();
    return readThreadView(principal, requestId, input, defaultAuthDeps().keyValue);
  });
}

/** A message on a chat: text in the window, or an approved template with its values. */
export async function sendWhatsAppMessage(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<WhatsAppMessageDto>> {
  return toResult('sendWhatsAppMessage', async () => {
    const principal = await signedIn();
    const input = parseInput(SendWhatsAppMessageInput, rawInput);
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { ...chatScope(principal, input.entityId), requestId: meta.requestId },
      sendWhatsAppMessageCommand,
      input,
      commandOptions(meta, idempotencyKey),
    );
  });
}

/** The caller takes a chat over from the assistant. */
export async function takeOverThread(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<WhatsAppThreadDto>> {
  return toResult('takeOverThread', async () => {
    const principal = await signedIn();
    const input = parseInput(HandOffWhatsAppThreadInput, rawInput);
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { ...chatScope(principal, input.entityId), requestId: meta.requestId },
      handOffWhatsAppThread,
      input,
      commandOptions(meta, idempotencyKey),
    );
  });
}

/** The caller gives a chat back to the assistant. */
export async function returnThread(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<WhatsAppThreadDto>> {
  return toResult('returnThread', async () => {
    const principal = await signedIn();
    const input = parseInput(ReturnWhatsAppThreadInput, rawInput);
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { ...chatScope(principal, input.entityId), requestId: meta.requestId },
      returnWhatsAppThread,
      input,
      commandOptions(meta, idempotencyKey),
    );
  });
}
