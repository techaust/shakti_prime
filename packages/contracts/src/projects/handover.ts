import { z } from 'zod';
import { ItemUnitSchema } from '../catalogue/enums';
import { EntityIdSchema, IdSchema } from '../ids';
import { FileKeySchema } from '../commands/files/uploads';
import { ProjectFlowSchema } from './enums';
import { WhatsAppMessageStatusSchema, WHATSAPP_MILESTONE_RECORDS } from '../whatsapp';

/*
 * J11 Handover, warranty and the CMC register (docs/03-roadmap-appendix/phase4.md §9.1, PRD PRJ-06
 * and PRJ-07): a project's handover, recorded once when its last step is done (a standard
 * project's completion; a PM Surya Ghar project's net meter approval), with each installed
 * serial's warranty dates, the handover kit the render worker prints, and, for PM Surya Ghar, the
 * CMC register's terms with their yearly reminder to the General Manager.
 */

/**
 * `project_handovers.warranty_basis`: what an installed serial's warranty starts from, the
 * workshop's default in force when the handover was recorded (`handover`, or `delivery` to keep
 * the dates D2 set when the serial was delivered).
 */
export const HANDOVER_WARRANTY_BASES = ['handover', 'delivery'] as const;
export const HandoverWarrantyBasisSchema = z.enum(HANDOVER_WARRANTY_BASES);
export type HandoverWarrantyBasis = z.infer<typeof HandoverWarrantyBasisSchema>;

/**
 * `cmc_register.state`, the `cmc` machine: `active` while the term runs, `due` within the
 * reminder days of its end, `expired` once it ended with no renewal, `renewed` when a later term
 * follows it.
 */
export const CMC_STATES = ['active', 'due', 'expired', 'renewed'] as const;
export const CmcStateSchema = z.enum(CMC_STATES);
export type CmcState = z.infer<typeof CmcStateSchema>;

/** The states of a term still running, one per project at most. */
export const CMC_LIVE_STATES = ['active', 'due'] as const satisfies readonly CmcState[];

/** The years a renewal may run, as a person gives them. */
export const CMC_RENEW_YEARS_MIN = 1;
export const CMC_RENEW_YEARS_MAX = 5;

/** A calendar day, `YYYY-MM-DD`, in India. */
const Day = z.iso.date();

/** A project's handover as the definer records it (`app.record_project_handover()`). */
export const HandoverRecordedSchema = z
  .object({
    handoverId: IdSchema,
    entityId: EntityIdSchema,
    projectId: IdSchema,
    accountId: IdSchema,
    handedOverAt: z.string(),
    warrantyBasis: HandoverWarrantyBasisSchema,
    serialsRegistered: z.number().int().min(0),
    cmcId: IdSchema.nullable(),
  })
  .strict();
export type HandoverRecorded = z.infer<typeof HandoverRecordedSchema>;

/**
 * `projects.handover.kit.prepare`: a person asks for the project's kit to be printed again (a
 * failed render, or a certificate filed late). It never sends the kit on WhatsApp again.
 */
export const PrepareHandoverKitInput = z
  .object({ entityId: EntityIdSchema, projectId: IdSchema })
  .strict();
export type PrepareHandoverKitInput = z.input<typeof PrepareHandoverKitInput>;

export const HandoverKitRequestDto = z
  .object({ handoverId: IdSchema, projectId: IdSchema, kitRequestedAt: z.string() })
  .strict();
export type HandoverKitRequestDto = z.infer<typeof HandoverKitRequestDto>;

/** `projects.handover.kit.attach` (the render worker): the kit's PDF, on its handover. */
export const AttachHandoverKitInput = z
  .object({ entityId: EntityIdSchema, handoverId: IdSchema, fileId: IdSchema })
  .strict();
export type AttachHandoverKitInput = z.input<typeof AttachHandoverKitInput>;

export const HandoverKitDto = z
  .object({ handoverId: IdSchema, projectId: IdSchema, kitFileId: IdSchema, changed: z.boolean() })
  .strict();
export type HandoverKitDto = z.infer<typeof HandoverKitDto>;

/** A CMC term as the register keeps it. */
export const CmcDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    projectId: IdSchema,
    startsOn: Day,
    endsOn: Day,
    termYears: z.number().int().min(1).max(10),
    state: CmcStateSchema,
    stateChangedAt: z.string(),
    renewedFromId: IdSchema.nullable(),
    remindedYear: z.number().int().min(0).max(10),
  })
  .strict();
