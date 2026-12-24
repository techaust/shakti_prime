import { z } from 'zod';
import { PhotoCaptureDto } from '../api/files';
import { PumpSizingInputs, RooftopSizingInputs } from '../commands/crm/sizing';
import { EntityIdSchema, IdSchema } from '../ids';
import type { ProjectSegment } from './enums';

/**
 * F3 site surveys, survey photos and the customer's signature at handover
 * (docs/03-roadmap-appendix/phase4.md §8.4, docs/runs/phase4/f3-field-jobs.md points 5 and 7).
 * A survey's answers are the sizing inputs of the project's kind, which the code already defines
 * (`PumpSizingInputs`, `RooftopSizingInputs`), each optional until it is submitted, with a free-text
 * `remarks`. The client's own survey list waits for its own slice (CL1).
 */

/** The kind of a survey's answers: a pump's for `farmer_pumps`, a rooftop's for the rest. */
export const SURVEY_KINDS = ['pump', 'rooftop'] as const;
export const SurveyKindSchema = z.enum(SURVEY_KINDS);
export type SurveyKind = z.infer<typeof SurveyKindSchema>;

/** The survey kind of a project's segment. */
export function surveyKindOf(segment: ProjectSegment): SurveyKind {
  return segment === 'farmer_pumps' ? 'pump' : 'rooftop';
}

/** `surveys.state`, as the `survey` machine moves it. */
export const SURVEY_STATES = ['open', 'submitted'] as const;
export const SurveyStateSchema = z.enum(SURVEY_STATES);
export type SurveyState = z.infer<typeof SurveyStateSchema>;

/** The longest remarks a survey takes. */
export const SURVEY_REMARKS_MAX = 1000;

const Remarks = z.string().trim().min(1).max(SURVEY_REMARKS_MAX);

/** A pump survey's answers so far: any of the pump's sizing inputs, and remarks. */
export const PumpSurveyAnswers = PumpSizingInputs.partial().extend({ remarks: Remarks.optional() });
/** A rooftop survey's answers so far. */
export const RooftopSurveyAnswers = RooftopSizingInputs.partial().extend({
  remarks: Remarks.optional(),
});

/** The fields of each kind that a submitted survey answers (remarks are never required). */
export const SURVEY_FIELDS = {
  pump: [
    'pumpType',
    'drive',
    'pipeMaterial',
    'staticLevelM',
    'drawdownM',
    'deliveryHeightM',
    'pipeLengthM',
    'pipeInnerDiameterMm',
    'flowLph',
  ],
  rooftop: ['monthlyUnitsKwh', 'roofAreaSqm', 'sanctionedLoadKw'],
} as const satisfies Record<SurveyKind, readonly string[]>;

/** Every field a survey of any kind names, remarks included: what `editedAt` may name. */
export const SURVEY_EDIT_FIELDS = [
  ...SURVEY_FIELDS.pump,
  ...SURVEY_FIELDS.rooftop,
  'remarks',
] as const;
export const SurveyFieldSchema = z.enum(SURVEY_EDIT_FIELDS);
export type SurveyField = z.infer<typeof SurveyFieldSchema>;

/** The answers of a survey of either kind; the command checks them against the project's kind. */
export const SurveyAnswersSchema = z.union([
  PumpSurveyAnswers.strict(),
  RooftopSurveyAnswers.strict(),
]);
export type SurveyAnswers = z.infer<typeof SurveyAnswersSchema>;

/** The strict answers schema of a kind. */
export function surveyAnswersOf(kind: SurveyKind) {
  return kind === 'pump' ? PumpSurveyAnswers.strict() : RooftopSurveyAnswers.strict();
}

type Emptied<Shape extends z.ZodRawShape> = {
  [Field in keyof Shape]: z.ZodOptional<z.ZodNullable<Shape[Field]>>;
};

/** An edit's answers: each field as answered, or null where the person emptied it. */
function editsOf<Shape extends z.ZodRawShape>(answers: z.ZodObject<Shape>) {
  const shape = Object.fromEntries(
    Object.entries(answers.shape).map(([field, answer]) => [
      field,
      z.nullable(answer as z.ZodType).optional(),
    ]),
  );
  return z.object(shape as unknown as Emptied<Shape>).strict();
}
const PumpSurveyEdits = editsOf(PumpSizingInputs.extend({ remarks: Remarks }));
const RooftopSurveyEdits = editsOf(RooftopSizingInputs.extend({ remarks: Remarks }));

