import { z } from 'zod';
import {
  CommissionBasisSchema,
  CommissionTriggerSchema,
  DispositionCodeSchema,
  DispositionNextActionSchema,
  ReferralCodeSchema,
  ScoreFactorSchema,
  SystemSizeUnitSchema,
} from '../../crm/config';
import { SegmentSchema, StageExitFieldSchema, StageKindSchema } from '../../crm/enums';
import { EntityIdSchema, IdSchema } from '../../ids';
import { PhoneInputSchema } from '../../crm/phone';

/**
 * The CRM set-up an Executive changes without code (docs/03-roadmap-appendix/phase1.md §6.6): pipelines and
 * their stages, the call outcomes, the lead score rules, referral partners and their commission
 * rules. Every command here but `crm.lead.rescore` and `crm.referral_partner.set` needs
 * `crm.config.write:all`.
 */

const Name = z.string().trim().min(2).max(60);

/** `lock_hours`: 1 hour to 30 days (CALL-4). */
export const LockHoursSchema = z.number().int().min(1).max(720);
/** `first_contact_sla_minutes`: 1 minute to 7 days; null sets no limit. */
export const FirstContactSlaSchema = z.number().int().min(1).max(10_080);

// --- Pipelines and stages ---------------------------------------------------------------------

export const UpdatePipelineInput = z
  .object({
    pipelineId: IdSchema,
    name: Name.optional(),
    lockHours: LockHoursSchema.optional(),
    firstContactSlaMinutes: FirstContactSlaSchema.nullable().optional(),
  })
  .strict()
  .refine(
    (v) =>
      v.name !== undefined || v.lockHours !== undefined || v.firstContactSlaMinutes !== undefined,
    { error: 'nothing to change', path: ['name'] },
  );
export type UpdatePipelineInput = z.infer<typeof UpdatePipelineInput>;

export const PipelineSettingsDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema.nullable(),
    key: z.string(),
    name: z.string(),
    segment: SegmentSchema,
    lockHours: z.number().int(),
    firstContactSlaMinutes: z.number().int().nullable(),
    updatedAt: z.iso.datetime(),
  })
  .strict();
export type PipelineSettingsDto = z.infer<typeof PipelineSettingsDto>;

const RequiredFields = z
  .array(StageExitFieldSchema)
  .max(10)
  .refine((v) => new Set(v).size === v.length, { error: 'each detail once' });

export const StageSettingsDto = z
  .object({
    id: IdSchema,
    pipelineId: IdSchema,
    key: z.string(),
    name: z.string(),
    position: z.number().int(),
    kind: StageKindSchema,
    requiredFields: z.array(StageExitFieldSchema),
    archived: z.boolean(),
  })
  .strict();
export type StageSettingsDto = z.infer<typeof StageSettingsDto>;

/** A stage is added as the last open stage of its pipeline, before Won and Lost. */
export const CreateStageInput = z.object({ pipelineId: IdSchema, name: Name }).strict();
export type CreateStageInput = z.infer<typeof CreateStageInput>;

export const UpdateStageInput = z
  .object({
    stageId: IdSchema,
    name: Name.optional(),
    /** The details a lead must have before it leaves the stage; open stages only. */
    requiredFields: RequiredFields.optional(),
  })
  .strict()
  .refine((v) => v.name !== undefined || v.requiredFields !== undefined, {
    error: 'nothing to change',
    path: ['name'],
  });
export type UpdateStageInput = z.infer<typeof UpdateStageInput>;

/** The pipeline's open stages in their new order: every one, each once. */
export const ReorderStagesInput = z
  .object({
    pipelineId: IdSchema,
    stageIds: z
      .array(IdSchema)
      .min(1)
      .max(30)
      .refine((v) => new Set(v).size === v.length, { error: 'each stage once' }),
  })
  .strict();
export type ReorderStagesInput = z.infer<typeof ReorderStagesInput>;

export const StageSettingsListDto = z
  .object({ pipelineId: IdSchema, stages: z.array(StageSettingsDto) })
  .strict();
export type StageSettingsListDto = z.infer<typeof StageSettingsListDto>;

