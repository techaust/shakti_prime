import { z } from 'zod';
import { DocumentRequirementKeySchema } from './documents/index';
import { EntityIdSchema, IdSchema } from './ids';

/**
 * What a paper would print without, asked before it is made, so nobody sends an unfinished paper
 * unknowingly. It never stops the paper: the person decides.
 */
export const PaperGapsInput = z.discriminatedUnion('paper', [
  z.object({ paper: z.enum(['quote', 'proforma']), entityId: EntityIdSchema }).strict(),
  z
    .object({ paper: z.literal('handover_kit'), entityId: EntityIdSchema, projectId: IdSchema })
    .strict(),
  z
    .object({ paper: z.literal('discom_pack'), entityId: EntityIdSchema, gateId: IdSchema })
    .strict(),
]);
export type PaperGapsInput = z.input<typeof PaperGapsInput>;

/** Where a missing detail is recorded: the screen its sentence names. */
export const PAPER_GAP_PLACES = [
  'company',
  'customer',
  'connection',
  'order',
  'item',
  'handover',
  'sizing',
  'documents',
] as const;
export const PaperGapPlaceSchema = z.enum(PAPER_GAP_PLACES);
export type PaperGapPlace = z.infer<typeof PaperGapPlaceSchema>;

/** The missing details by where they are recorded, each named in the reader's words. */
export const PaperGapsDto = z
  .object({
    gaps: z.array(
      z.object({ place: PaperGapPlaceSchema, names: z.array(z.string()).min(1) }).strict(),
    ),
  })
  .strict();
export type PaperGapsDto = z.infer<typeof PaperGapsDto>;

/** The details of a company its papers print, each named when its record lacks it. */
export const COMPANY_PAPER_DETAILS = ['address', 'gstin', 'bank'] as const;
export type CompanyPaperDetail = (typeof COMPANY_PAPER_DETAILS)[number];

/** What a project's handover kit would lack (`app.handover_kit_gaps()`). */
export const HandoverKitGapsSchema = z
  .object({
    /** The handover dates the warranties, once: after it a date cannot be recorded any more. */
    handedOver: z.boolean(),
    /** The products whose warranty would print no dates. */
    warranties: z.array(z.string()),
    certificates: z.array(DocumentRequirementKeySchema),
  })
  .strict();
export type HandoverKitGaps = z.infer<typeof HandoverKitGapsSchema>;
