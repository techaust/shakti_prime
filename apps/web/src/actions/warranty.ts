'use server';

import {
  IdentifyWarrantySerialInput,
  RaiseWarrantyClaimInput,
  RaiseWarrantyRmaInput,
  RejectWarrantyClaimInput,
  ReplaceWarrantyInput,
  SettleWarrantyClaimInput,
  type WarrantyClaimChangedDto,
  type WarrantyClaimCostsDto,
  type WarrantyClaimDto,
} from '@shakti/contracts';
import {
  executeCommand,
  executeQuery,
  getWarrantyClaim as getWarrantyClaimQuery,
  identifyWarrantySerial as identifyWarrantySerialCommand,
  raiseWarrantyClaim as raiseWarrantyClaimCommand,
  raiseWarrantyRma as raiseWarrantyRmaCommand,
  replaceWarranty as replaceWarrantyCommand,
  readWarrantyClaimCosts as readWarrantyClaimCostsQuery,
  rejectWarrantyClaim as rejectWarrantyClaimCommand,
  settleWarrantyClaim as settleWarrantyClaimCommand,
  type AnyCommand,
} from '@shakti/domain';
import { toResult, type ActionResult } from './result';
import {
  commandOptions,
  parseInput,
  readAsHeld,
  requestMeta,
  signedInIn,
  type Schema,
} from './support';

// Thin wrappers (docs/06-api.md §4) for R3's warranty screens: parse → the person as they
// act in the claim's company → command or query → DTO. No answer carries a cost but the costs read, which
// asks for finance.cost.read itself.

async function claimCommand(
  action: string,
  schema: Schema<{ entityId: number }>,
  command: AnyCommand,
  rawInput: unknown,
  idempotencyKey: unknown,
): Promise<ActionResult<WarrantyClaimChangedDto>> {
  return toResult(action, async () => {
    const input = parseInput(schema, rawInput);
    const principal = await signedInIn(input.entityId);
    const meta = await requestMeta();
    return (await executeCommand(
      principal,
      { entityIds: [input.entityId], requestId: meta.requestId },
      command,
      input,
      commandOptions(meta, idempotencyKey),
    )) as WarrantyClaimChangedDto;
  });
}

/** Raise a claim on a customer, or on a serial delivered to one. */
export async function raiseWarrantyClaim(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<WarrantyClaimChangedDto>> {
  return claimCommand(
    'raiseWarrantyClaim',
    RaiseWarrantyClaimInput,
    raiseWarrantyClaimCommand,
    rawInput,
    idempotencyKey,
  );
}

/** The failed serial, in warranty by its date in India. */
export async function identifyWarrantySerial(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<WarrantyClaimChangedDto>> {
  return claimCommand(
    'identifyWarrantySerial',
    IdentifyWarrantySerialInput,
    identifyWarrantySerialCommand,
    rawInput,
    idempotencyKey,
  );
}

/** Reject a claim with why. */
export async function rejectWarrantyClaim(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<WarrantyClaimChangedDto>> {
  return claimCommand(
    'rejectWarrantyClaim',
    RejectWarrantyClaimInput,
    rejectWarrantyClaimCommand,
    rawInput,
    idempotencyKey,
  );
}

/** Give a replacement from stock, and take the failed serial back when it has come. */
export async function replaceWarranty(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<WarrantyClaimChangedDto>> {
  return claimCommand(
    'replaceWarranty',
    ReplaceWarrantyInput,
    replaceWarrantyCommand,
    rawInput,
    idempotencyKey,
  );
}

/** Send the failed serial to its supplier with their return reference. */
export async function raiseWarrantyRma(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<WarrantyClaimChangedDto>> {
  return claimCommand(
    'raiseWarrantyRma',
    RaiseWarrantyRmaInput,
    raiseWarrantyRmaCommand,
    rawInput,
    idempotencyKey,
  );
}

/** Close a claim with the supplier's credit. */
export async function settleWarrantyClaim(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<WarrantyClaimChangedDto>> {
  return claimCommand(
    'settleWarrantyClaim',
    SettleWarrantyClaimInput,
    settleWarrantyClaimCommand,
    rawInput,
    idempotencyKey,
  );
}

/** One claim's sheet. */
export async function getWarrantyClaim(rawInput: unknown): Promise<ActionResult<WarrantyClaimDto>> {
  return readAsHeld('getWarrantyClaim', rawInput, (who, within) =>
    executeQuery(who, within, (context) => getWarrantyClaimQuery(context, rawInput), {
      name: 'getWarrantyClaim',
    }),
  );
}

/** A claim's costs (`finance.cost.read`). */
export async function readWarrantyClaimCosts(
  rawInput: unknown,
): Promise<ActionResult<WarrantyClaimCostsDto>> {
  return readAsHeld('readWarrantyClaimCosts', rawInput, (who, within) =>
    executeQuery(who, within, (context) => readWarrantyClaimCostsQuery(context, rawInput), {
      name: 'readWarrantyClaimCosts',
    }),
  );
}
