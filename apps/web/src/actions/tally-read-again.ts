'use server';

// G5 Tally restored from a backup (docs/runs/phase5/g5-phase5-exit.md, question a): an Executive
// reads one Tally company again from its first record, on Admin › Integrations › Tally. A thin
// wrapper (docs/06-api.md §4): parse → request context → command → DTO.

import { ReadTallyCompanyAgainInput, type ReadTallyCompanyAgainDto } from '@shakti/contracts';
import {
  executeCommand,
  readTallyCompanyAgain as readTallyCompanyAgainCommand,
} from '@shakti/domain';
import { toResult, type ActionResult } from './result';
import { commandOptions, parseInput, requestMeta, signedIn } from './support';

export async function readTallyCompanyAgain(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<ReadTallyCompanyAgainDto>> {
  return toResult('readTallyCompanyAgain', async () => {
    const principal = await signedIn();
    const input = parseInput(ReadTallyCompanyAgainInput, rawInput);
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { entityIds: principal.entityIds, requestId: meta.requestId },
      readTallyCompanyAgainCommand,
      input,
      commandOptions(meta, idempotencyKey),
    );
  });
}
