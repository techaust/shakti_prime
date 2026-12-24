import {
  DOCUMENT_REQUIREMENT_KEYS,
  DocumentRequirementKeySchema,
  IdSchema,
  type DeliveredEvent,
  type DocumentRequirementKey,
} from '@shakti/contracts';
import {
  deliverDocumentRequest,
  executeCommand,
  executeQuery,
  getStoredFile,
  takeInWhatsAppDocument,
} from '@shakti/domain';
import { createTranslator } from 'next-intl';
import en from '../../../messages/en.json';
import { hostedRuntime } from '../../auth/deps';
import { requireFileStore } from '../../files/uploads';
import { aiProvider } from '../../integrations/ai';
import { logger } from '../../log';
import type { EventHandlerContext } from '../events/registry';
import { noteRefusals } from '../files/refusals';
import { renderMaskedPages } from '../files/pdf-pages';

/*
 * J7 document collection on WhatsApp (docs/03-roadmap-appendix/phase4.md §7.5): the platform's
 * side, as `system:workers` of the event's company. Each handler is safe to deliver again.
 */

/** The catalogue's words for a customer, never a person's: one name for each paper asked for. */
export function documentsAskedWords(keys: readonly DocumentRequirementKey[]): string {
  const t = createTranslator({
    locale: 'en',
    messages: en,
    namespace: 'whatsappAnswers.documentsRequested',
  });
  const known = keys.filter((key) =>
    (DOCUMENT_REQUIREMENT_KEYS as readonly string[]).includes(key),
  );
  return known.map((key) => t(key)).join(', ');
}

/**
 * `documents.request.created`: the company's `documents_requested` template queued once on the
 * customer's chat, with the list in the catalogue's words (`documents.request.deliver`).
 */
export async function handleDocumentRequestCreated(
  event: DeliveredEvent,
  ctx: EventHandlerContext,
): Promise<void> {
  const requirementKeys = DocumentRequirementKeySchema.array()
    .min(1)
    .parse((event.payload as Record<string, unknown>).requirementKeys);
  const delivered = await executeCommand(
    ctx.principal,
    { entityIds: [event.entityId], requestId: ctx.requestId },
    deliverDocumentRequest,
    {
      entityId: event.entityId,
      requestId: event.aggregateId,
      documents: documentsAskedWords(requirementKeys),
    },
  );
  logger.log('info', 'documents.request_delivered', {
    requestId: ctx.requestId,
    documentRequestId: event.aggregateId,
    outcome: delivered.outcome,
  });
}

/**
 * `messaging.media.checked`: a customer's WhatsApp file that passed its checks, taken in when its
 * chat's customer has an open ask, its masked copy kept and classified, then filed or left for a
 * person (`takeInWhatsAppDocument`).
 */
export async function handleWhatsAppMediaChecked(
  event: DeliveredEvent,
  ctx: EventHandlerContext,
): Promise<void> {
  await takeInWhatsAppDocument(event.entityId, event.aggregateId, {
    principal: ctx.principal,
    // No store on a hosted runtime without S3: `integration_unavailable`, delivered again.
    store: requireFileStore(),
    provider: aiProvider(),
    pdfPages: renderMaskedPages,
    requestId: ctx.requestId,
    hosted: hostedRuntime(),
    logger,
  });
}

/**
 * `documents.intake.rejected`: the masked copy of a rejected document, already marked removed, has
 * its bytes deleted from the store, every version of them; a repeat deletes nothing more.
 */
export async function handleDocumentIntakeRejected(
  event: DeliveredEvent,
  ctx: EventHandlerContext,
): Promise<void> {
  const maskedFileId = IdSchema.nullable().parse(
    (event.payload as Record<string, unknown>).maskedFileId ?? null,
  );
  if (maskedFileId === null) return;
  const file = await executeQuery(
    ctx.principal,
    { entityIds: [event.entityId], requestId: ctx.requestId },
    (q) => getStoredFile(q, maskedFileId),
    { name: 'documents.intake.rejected_copy' },
  );
  if (file === undefined || file.deletedAt === null) return;
  const store = requireFileStore();
  if (store.bucket !== file.bucket) return;
  try {
    await store.delete(file.key);
  } catch (error) {
    // Tried again with this event, and every hour by the files sweep once no delivery is left.
    await noteRefusals(event.entityId, [file.id], { requestId: ctx.requestId, logger });
    throw error;
  }
}
