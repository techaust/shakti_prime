'use server';

import {
  SetSerialDcrCertificateInput,
  type DispatchGatesDto,
  type DispatchHoldsDto,
  type SerialDcrCertificateSetDto,
} from '@shakti/contracts';
import {
  executeCommand,
  executeQuery,
  readDispatchGates as readGatesQuery,
  readDispatchHolds as readHoldsQuery,
  setSerialDcrCertificate as setCertificateCommand,
} from '@shakti/domain';
import { toResult, type ActionResult } from './result';
import { commandOptions, parseInput, requestMeta, signedIn } from './support';

// Thin wrappers (docs/06-api.md §4) for J8's dispatch gates (docs/03-roadmap-appendix/phase4.md
// §8.1): the dispatch sheet's loan and panel checks, and a panel serial's DCR certificate number.
// No answer carries a loan's amount, lender or reference.

/** The dispatch sheet's Gates section. */
export async function readDispatchGates(
  rawInput: unknown,
): Promise<ActionResult<DispatchGatesDto>> {
  return toResult('readDispatchGates', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, (c) => readGatesQuery(c, rawInput), {
      name: 'readDispatchGates',
    });
  });
}

/** What keeps a ready dispatch from leaving now, as far as the reader may know it. */
export async function readDispatchHolds(
  rawInput: unknown,
): Promise<ActionResult<DispatchHoldsDto>> {
  return toResult('readDispatchHolds', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, (c) => readHoldsQuery(c, rawInput), {
      name: 'readDispatchHolds',
    });
  });
}

/** One certificate number for the serials chosen, with a reason (`inventory.stock.adjust`). */
export async function setSerialDcrCertificate(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<SerialDcrCertificateSetDto>> {
  return toResult('setSerialDcrCertificate', async () => {
    const principal = await signedIn();
    const input = parseInput(SetSerialDcrCertificateInput, rawInput);
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { requestId: meta.requestId },
      setCertificateCommand,
      input,
      commandOptions(meta, idempotencyKey),
    );
  });
}
