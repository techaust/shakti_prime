import type {
  Principal,
  ReadThreadInput,
  ThreadViewDto,
  WhatsAppMessageDto,
} from '@shakti/contracts';
import {
  activeWhatsAppNumber,
  customerScope,
  executeQuery,
  qualityIsLow,
  readWhatsAppThread,
  wasHeld,
  type KeyValue,
} from '@shakti/domain';
import { logger } from '../../log';

/** An offer that has not gone. */
const waits = (m: WhatsAppMessageDto): boolean => m.isOffer && m.status === 'queued';

/**
 * One chat as its screens show it: the query's view, and, when an offer on it still waits to be
 * sent, whether the messaging worker held it, and whether the company's offers wait because
 * WhatsApp rates its number Low (docs/03-roadmap-appendix/phase2.md §6.1). Both are in the
 * key-value store; one that does not answer leaves the reason out rather than failing the chat. The
 * chat is read in its customer's scope (`customerScope()`), as their page is.
 */
export async function readThreadView(
  principal: Principal,
  requestId: string,
  input: ReadThreadInput,
  keyValue: KeyValue,
): Promise<ThreadViewDto> {
  const { view, number } = await executeQuery(
    principal,
    { ...customerScope(principal, input.entityId), requestId },
    async (context) => {
      const read = await readWhatsAppThread(context, input);
      const number = read.messages.some(waits)
        ? await activeWhatsAppNumber(context, read.thread.entityId)
        : null;
      return { view: read, number };
    },
    { name: 'loadThread' },
  );
  const waiting = view.messages.filter(waits);
  if (waiting.length === 0) return view;
  try {
    const held = new Set<string>();
    for (const { id } of waiting) if (await wasHeld(keyValue, id)) held.add(id);
    return {
      ...view,
      messages: view.messages.map((m) => (held.has(m.id) ? { ...m, isHeld: true } : m)),
      offersHeld: await qualityIsLow(keyValue, number),
    };
  } catch (error) {
    logger.log('warn', 'messaging.store_unavailable', { requestId, error });
    return view;
  }
}
