'use server';

// A person's phones signed in to the field app (F1, docs/03-roadmap-appendix/phase4.md §6.4), from
// their page in Admin › People and in People › Phones: signing one out, and having Shakti Field
// remove everything from one that is lost (`field.device.revoke`).

import {
  EmptyMobileDeviceInput,
  RevokeMobileDeviceInput,
  WithdrawMobileDeviceEmptyInput,
  type EmptyMobileDeviceDto,
  type MobileDeviceListDto,
  type PhonePeoplePageDto,
  type RevokedMobileDeviceDto,
  type WithdrawMobileDeviceEmptyDto,
} from '@shakti/contracts';
import {
  emptyMobileDevice as emptyMobileDeviceCommand,
  executeCommand,
  executeQuery,
  listPhonePeople as listPhonePeopleQuery,
  listMobileDevices as listMobileDevicesQuery,
  revokeMobileDevice as revokeMobileDeviceCommand,
  withdrawMobileDeviceEmpty as withdrawMobileDeviceEmptyCommand,
} from '@shakti/domain';
import { toResult, type ActionResult } from './result';
import { commandOptions, parseInput, requestMeta, signedIn } from './support';

/** One person's phones, newest sign-in first; row security keeps them to people the caller may sign out. */
export async function listMobileDevices(
  rawInput: unknown,
): Promise<ActionResult<MobileDeviceListDto>> {
  return toResult('listMobileDevices', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { requestId },
      (context) => listMobileDevicesQuery(context, rawInput),
      { name: 'listMobileDevices' },
    );
  });
}

/** Signs one phone out of the field app; its next call is refused. */
export async function revokeMobileDevice(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<RevokedMobileDeviceDto>> {
  return toResult('revokeMobileDevice', async () => {
    const principal = await signedIn();
    const input = parseInput(RevokeMobileDeviceInput, rawInput);
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { requestId: meta.requestId },
      revokeMobileDeviceCommand,
      input,
      commandOptions(meta, idempotencyKey),
    );
  });
}

/** Signs a lost phone out if it still is signed in, and orders it emptied. */
export async function emptyMobileDevice(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<EmptyMobileDeviceDto>> {
  return toResult('emptyMobileDevice', async () => {
    const principal = await signedIn();
    const input = parseInput(EmptyMobileDeviceInput, rawInput);
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { requestId: meta.requestId },
      emptyMobileDeviceCommand,
      input,
      commandOptions(meta, idempotencyKey),
    );
  });
}

/** Takes the order back while the phone has not been told; the phone stays signed out. */
export async function withdrawMobileDeviceEmpty(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<WithdrawMobileDeviceEmptyDto>> {
  return toResult('withdrawMobileDeviceEmpty', async () => {
    const principal = await signedIn();
    const input = parseInput(WithdrawMobileDeviceEmptyInput, rawInput);
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { requestId: meta.requestId },
      withdrawMobileDeviceEmptyCommand,
      input,
      commandOptions(meta, idempotencyKey),
    );
  });
}

/** The people whose phones the caller may sign out, by name, with nothing else about them. */
export async function listPhonePeople(
  rawInput: unknown,
): Promise<ActionResult<PhonePeoplePageDto>> {
  return toResult('listPhonePeople', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { requestId },
      (context) => listPhonePeopleQuery(context, rawInput),
      { name: 'listPhonePeople' },
    );
  });
}