export const ArchiveStageInput = z.object({ stageId: IdSchema }).strict();
export type ArchiveStageInput = z.infer<typeof ArchiveStageInput>;

/** Rows of a pipeline's form at most: its live stages, the new ones and the ones being removed. */
export const PIPELINE_FORM_ROWS_MAX = 60;

/**
 * One stage of a pipeline's form: kept (or new, with no id yet) as the person left it, or marked as
 * removed, which changes nothing else of it.
 */
export const SavedStageInput = z.discriminatedUnion('removed', [
  z
    .object({
      removed: z.literal(false),
      id: IdSchema.nullable(),
      name: Name,
      /** The details a lead must have before it leaves the stage; none for Won and Lost. */
      requiredFields: RequiredFields,
    })
    .strict(),
  z.object({ removed: z.literal(true), id: IdSchema }).strict(),
]);
export type SavedStageInput = z.infer<typeof SavedStageInput>;

/** What a pipeline's form showed when it was opened, as `PipelineSettingsViewDto` gave it. */
const OpenedPipeline = z
  .object({
    name: z.string().max(200),
    lockHours: z.number().int(),
    firstContactSlaMinutes: z.number().int().nullable(),
    stages: z
      .array(
        z
          .object({
            id: IdSchema,
            name: z.string().max(200),
            requiredFields: z.array(StageExitFieldSchema).max(20),
          })
          .strict(),
      )
      .max(PIPELINE_FORM_ROWS_MAX),
  })
  .strict();

/**
 * `crm.pipeline.save`: a pipeline and all its stages as the person left the form, saved at once.
 * `stages` holds every stage of `opened` once, in the order of the form: the open stages, the new
 * and the removed ones among them, then Won and Lost. `opened` is what the person was looking at,
 * so a pipeline somebody else changed meanwhile is refused and never overwritten.
 */
export const SavePipelineInput = z
  .object({
    pipelineId: IdSchema,
    opened: OpenedPipeline,
    name: Name,
    lockHours: LockHoursSchema,
    firstContactSlaMinutes: FirstContactSlaSchema.nullable(),
    stages: z
      .array(SavedStageInput)
      .min(1)
      .max(PIPELINE_FORM_ROWS_MAX)
      .refine(
        (v) => {
          const ids = v.flatMap((s) => (s.id === null ? [] : [s.id]));
          return new Set(ids).size === ids.length;
        },
        { error: 'each stage once' },
      ),
  })
  .strict();
export type SavePipelineInput = z.infer<typeof SavePipelineInput>;

// --- Call outcomes ----------------------------------------------------------------------------

/** A scope of set-up rows: the group (`entityId` null) or one company, one segment or all. */
const ScopeFields = {
  entityId: EntityIdSchema.nullable(),
  segment: SegmentSchema.nullable(),
};

export const DispositionInput = z
  .object({
    key: z.number().int().min(1).max(9),
    /** Kept from the row it replaces; a new outcome takes one made from its label. */
    code: DispositionCodeSchema.optional(),
    label: z.string().trim().min(2).max(40),
    nextAction: DispositionNextActionSchema,
  })
  .strict();
export type DispositionInput = z.infer<typeof DispositionInput>;

/** The rows of a list as its form showed them when it was opened, in their order. */
const OpenedRows = (max: number) =>
  z
    .array(IdSchema)
    .max(max)
    .refine((v) => new Set(v).size === v.length, { error: 'each row once' });

/**
 * `crm.disposition.set`: the scope's list, replaced as a set. An empty list clears the scope.
 * `opened` is the list the person was looking at (none where the scope had none), so one that
 * somebody else changed meanwhile is refused and never overwritten.
 */
export const SetDispositionsInput = z
  .object({
    ...ScopeFields,
    opened: OpenedRows(9),
    dispositions: z
      .array(DispositionInput)
      .max(9)
      .refine((v) => new Set(v.map((d) => d.key)).size === v.length, {
        error: 'each number key once',
      })
      .refine((v) => new Set(v.map((d) => d.label.toLowerCase())).size === v.length, {
        error: 'each outcome once',
      }),
  })
  .strict();
