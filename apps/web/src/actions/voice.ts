'use server';

import {
  ListVoiceCommandsInput,
  VoiceCommandDecisionInput,
  type VoiceCommandDecisionDto,
  type VoiceCommandDto,
} from '@shakti/contracts';
import {
  confirmVoiceCommand as confirmCommand,
  discardVoiceCommand as discardCommand,
  executeCommand,
  executeQuery,
  listVoiceCommands,
  voiceToday,
  type VoiceToday,
} from '@shakti/domain';
import { toResult, type ActionResult } from './result';
import { commandOptions, parseInput, requestMeta, signedIn } from './support';

/** `/voice`: the person's minutes left today, as the screen shows them before a session. */
export async function readVoiceToday(): Promise<ActionResult<VoiceToday>> {
  return toResult('readVoiceToday', async () => {
    const principal = await signedIn();
    const meta = await requestMeta();
    return executeQuery(
      principal,
      { requestId: meta.requestId },
      (context) => voiceToday(context, new Date()),
      { name: 'readVoiceToday' },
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
      commandOptions(meta, input.id),
    );
  });
}

/** Discard on a card (`voice.command.discard`): every open reading of the group; nothing runs. */
export async function discardVoiceCommand(
  rawInput: unknown,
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
      commandOptions(meta, input.id),
    );
  });
}
