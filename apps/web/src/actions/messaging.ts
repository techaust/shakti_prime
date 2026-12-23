'use server';

import {
  DomainError,
  HandOffWhatsAppThreadInput,
  ListAccountThreadsInput,
  PlayVoiceNoteInput,
  ReadThreadInput,
  ReturnWhatsAppThreadInput,
  SendWhatsAppMessageInput,
  type ChatPageDto,
  type Principal,
  type ThreadViewDto,
  type WaitingThreadDto,
  type WhatsAppMessageDto,
  type WhatsAppThreadDto,
} from '@shakti/contracts';
import {
  customerScope,
  executeCommand,
  executeQuery,
  handOffWhatsAppThread,
  listAccountThreads as listAccountThreadsQuery,
  listChats as listChatsQuery,
  playVoiceNote,
  returnWhatsAppThread,
  sendWhatsAppMessage as sendWhatsAppMessageCommand,
} from '@shakti/domain';
import { defaultAuthDeps } from '../auth/deps';
import { fileStore } from '../files/store';
import { readThreadView } from '../screens/messaging/thread-view';
import { toResult, type ActionResult } from './result';
import {
  commandOptions,
  parseInput,
  requestMeta,
  signedIn,
  signedInQuietly,
  testNow,
} from './support';

/*
 * WhatsApp chats (docs/03-roadmap-appendix/phase2.md §6.1): thin wrappers (docs/06-api.md §4). Each
 * runs with the companies the caller is viewing; a chat is read under its customer's read rule, so
 * a chat of one customer is read and answered in the customer's scope (`customerScope()`), as their
 * page is.
 */

/**
 * `/messages`: one view of the chats the caller may answer, each with the customer's last words, and
 * how many wait. Read once for each company a team lead leads a team in, as their leads are.
 */
export async function listChats(rawInput: unknown): Promise<ActionResult<ChatPageDto>> {
  return toResult('listChats', async () => chatPage(await signedIn(), rawInput));
}

/** The same view read again while the page is in sight, which never extends the session (WEB-8). */
export async function recheckChats(rawInput: unknown): Promise<ActionResult<ChatPageDto>> {
  return toResult('recheckChats', async () => chatPage(await signedInQuietly(), rawInput));
}

async function chatPage(principal: Principal, rawInput: unknown): Promise<ChatPageDto> {
  const { requestId } = await requestMeta();
  const now = await testNow();
  return listChatsQuery(
    principal,
    (scope, read) => executeQuery(principal, { ...scope, requestId }, read, { name: 'listChats' }),
    rawInput,
    now,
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
      { ...customerScope(principal, input.entityId), requestId: meta.requestId },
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
      { ...customerScope(principal, input.entityId), requestId },
      (context) => listAccountThreadsQuery(context, input),
      { name: 'listAccountThreads' },
    );
  });
}

/** One chat with a page of its messages, its holders when unmatched and the templates to send. */
export async function loadThread(rawInput: unknown): Promise<ActionResult<ThreadViewDto>> {
  return toResult('loadThread', async () => threadView(await signedIn(), rawInput));
}

/** The open chat read again because its customer wrote, which never extends the session (WEB-8). */
export async function recheckThread(rawInput: unknown): Promise<ActionResult<ThreadViewDto>> {
  return toResult('recheckThread', async () => threadView(await signedInQuietly(), rawInput));
}

async function threadView(principal: Principal, rawInput: unknown): Promise<ThreadViewDto> {
  const input = parseInput(ReadThreadInput, rawInput);
  const { requestId } = await requestMeta();
  return readThreadView(principal, requestId, input, defaultAuthDeps().keyValue);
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
      { ...customerScope(principal, input.entityId), requestId: meta.requestId },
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
      { ...customerScope(principal, input.entityId), requestId: meta.requestId },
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
      { ...customerScope(principal, input.entityId), requestId: meta.requestId },
      returnWhatsAppThread,
      input,
      commandOptions(meta, idempotencyKey),
    );
  });
}