export type SetDispositionsInput = z.infer<typeof SetDispositionsInput>;

export const DispositionDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema.nullable(),
    segment: SegmentSchema.nullable(),
    key: z.number().int(),
    code: z.string(),
    label: z.string(),
    nextAction: DispositionNextActionSchema,
  })
  .strict();
export type DispositionDto = z.infer<typeof DispositionDto>;

export const DispositionListDto = z
  .object({ ...ScopeFields, dispositions: z.array(DispositionDto) })
  .strict();
export type DispositionListDto = z.infer<typeof DispositionListDto>;

// --- Lead scoring -----------------------------------------------------------------------------

const Points = z
  .number()
  .int()
  .min(-50)
  .max(50)
  .refine((v) => v !== 0, { error: 'a rule adds or takes away points' });

const between = (min: number | undefined, max: number | undefined) =>
  (min !== undefined || max !== undefined) &&
  (min === undefined || max === undefined || min <= max);

/** What each factor matches, as `lead_score_rules.match_json` stores it. */
export const ScoreMatchSchemas = {
  source: z
    .object({ sourceCodes: z.array(z.string().trim().min(1).max(40)).min(1).max(20) })
    .strict(),
  segment: z.object({ segments: z.array(SegmentSchema).min(1).max(4) }).strict(),
  district: z
    .object({ districts: z.array(z.string().trim().min(2).max(60)).min(1).max(50) })
    .strict(),
  system_size: z
    .object({
      unit: SystemSizeUnitSchema,
      min: z.number().min(0).max(10_000).optional(),
      max: z.number().min(0).max(10_000).optional(),
    })
    .strict()
    .refine((v) => between(v.min, v.max), { error: 'a size range', path: ['min'] }),
  age_days: z
    .object({
      minDays: z.number().int().min(0).max(3650).optional(),
      maxDays: z.number().int().min(0).max(3650).optional(),
    })
    .strict()
    .refine((v) => between(v.minDays, v.maxDays), { error: 'an age range', path: ['minDays'] }),
} as const satisfies Record<z.infer<typeof ScoreFactorSchema>, z.ZodType>;

export const ScoreRuleInput = z.discriminatedUnion('factor', [
  z
    .object({ factor: z.literal('source'), match: ScoreMatchSchemas.source, points: Points })
    .strict(),
  z
    .object({ factor: z.literal('segment'), match: ScoreMatchSchemas.segment, points: Points })
    .strict(),
  z
    .object({ factor: z.literal('district'), match: ScoreMatchSchemas.district, points: Points })
    .strict(),
  z
    .object({
      factor: z.literal('system_size'),
      match: ScoreMatchSchemas.system_size,
      points: Points,
    })
    .strict(),
  z
    .object({ factor: z.literal('age_days'), match: ScoreMatchSchemas.age_days, points: Points })
    .strict(),
]);
export type ScoreRuleInput = z.infer<typeof ScoreRuleInput>;

/**
 * `crm.score_rule.set`: the scope's rules, replaced as a set; the scope's open leads rescored.
 * `opened` holds the rules the person was looking at, as in `SetDispositionsInput`.
 */
export const SetScoreRulesInput = z
  .object({ ...ScopeFields, opened: OpenedRows(50), rules: z.array(ScoreRuleInput).max(50) })
  .strict();
export type SetScoreRulesInput = z.infer<typeof SetScoreRulesInput>;

export const ScoreRuleDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema.nullable(),
    segment: SegmentSchema.nullable(),
    factor: ScoreFactorSchema,
    match: z.record(z.string(), z.unknown()),
    points: z.number().int(),
  })
  .strict();
export type ScoreRuleDto = z.infer<typeof ScoreRuleDto>;

export const ScoreRuleListDto = z
  .object({
    ...ScopeFields,
    rules: z.array(ScoreRuleDto),
    /** How many open leads the new rules rescored. */
    rescored: z.number().int(),
  })
  .strict();
export type ScoreRuleListDto = z.infer<typeof ScoreRuleListDto>;