/** What an edit of a survey of either kind carries; the command checks it against the kind. */
export const SurveyEditsSchema = z.union([PumpSurveyEdits, RooftopSurveyEdits]);
export type SurveyEdits = z.infer<typeof SurveyEditsSchema>;

/** The strict edits schema of a kind. */
export function surveyEditsOf(kind: SurveyKind) {
  return kind === 'pump' ? PumpSurveyEdits : RooftopSurveyEdits;
}

/**
 * `projects.survey.save`: the survey of a project started on its client id, or edited while it is
 * open. `editedAt` names each field the person changed, with when (on the office's clock as the
 * phone last measured it); only those change, and one named with null is emptied. An app that sends
 * no null empties nothing. A field someone else changed later on the server
 * stays, and is named in the answer's `newerOnServer`.
 */
export const SaveSurveyInput = z
  .object({
    entityId: EntityIdSchema,
    projectId: IdSchema,
    surveyId: IdSchema,
    answers: SurveyEditsSchema,
    editedAt: z.partialRecord(SurveyFieldSchema, z.iso.datetime()),
  })
  .strict()
  .refine(
    (v) =>
      Object.keys(v.editedAt).every(
        (field) => (v.answers as Record<string, unknown>)[field] !== undefined,
      ),
    { error: 'each field named as changed has its answer', path: ['editedAt'] },
  );
export type SaveSurveyInput = z.input<typeof SaveSurveyInput>;

/** `projects.survey.submit`: the open survey, once every field of its kind is answered. */
export const SubmitSurveyInput = z
  .object({ entityId: EntityIdSchema, projectId: IdSchema, surveyId: IdSchema })
  .strict();
export type SubmitSurveyInput = z.input<typeof SubmitSurveyInput>;

/** The one requirement a survey photo may meet (J3's `site_photos`). */
export const SURVEY_PHOTO_REQUIREMENTS = ['site_photos'] as const;

/**
 * `projects.survey.photo.add`: the person's own checked survey photo on the open survey, on the
 * photo's client id, with the requirement it meets when it meets one. Any requirement but
 * `site_photos` is refused (`survey_photo_requirement`).
 */
export const AddSurveyPhotoInput = z
  .object({
    entityId: EntityIdSchema,
    projectId: IdSchema,
    surveyId: IdSchema,
    photoId: IdSchema,
    fileId: IdSchema,
    requirementCode: z
      .string()
      .trim()
      .regex(/^[a-z][a-z0-9_]{0,39}$/)
      .optional(),
  })
  .strict();
export type AddSurveyPhotoInput = z.input<typeof AddSurveyPhotoInput>;

/** `projects.survey.photo.remove`: a photo of the open survey, marked removed and kept. */
export const RemoveSurveyPhotoInput = z
  .object({
    entityId: EntityIdSchema,
    projectId: IdSchema,
    surveyId: IdSchema,
    photoId: IdSchema,
  })
  .strict();
export type RemoveSurveyPhotoInput = z.input<typeof RemoveSurveyPhotoInput>;

/** What a survey command answers, and the project page's survey. */
export const SurveyDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    projectId: IdSchema,
    kind: SurveyKindSchema,
    state: SurveyStateSchema,
    answers: SurveyAnswersSchema,
    engineerId: IdSchema,
    submittedAt: z.iso.datetime().nullable(),
    submittedBy: IdSchema.nullable(),
    updatedAt: z.iso.datetime(),
    /** A save: the fields it named that the server kept as it has them, changed there later. */
    newerOnServer: z.array(SurveyFieldSchema).optional(),
  })
  .strict();
export type SurveyDto = z.infer<typeof SurveyDto>;

/** What a survey photo command answers. */
export const SurveyPhotoDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    projectId: IdSchema,
    surveyId: IdSchema,
    fileId: IdSchema,
    requirementCode: z.enum(SURVEY_PHOTO_REQUIREMENTS).nullable(),
    addedBy: IdSchema,
    addedAt: z.iso.datetime(),
    removedAt: z.iso.datetime().nullable(),
  })
  .strict();
export type SurveyPhotoDto = z.infer<typeof SurveyPhotoDto>;

/** The refusals of the survey commands, each a catalogue reason. */
export const SURVEY_REFUSALS = [
  'survey_missing',
  'survey_kind_mismatch',
  'survey_incomplete',
  'survey_project_not_active',
  'survey_photo_requirement',
  'survey_photo_missing',
  'survey_photo_file',
] as const;
export type SurveyRefusal = (typeof SURVEY_REFUSALS)[number];

