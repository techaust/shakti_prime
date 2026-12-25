import { z } from 'zod';
import { EntityIdSchema, IdSchema } from '../../ids';

// VC1, on the page of Talk to Shakti: what a request a person confirmed made or changed, so its
// card can link to it. A read of its own, beside the card's (`VoiceCommandDto`).

/** `listVoiceCommandLinks`: the requests to link, the caller's own confirmed ones answered. */
export const ListVoiceCommandLinksInput = z
  .object({ commandIds: z.array(IdSchema).min(1).max(20) })
  .strict();
export type ListVoiceCommandLinksInput = z.infer<typeof ListVoiceCommandLinksInput>;

export const VoiceCommandLinkDto = z
  .object({
    commandId: IdSchema,
    entityId: EntityIdSchema,
    opportunityId: IdSchema,
    /** The lead's customer, whose page shows the lead; null when the caller no longer reads it. */
    accountId: IdSchema.nullable(),
    /** The task or callback it made; null when it gave the lead to a person. */
    taskId: IdSchema.nullable(),
  })
  .strict();
export type VoiceCommandLinkDto = z.infer<typeof VoiceCommandLinkDto>;