/** One reason in a lead's score: the factor, its points and the catalogue key naming it. */
export const ScoreReasonSchema = z
  .object({
    factor: ScoreFactorSchema,
    points: z.number().int(),
    labelKey: z.string().max(80),
  })
  .strict();
export type ScoreReason = z.infer<typeof ScoreReasonSchema>;

export const RescoreLeadInput = z
  .object({ entityId: EntityIdSchema, opportunityId: IdSchema })
  .strict();
export type RescoreLeadInput = z.infer<typeof RescoreLeadInput>;

/**
 * `crm.lead.score_refresh`: the next batch of a company's open and nurture leads, in id order after
 * `afterId` (null to start), scored again with the rules that apply to them now. The nightly
 * rescoring worker runs it, so a score follows the age of a lead and the details it gained since.
 */
export const RefreshLeadScoresInput = z
  .object({ entityId: EntityIdSchema, afterId: IdSchema.nullable() })
  .strict();
export type RefreshLeadScoresInput = z.infer<typeof RefreshLeadScoresInput>;

/** How many leads of the batch changed, and where the next batch starts (null when done). */
export const LeadScoreRefreshDto = z
  .object({
    entityId: EntityIdSchema,
    rescored: z.number().int().min(0),
    nextAfterId: IdSchema.nullable(),
  })
  .strict();
export type LeadScoreRefreshDto = z.infer<typeof LeadScoreRefreshDto>;

export const LeadScoreDto = z
  .object({
    opportunityId: IdSchema,
    score: z.number().int().min(0).max(100),
    reasons: z.array(ScoreReasonSchema),
    scoreChangedAt: z.iso.datetime().nullable(),
  })
  .strict();
export type LeadScoreDto = z.infer<typeof LeadScoreDto>;

// --- Referral partners and commission ---------------------------------------------------------

/**
 * `crm.referral_partner.set`: gives a referral-partner customer its code, or changes it. `opened`
 * is the code the person was looking at, null where the partner had none, so a code that somebody
 * else stopped or changed meanwhile is never put back.
 */
export const SetReferralPartnerInput = z
  .object({
    accountId: IdSchema,
    opened: z
      .object({ code: z.string().max(40), isActive: z.boolean() })
      .strict()
      .nullable(),
    code: ReferralCodeSchema,
    isActive: z.boolean(),
  })
  .strict();
export type SetReferralPartnerInput = z.infer<typeof SetReferralPartnerInput>;

/**
 * `crm.referral_partner.create` (owner, 05-10-2026): a referral partner made from Settings ›
 * Pipelines as a customer of the type Referral partner with no lead, known to one company, with its
 * person and phone, a business name when it has one, and its code when one is given at once.
 */
export const CreateReferralPartnerInput = z
  .object({
    entityId: EntityIdSchema,
    name: z.string().trim().min(2).max(120),
    phone: PhoneInputSchema,
    businessName: z.string().trim().min(2).max(120).optional(),
    code: ReferralCodeSchema.optional(),
  })
  .strict();
export type CreateReferralPartnerInput = z.infer<typeof CreateReferralPartnerInput>;

export const ReferralPartnerDto = z
  .object({ accountId: IdSchema, code: z.string(), isActive: z.boolean() })
  .strict();
export type ReferralPartnerDto = z.infer<typeof ReferralPartnerDto>;

/** A money or percentage value with at most two decimals, as `numeric(14,2)` stores it. */
const Amount = z
  .string()
  .trim()
  .regex(/^\d{1,12}(\.\d{1,2})?$/)
  .refine((v) => Number(v) > 0, { error: 'more than zero' });

const EffectiveDate = z.iso.date();

/** The last day a rule counts, itself included. A day must follow it, so the last of all is out. */
const LastDay = EffectiveDate.refine((v) => v < '9999-12-31', { error: 'a day must follow it' });

/**
 * The rule that counts for the partner until another is set, as the page showed it to whoever sets
 * a new one: the live rule with no end. Null when the page showed none.
 */