/** The longest name a signer gives (`project_signatures_signer_check`). */
export const SIGNER_NAME_MAX = 120;

/**
 * `projects.handover.sign`: the customer's signature on the project's handover step, a PNG the
 * person drew and uploaded (file purpose `signature`), with the signer's name, on its client id.
 */
export const SignHandoverInput = z
  .object({
    entityId: EntityIdSchema,
    projectId: IdSchema,
    signatureId: IdSchema,
    fileId: IdSchema,
    signerName: z.string().trim().min(1).max(SIGNER_NAME_MAX),
  })
  .strict();
export type SignHandoverInput = z.input<typeof SignHandoverInput>;

/** A recorded signature; the project page's Steps tab shows the newest with its place and time. */
export const ProjectSignatureDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    projectId: IdSchema,
    milestoneId: IdSchema,
    fileId: IdSchema,
    signerName: z.string().min(1).max(SIGNER_NAME_MAX),
    recordedBy: IdSchema,
    createdAt: z.iso.datetime(),
  })
  .strict();
export type ProjectSignatureDto = z.infer<typeof ProjectSignatureDto>;

/** The refusals of the signature command. */
export const SIGNATURE_REFUSALS = [
  'signature_no_handover_step',
  'signature_file',
  'signature_project_not_active',
] as const;

/**
 * A survey photo with its place and time, as the project page's Survey tab shows it. `canOpen` is
 * whether the viewer reads the file itself (a holder of `projects.read` for the company every one,
 * a person at `own` scope those they took); the place and time come with it, else null.
 */
export const SurveyPhotoViewDto = SurveyPhotoDto.extend({
  capture: PhotoCaptureDto.nullable(),
  canOpen: z.boolean(),
}).strict();
export type SurveyPhotoViewDto = z.infer<typeof SurveyPhotoViewDto>;

/** The project page's reads of F3's records: a project of a company. */
export const ProjectFieldInput = z
  .object({ entityId: EntityIdSchema, projectId: IdSchema })
  .strict();
export type ProjectFieldInput = z.input<typeof ProjectFieldInput>;

/** The Survey tab: the survey (none until an engineer starts it), its photos not removed. */
export const ProjectSurveyViewDto = z
  .object({
    survey: SurveyDto.nullable(),
    photos: z.array(SurveyPhotoViewDto),
    engineerName: z.string().nullable(),
    submittedByName: z.string().nullable(),
  })
  .strict();
export type ProjectSurveyViewDto = z.infer<typeof ProjectSurveyViewDto>;

/** The Steps tab's handover line: the newest signature, and how many were recorded in all. */
export const HandoverSignatureViewDto = z
  .object({
    signature: ProjectSignatureDto.extend({
      recordedByName: z.string().nullable(),
      capture: PhotoCaptureDto.nullable(),
      canOpen: z.boolean(),
    })
      .strict()
      .nullable(),
    count: z.number().int().min(0),
  })
  .strict();
export type HandoverSignatureViewDto = z.infer<typeof HandoverSignatureViewDto>;

/** The place and time of the field photos named that the viewer reads. */
export const PhotoCapturesInput = z
  .object({ entityId: EntityIdSchema, fileIds: z.array(IdSchema).max(200) })
  .strict();
export type PhotoCapturesInput = z.input<typeof PhotoCapturesInput>;

export const PhotoCapturesDto = z
  .object({
    captures: z.array(z.object({ fileId: IdSchema, capture: PhotoCaptureDto }).strict()),
  })
  .strict();
export type PhotoCapturesDto = z.infer<typeof PhotoCapturesDto>;

/** D2's sheet: a dispatch's arrival, when the engineer recorded it in the field app. */
export const ArrivalRecordInput = z
  .object({ entityId: EntityIdSchema, dispatchId: IdSchema })
  .strict();
export type ArrivalRecordInput = z.input<typeof ArrivalRecordInput>;

/**
 * Whether the arrival was recorded in the field app (its photo carries the phone's place and time,
 * which only the app sends), who recorded it, and the photo's place and time.
 */
export const ArrivalRecordDto = z
  .object({
    recordedInApp: z.boolean(),
    recordedByName: z.string().nullable(),
    capture: PhotoCaptureDto.nullable(),
  })
  .strict();
export type ArrivalRecordDto = z.infer<typeof ArrivalRecordDto>;