export type CmcDto = z.infer<typeof CmcDto>;

/**
 * `projects.cmc.renew`: a person renews a CMC that is due or has expired, for 1 to 5 years. The
 * next term starts the day after the old end when due, or on the renewal day when expired. No
 * price is recorded: a CMC's value is a sales matter.
 */
export const RenewCmcInput = z
  .object({
    entityId: EntityIdSchema,
    cmcId: IdSchema,
    years: z.number().int().min(CMC_RENEW_YEARS_MIN).max(CMC_RENEW_YEARS_MAX),
  })
  .strict();
export type RenewCmcInput = z.input<typeof RenewCmcInput>;

export const CmcRenewedDto = z.object({ renewed: CmcDto, next: CmcDto }).strict();
export type CmcRenewedDto = z.infer<typeof CmcRenewedDto>;

/**
 * `projects.cmc.remind` (the platform's daily run): a company's live CMC terms, one batch after
 * another in the order of their ids, after `after`.
 */
export const RemindCmcInput = z
  .object({ entityId: EntityIdSchema, after: IdSchema.nullable() })
  .strict();
export type RemindCmcInput = z.input<typeof RemindCmcInput>;

export const CmcRemindersDto = z
  .object({
    /** Terms whose state moved (`fall_due`, `expire`). */
    moved: z.number().int().min(0),
    /** Reminders raised for the General Managers. */
    reminded: z.number().int().min(0),
    /** The last id of a full batch, for the next call; null when the company is done. */
    next: IdSchema.nullable(),
  })
  .strict();
export type CmcRemindersDto = z.infer<typeof CmcRemindersDto>;

/** One move or reminder of the daily run, as `app.cmc_reminders_run()` answers it. */
export const CmcRunRowSchema = z
  .object({
    cmcId: IdSchema,
    projectId: IdSchema,
    fromState: CmcStateSchema,
    toState: CmcStateSchema,
    /** The anniversary reminded (1 to the term's years), or null when none was due. */
    remindYear: z.number().int().min(1).max(10).nullable(),
    /** The reminder is the term's last: the contract ends. */
    last: z.boolean(),
  })
  .strict();
export type CmcRunRow = z.infer<typeof CmcRunRowSchema>;

/** The certificates a kit carries, by their document requirement key (J3). */
export const HANDOVER_KIT_CERTIFICATES = ['commissioning_report', 'net_meter_certificate'] as const;
export const HandoverKitCertificateSchema = z.enum(HANDOVER_KIT_CERTIFICATES);
export type HandoverKitCertificate = z.infer<typeof HandoverKitCertificateSchema>;

/** A stored image or PDF the kit draws a certificate from. */
const KitFile = z
  .object({
    id: IdSchema,
    key: FileKeySchema,
    contentType: z.string().min(1).max(100),
  })
  .strict();

/**
 * What the render worker prints in a handover kit (`app.handover_kit_for_print()`, read with
 * `files.process`): records only, and never a price, rate, cost or value, a phone number or an
 * identity digit.
 */
export const HandoverKitForPrintSchema = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    projectId: IdSchema,
    projectNo: z.string(),
    soNo: z.string(),
    flow: ProjectFlowSchema,
    handedOverAt: z.string(),
    customerName: z.string(),
    site: z
      .object({
        village: z.string().nullable(),
        district: z.string().nullable(),
        pin: z.string().nullable(),
        stateCode: z.string().nullable(),
      })
      .strict()
      .nullable(),
    cmc: z.object({ startsOn: Day, endsOn: Day }).strict().nullable(),
    serials: z.array(
      z
        .object({
          itemName: z.string(),
          serialNo: z.string(),
          startsOn: Day.nullable(),
          endsOn: Day.nullable(),
        })
        .strict(),
    ),
    items: z.array(z.object({ name: z.string(), qty: z.string(), unit: ItemUnitSchema }).strict()),
    certificates: z.array(
      z.object({ requirementKey: HandoverKitCertificateSchema, file: KitFile.nullable() }).strict(),
    ),
  })
  .strict();
export type HandoverKitForPrint = z.infer<typeof HandoverKitForPrintSchema>;

// --- The reads (point 9) -------------------------------------------------------------------------

/** One installed serial's warranty as the Handover tab shows it; null dates are not recorded yet. */
export const HandoverSerialDto = z
  .object({
    serialId: IdSchema,
    itemName: z.string(),
    serialNo: z.string(),
    startsOn: Day.nullable(),
    endsOn: Day.nullable(),
  })
  .strict();
