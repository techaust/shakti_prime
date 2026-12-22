'use server';

import { PaperGapsInput, type PaperGapsDto } from '@shakti/contracts';
import {
  companyPaperGaps,
  executeQuery,
  handoverKitGaps,
  loadDiscomPackPreview,
} from '@shakti/domain';
import { printCopy } from '../print/copy';
import { discomPackPaperGaps, handoverKitPaperGaps, moneyPaperGaps } from '../print/paper-gaps';
import { toResult, type ActionResult } from './result';
import { parseInput, requestMeta, signedIn } from './support';

/**
 * What a paper would print without, read before a person makes it (docs/06-api.md §4), in a request
 * narrowed to the company named. It names the details and where they are recorded, never a value.
 */
export async function paperGaps(rawInput: unknown): Promise<ActionResult<PaperGapsDto>> {
  return toResult('paperGaps', async () => {
    const principal = await signedIn();
    const input = parseInput(PaperGapsInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      async (ctx) => {
        const t = printCopy();
        const company = await companyPaperGaps(ctx, input.entityId);
        switch (input.paper) {
          case 'quote':
          case 'proforma':
            return moneyPaperGaps(company, t);
          case 'handover_kit':
            return handoverKitPaperGaps(company, await handoverKitGaps(ctx, input.projectId), t);
          case 'discom_pack':
            return discomPackPaperGaps(company, await loadDiscomPackPreview(ctx, input.gateId), t);
        }
      },
      { name: 'paperGaps' },
    );
  });
}
