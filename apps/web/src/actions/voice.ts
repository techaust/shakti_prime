'use server';

import {
  ListVoiceCommandsInput,
  SetVoiceStopInput,
  VoiceCommandDecisionInput,
  type VoiceCommandDecisionDto,
  type VoiceCommandDto,
  type VoiceCommandLinkDto,
  type VoiceStopDto,
} from '@shakti/contracts';
import {
  confirmVoiceCommand as confirmCommand,
  discardVoiceCommand as discardCommand,
  executeCommand,
  executeQuery,
  listVoiceCommandLinks,
  listVoiceCommands,
  readVoiceStopped,
  setVoiceStop as setVoiceStopCommand,
  voiceToday,
  type VoiceToday,
} from '@shakti/domain';
import { toResult, type ActionResult } from './result';
import { commandOptions, parseInput, requestMeta, signedIn, unkeyedOptions } from './support';

/**
 * `/voice`: the person's minutes left today, and whether an Executive has stopped every new talk,
 * as the screen shows them before a session. The start itself checks both again.
 */
export async function readVoiceToday(): Promise<ActionResult<VoiceToday & { stopped: boolean }>> {
  return toResult('readVoiceToday', async () => {
    const principal = await signedIn();
    const meta = await requestMeta();
    return executeQuery(
      principal,
      { requestId: meta.requestId },
      async (context) => ({
        ...(await voiceToday(context, new Date())),
        stopped: await readVoiceStopped(context),
      }),
      { name: 'readVoiceToday' },
    );
  });
}

/**
 * Admin › Agents: stops every new talk with Shakti in the group, or lets them start again
 * (`voice.stop.set`). It is the whole group's, so the request keeps every company the caller views.
 */
export async function setVoiceStop(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<VoiceStopDto>> {
  return toResult('setVoiceStop', async () => {
    const principal = await signedIn();
    const input = parseInput(SetVoiceStopInput, rawInput);
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { requestId: meta.requestId },
      setVoiceStopCommand,
      input,
      commandOptions(meta, idempotencyKey),
    );
  });
}

// --- VC1 Voice Command mode -------------------------------------------------------------------

/**
 * `/voice`'s cards: one group's proposals after the worker said it filed one, or the person's
 * open proposals on a reload. Read under the person's own sign-in; the room only ever names the
 * group, so nothing on a card comes from it.
 */
export async function readVoiceCommands(
  rawInput: unknown,
): Promise<ActionResult<VoiceCommandDto[]>> {
  return toResult('readVoiceCommands', async () => {
    const principal = await signedIn();
    const input = parseInput(ListVoiceCommandsInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { requestId },
      (context) => listVoiceCommands(context, input, new Date()),
      { name: 'listVoiceCommands' },
    );
  });
}

/**
 * Confirm on a card (`voice.command.confirm`): the reading runs as the signed-in person, in the
 * companies of the group's proposals (the card names them; never wider than the person holds), so
 * the request covers the reading confirmed and those put aside beside it. The key is the
 * proposal's own id, so a double tap runs the command once.
 */
export async function confirmVoiceCommand(
  rawInput: unknown,
  sentWith?: unknown,
): Promise<ActionResult<VoiceCommandDecisionDto>> {
  return toResult('confirmVoiceCommand', async () => {
    const principal = await signedIn();
    const input = parseInput(VoiceCommandDecisionInput, rawInput);
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { entityIds: [...new Set(input.entityIds)], requestId: meta.requestId },
      confirmCommand,
      { commandId: input.id },
      // The proposal's own id is the key; the page adds the companies it was drawn for.
      { ...unkeyedOptions(meta, sentWith), ...commandOptions(meta, input.id) },
    );
  });
}

/** Discard on a card (`voice.command.discard`): every open reading of the group; nothing runs. */
export async function discardVoiceCommand(
  rawInput: unknown,
  sentWith?: unknown,
): Promise<ActionResult<VoiceCommandDecisionDto>> {
  return toResult('discardVoiceCommand', async () => {
    const principal = await signedIn();
    const input = parseInput(VoiceCommandDecisionInput, rawInput);
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { entityIds: [...new Set(input.entityIds)], requestId: meta.requestId },
      discardCommand,
      { groupId: input.id },
      // The proposal's own id is the key; the page adds the companies it was drawn for.
      { ...unkeyedOptions(meta, sentWith), ...commandOptions(meta, input.id) },
    );
  });
}

/**
 * What the person's confirmed requests made or changed, for the links beside them: their own only,
 * and a customer only while they read the lead.
 */
export async function readVoiceCommandLinks(
  rawInput: unknown,
): Promise<ActionResult<VoiceCommandLinkDto[]>> {
  return toResult('readVoiceCommandLinks', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { requestId },
      (context) => listVoiceCommandLinks(context, rawInput),
      { name: 'listVoiceCommandLinks' },
    );
  });
}