export type HandoverSerialDto = z.infer<typeof HandoverSerialDto>;

/** The WhatsApp milestones of a handover, once per project. */
export const HANDOVER_MILESTONES = ['installed', 'handover_kit'] as const;
export const HandoverMilestoneSchema = z.enum(HANDOVER_MILESTONES);
export type HandoverMilestone = z.infer<typeof HandoverMilestoneSchema>;

/**
 * What came of one of the project's milestones: queued on the customer's chat (with the message's
 * status since) or held while its template waits for approval. A milestone never recorded (no
 * template mapped, no chat, no consent, the number stopped messages) has no line.
 */
export const ProjectMilestoneSendDto = z
  .object({
    milestone: HandoverMilestoneSchema,
    outcome: z.enum(WHATSAPP_MILESTONE_RECORDS),
    messageStatus: WhatsAppMessageStatusSchema.nullable(),
    recordedAt: z.iso.datetime(),
  })
  .strict();
export type ProjectMilestoneSendDto = z.infer<typeof ProjectMilestoneSendDto>;

/** The handover as recorded, with its kit's state. */
export const HandoverRecordDto = z
  .object({
    id: IdSchema,
    handedOverAt: z.iso.datetime(),
    warrantyBasis: HandoverWarrantyBasisSchema,
    serialsRegistered: z.number().int().min(0),
    kitRequestedAt: z.iso.datetime(),
    /** The kit's file once printed and ready; null while it is being prepared. */
    kitFileId: IdSchema.nullable(),
    kitReadyAt: z.iso.datetime().nullable(),
  })
  .strict();
export type HandoverRecordDto = z.infer<typeof HandoverRecordDto>;

/**
 * `getProjectHandover`: a project's Handover tab. `handover` is null before the handover (a
 * standard project's completion, a PM Surya Ghar project's net meter approval); the serials are the
 * project's installed serials, the sends its two milestones' outcomes, `cmc` its PM Surya Ghar
 * maintenance term (the live one, else the latest), null for a standard project.
 */
export const ProjectHandoverDto = z
  .object({
    projectId: IdSchema,
    entityId: EntityIdSchema,
    flow: ProjectFlowSchema,
    handover: HandoverRecordDto.nullable(),
    serials: z.array(HandoverSerialDto),
    sends: z.array(ProjectMilestoneSendDto),
    cmc: CmcDto.nullable(),
  })
  .strict();
export type ProjectHandoverDto = z.infer<typeof ProjectHandoverDto>;

/** The register's page size, and its largest. */
export const CMC_REGISTER_PAGE = 50;

/** `listCmcRegister`: a company's terms in one state, by end date, a page at a time. */
export const ListCmcRegisterInput = z
  .object({
    entityId: EntityIdSchema,
    state: CmcStateSchema,
    cursor: z.string().max(200).optional(),
    limit: z.number().int().min(1).max(CMC_REGISTER_PAGE).default(CMC_REGISTER_PAGE),
  })
  .strict();
export type ListCmcRegisterInput = z.input<typeof ListCmcRegisterInput>;

/** One line of the register. `nextReminderOn` is null when every year was reminded. */
export const CmcRegisterLineDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    projectId: IdSchema,
    projectNo: z.string(),
    customerName: z.string(),
    village: z.string().nullable(),
    startsOn: Day,
    endsOn: Day,
    termYears: z.number().int().min(1).max(10),
    state: CmcStateSchema,
    remindedYear: z.number().int().min(0).max(10),
    nextReminderOn: Day.nullable(),
  })
  .strict();
export type CmcRegisterLineDto = z.infer<typeof CmcRegisterLineDto>;

export const CmcRegisterPageDto = z
  .object({ items: z.array(CmcRegisterLineDto), nextCursor: z.string().nullable() })
  .strict();
export type CmcRegisterPageDto = z.infer<typeof CmcRegisterPageDto>;

/** `cmcRegisterCounts`: one company. */
export const CmcRegisterCountsInput = z.object({ entityId: EntityIdSchema }).strict();
export type CmcRegisterCountsInput = z.input<typeof CmcRegisterCountsInput>;

/** `cmcRegisterCounts`: a company's terms by state. */
export const CmcRegisterCountsDto = z
  .object({
    active: z.number().int().min(0),
    due: z.number().int().min(0),
    expired: z.number().int().min(0),
    renewed: z.number().int().min(0),
  })
  .strict();
export type CmcRegisterCountsDto = z.infer<typeof CmcRegisterCountsDto>;