export const OpenCommissionRuleAsRead = z.object({
  openRule: z
    .object({
      basis: CommissionBasisSchema,
      amount: z.string(),
      effectiveFrom: z.string(),
    })
    .nullable(),
});
export type OpenCommissionRuleAsRead = z.infer<typeof OpenCommissionRuleAsRead>;

/**
 * `crm.commission_rule.set` (workshop CRM-5): a partner's rule, or the group default when
 * `partnerId` is null, from a date, to its last day or until another rule starts. The rule that was
 * open-ended until then counts for the last time on the day before; an overlap with any other
 * period is refused, so no day has two rules.
 */
export const SetCommissionRuleInput = z
  .object({
    partnerId: IdSchema.nullable(),
    basis: CommissionBasisSchema,
    amount: Amount,
    effectiveFrom: EffectiveDate,
    lastDay: LastDay.optional(),
    seen: OpenCommissionRuleAsRead.strict().optional(),
  })
  .strict()
  .refine((v) => v.basis !== 'percent' || Number(v.amount) <= 100, {
    error: 'a percentage is at most 100',
    path: ['amount'],
  })
  .refine((v) => v.lastDay === undefined || v.lastDay >= v.effectiveFrom, {
    error: 'the last day must not be before the start',
    path: ['lastDay'],
  });
export type SetCommissionRuleInput = z.infer<typeof SetCommissionRuleInput>;

export const CommissionRuleDto = z
  .object({
    id: IdSchema,
    partnerId: IdSchema.nullable(),
    basis: CommissionBasisSchema,
    amount: z.string(),
    trigger: CommissionTriggerSchema,
    effectiveFrom: z.string(),
    /** The last day it counts, itself included; null until another rule starts. */
    lastDay: z.string().nullable(),
  })
  .strict();
export type CommissionRuleDto = z.infer<typeof CommissionRuleDto>;

/**
 * A commission rule as the settings page lists it, with its partner's name: null for the default
 * (`partnerId` null) and for a partner whose customer the reader cannot see.
 */
export const CommissionRuleRowDto = CommissionRuleDto.extend({
  partnerName: z.string().nullable(),
}).strict();
export type CommissionRuleRowDto = z.infer<typeof CommissionRuleRowDto>;

/** How many referral partners one page of the settings page lists. */
export const REFERRAL_PARTNER_PAGE_SIZE = 50;

/** Where the next page of referral partners starts: after this name and id. */
export const ReferralPartnerCursor = z.object({ name: z.string(), id: IdSchema }).strict();
export type ReferralPartnerCursor = z.infer<typeof ReferralPartnerCursor>;

/** The settings page's list of referral partners, by name, a page at a time. */
export const ListReferralPartnersInput = z
  .object({ cursor: ReferralPartnerCursor.nullable() })
  .strict();
export type ListReferralPartnersInput = z.infer<typeof ListReferralPartnersInput>;

/**
 * A customer of type `referral_partner` the request's companies know, with its code; `code` is
 * null until an Executive gives it one, and `isActive` false then.
 */
export const ReferralPartnerRowDto = z
  .object({
    accountId: IdSchema,
    name: z.string(),
    code: z.string().nullable(),
    isActive: z.boolean(),
  })
  .strict();
export type ReferralPartnerRowDto = z.infer<typeof ReferralPartnerRowDto>;

export const ReferralPartnerPageDto = z
  .object({
    partners: z.array(ReferralPartnerRowDto),
    nextCursor: ReferralPartnerCursor.nullable(),
  })
  .strict();
export type ReferralPartnerPageDto = z.infer<typeof ReferralPartnerPageDto>;

// --- Reads of the pipelines settings page ------------------------------------------------------

/** A pipeline as the settings page edits it, with its live stages in order. */
export const PipelineSettingsViewDto = z
  .object({ pipeline: PipelineSettingsDto, stages: z.array(StageSettingsDto) })
  .strict();
export type PipelineSettingsViewDto = z.infer<typeof PipelineSettingsViewDto>;

/** One scope of call outcomes or score rules, as the settings page reads it. */
export const ConfigScopeInput = z.object(ScopeFields).strict();
export type ConfigScopeInput = z.infer<typeof ConfigScopeInput>;
