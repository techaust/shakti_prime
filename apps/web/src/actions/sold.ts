'use server';

import { SoldOrdersInput, type SoldProjectsDto, type SoldWarrantyDto } from '@shakti/contracts';
import {
  executeQuery,
  readSoldProjects as readSoldProjectsQuery,
  readSoldWarranty as readSoldWarrantyQuery,
} from '@shakti/domain';
import { toResult, type ActionResult } from './result';
import { parseInput, requestMeta, signedIn } from './support';

// What whoever sold an order is told of its project and its warranty
// (docs/runs/phase7/fu-seller-sees.md), for a customer's page or an order's, in one company.

export async function readSoldProjects(rawInput: unknown): Promise<ActionResult<SoldProjectsDto>> {
  return toResult('readSoldProjects', async () => {
    const principal = await signedIn();
    const input = parseInput(SoldOrdersInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => readSoldProjectsQuery(context, input),
      { name: 'readSoldProjects' },
    );
  });
}

export async function readSoldWarranty(rawInput: unknown): Promise<ActionResult<SoldWarrantyDto>> {
  return toResult('readSoldWarranty', async () => {
    const principal = await signedIn();
    const input = parseInput(SoldOrdersInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => readSoldWarrantyQuery(context, input),
      { name: 'readSoldWarranty' },
    );
  });
}
