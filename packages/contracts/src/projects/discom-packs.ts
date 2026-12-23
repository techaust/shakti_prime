import { z } from 'zod';
import { ItemSpecsSchema } from '../catalogue/specs';
import { DocumentRequirementKeySchema } from '../documents/index';
import { EntityIdSchema, IdSchema } from '../ids';
import { SUBSIDY_GATE_KEYS, SubsidyGateKeySchema } from './subsidy';

/*
 * J10 DISCOM packs (docs/03-roadmap-appendix/phase4.md §8.3, PRD PRJ-03): the one PDF a PM Surya
 * Ghar gate goes to the DISCOM with (a cover and the single-line diagram, and on a gate after the
 * installation the earthing and the structural declarations), printed by the render worker from the project's records only. Each
 * request is a new pack; earlier ones stay. Nothing a pack prints is typed into a command: the
 * inputs are ids.
 */

/** `discom_packs.reason`: the gate sent, sent again after a return, or prepared by hand. */
export const DISCOM_PACK_REASONS = ['submitted', 'resubmitted', 'prepared'] as const;
export const DiscomPackReasonSchema = z.enum(DISCOM_PACK_REASONS);
export type DiscomPackReason = z.infer<typeof DiscomPackReasonSchema>;

/** `discom_packs.state`: being printed, or ready with its file. */
export const DISCOM_PACK_STATES = ['preparing', 'ready'] as const;
export const DiscomPackStateSchema = z.enum(DISCOM_PACK_STATES);
export type DiscomPackState = z.infer<typeof DiscomPackStateSchema>;

/**
 * `projects.subsidy.pack.prepare`: a pack of a gate at its project's stage, in any state of the
 * gate (before it is sent, after a render that failed, or after records were corrected). The
 * gate's id and nothing else.
 */
export const PrepareDiscomPackInput = z
  .object({ entityId: EntityIdSchema, gateId: IdSchema })
  .strict();
export type PrepareDiscomPackInput = z.input<typeof PrepareDiscomPackInput>;

/** `projects.subsidy.pack.attach` (the render worker): the pack's recorded PDF. */
export const AttachDiscomPackInput = z
  .object({ entityId: EntityIdSchema, packId: IdSchema, fileId: IdSchema })
  .strict();
export type AttachDiscomPackInput = z.input<typeof AttachDiscomPackInput>;

export const DiscomPackFileDto = z.object({ packId: IdSchema, fileId: IdSchema }).strict();
export type DiscomPackFileDto = z.infer<typeof DiscomPackFileDto>;

/** One pack as a gate card lists it. Strict. */
export const DiscomPackDto = z
  .object({
    id: IdSchema,
    gateId: IdSchema,
    gate: SubsidyGateKeySchema,
    reason: DiscomPackReasonSchema,
    state: DiscomPackStateSchema,
    requestedAt: z.iso.datetime(),
    /** The name of the person who asked for it. */
    requestedBy: z.string(),
    readyAt: z.iso.datetime().nullable(),
    /** The PDF, once ready; opened with `openFile`. */
    fileId: IdSchema.nullable(),
  })
  .strict();
export type DiscomPackDto = z.infer<typeof DiscomPackDto>;

/** The most packs a project's Subsidy tab lists for each gate, newest first. */
export const DISCOM_PACK_LIST_LIMIT = 100;

/** `projects.subsidy.packs`: a project's packs, every gate's, at most the limit of each. */
export const ListDiscomPacksInput = z
  .object({ entityId: EntityIdSchema, projectId: IdSchema })
  .strict();
export type ListDiscomPacksInput = z.input<typeof ListDiscomPacksInput>;

export const DiscomPackListDto = z
  .object({
    packs: z
      .array(DiscomPackDto)
      .max(DISCOM_PACK_LIST_LIMIT * SUBSIDY_GATE_KEYS.length)
      .refine(
        (packs) => {
          const perGate = new Map<string, number>();
          for (const p of packs) perGate.set(p.gateId, (perGate.get(p.gateId) ?? 0) + 1);
          return [...perGate.values()].every((n) => n <= DISCOM_PACK_LIST_LIMIT);
        },
        { error: 'at most the limit of packs for each gate' },
      ),
  })
  .strict();
export type DiscomPackListDto = z.infer<typeof DiscomPackListDto>;

/** The categories a pack prints, in its order. */
export const DISCOM_PACK_CATEGORIES = [
  'solar_module',
  'inverter',
  'structure',
  'cable',
  'battery',
] as const;
export const DiscomPackCategorySchema = z.enum(DISCOM_PACK_CATEGORIES);

/** A decimal as Postgres writes it, `12.50`. */
const Decimal = z.string().regex(/^-?\d+(\.\d+)?$/);

/**
 * What a pack prints (`app.discom_pack_for_print()`, the render worker's read): the records only.
 * No price, rate, cost or value, and no document's content, kind, number or digits: a document is
 * its requirement and when it was filed. Strict, so a field the definer adds is an error.
 */
export const DiscomPackForPrintSchema = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    projectId: IdSchema,
    projectNo: z.string(),
    gate: SubsidyGateKeySchema,
    reason: DiscomPackReasonSchema,
    requestedAt: z.string(),
    customerName: z.string(),
    site: z
      .object({
        address: z.string().nullable(),
        village: z.string().nullable(),
        tehsil: z.string().nullable(),
        district: z.string().nullable(),
        pin: z.string().nullable(),
        stateCode: z.string().nullable(),
        lat: Decimal.nullable(),
        lng: Decimal.nullable(),
      })
      .strict()
      .nullable(),
    connection: z
      .object({
        discom: z.string().nullable(),
        consumerNo: z.string().nullable(),
        portalApplicationNo: z.string().nullable(),
        sanctionedLoadKw: Decimal.nullable(),
        sanctionedLoadLocked: z.boolean(),
      })
      .strict(),
    lines: z.array(
      z
        .object({
          itemId: IdSchema,
          name: z.string(),
          sku: z.string(),
          category: DiscomPackCategorySchema,
          qty: Decimal,
          isDcr: z.boolean(),
          almmRef: z.string().nullable(),
          specs: ItemSpecsSchema,
        })
        .strict(),
    ),
    sizing: z
      .object({
        recommendedKwp: z.number().nullable(),
        moduleCount: z.number().int().nullable(),
      })
      .strict()
      .nullable(),
    delivered: z.boolean(),
    serials: z.array(
      z.object({ itemId: IdSchema, itemName: z.string(), serialNo: z.string() }).strict(),
    ),
    documents: z.array(
      z
        .object({
          requirementKey: DocumentRequirementKeySchema,
          mandatory: z.boolean(),
          filedAt: z.string().nullable(),
        })
        .strict(),
    ),
  })
  .strict();
export type DiscomPackForPrint = z.infer<typeof DiscomPackForPrintSchema>;

/** The records a pack is made of, before it is made (`app.discom_pack_preview()`). */
export const DiscomPackRecordsSchema = DiscomPackForPrintSchema.omit({
  id: true,
  reason: true,
  requestedAt: true,
});
export type DiscomPackRecords = z.infer<typeof DiscomPackRecordsSchema>;
