import type { Principal, ThreadViewDto } from '@shakti/contracts';
import { executeQuery, qualityIsLow, readWhatsAppThread, type KeyValue } from '@shakti/domain';
import { logger } from '../../log';

/**
 * One chat as its screens show it: the query's view, and, when an offer on it still waits to be
 * sent, whether the company's offers wait because WhatsApp rates its number Low
 * (docs/03-roadmap-appendix/phase2.md §6.1). The rating is in the key-value store; one that does
 * not answer leaves the reason out rather than failing the chat.
 */
export async function readThreadView(
  principal: Principal,
  requestId: string,
  rawInput: unknown,
  keyValue: KeyValue,
): Promise<ThreadViewDto> {
  const view = await executeQuery(
    principal,
    { requestId },
    (context) => readWhatsAppThread(context, rawInput),
    { name: 'loadThread' },
  );
  if (!view.messages.some((m) => m.isOffer && m.status === 'queued')) return view;
  try {
    return { ...view, offersHeld: await qualityIsLow(keyValue, view.thread.entityId) };
  } catch (error) {
    logger.log('warn', 'messaging.store_unavailable', { requestId, error });
    return view;
  }
}
