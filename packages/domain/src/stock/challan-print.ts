import type { ChallanPdfVersion } from '@shakti/contracts';
import type { CommandContext } from '../command/context';

/** Asks the render worker for a dispatch's challan on the company's letterhead, as `version`. */
export function requestChallanPrint(
  ctx: Pick<CommandContext, 'emit'>,
  dispatch: { id: string; entityId: number },
  challanId: string,
  version: ChallanPdfVersion,
): void {
  ctx.emit({
    type: 'print.document.requested',
    entityId: dispatch.entityId,
    aggregateType: 'dispatch',
    aggregateId: dispatch.id,
    payload: { documentType: 'delivery_challan', documentId: challanId, version },
  });
}
