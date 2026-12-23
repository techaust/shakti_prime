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
import { createTranslator } from 'next-intl';
import en from '../../../messages/en.json';
import { logger } from '../../log';
import { HIDDEN_AMOUNT_MARK } from '../contract-values';

/** An offer that has not gone. */
const waits = (m: WhatsAppMessageDto): boolean => m.isOffer && m.status === 'queued';

/** A message with the catalogue's words where the query left an amount out for this reader. */
function sayAmounts(message: WhatsAppMessageDto): WhatsAppMessageDto {
  const t = createTranslator({ locale: 'en', messages: en, namespace: 'messaging.thread' });
  const said = (text: string) => text.replaceAll(HIDDEN_AMOUNT_MARK, t('anAmount'));
  return {
    ...message,
    templateParams: message.templateParams?.map(said) ?? null,
    body: message.body === null ? null : said(message.body),
  };
}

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
  const { view: read, number } = await executeQuery(
    principal,
    { ...customerScope(principal, input.entityId), requestId },
    async (context) => {
      const view = await readWhatsAppThread(context, input);
      const number = view.messages.some(waits)
        ? await activeWhatsAppNumber(context, view.thread.entityId)
        : null;
      return { view, number };
    },
    { name: 'loadThread' },
  );
  const view = { ...read, messages: read.messages.map(sayAmounts) };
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
