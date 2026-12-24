import { z } from 'zod';
import { EntityIdSchema, IdSchema } from '../ids';
import { WhatsAppTemplateValueSchema } from '../whatsapp';
import {
  DocumentKindSchema,
  DocumentRequirementKeySchema,
  DocumentStepKeySchema,
  UnfileReasonSchema,
} from './index';

/*
 * J7 Document collection on WhatsApp (docs/03-roadmap-appendix/phase4.md §7.5, PRD WA-02, AI-05).
 * A person asks the customer for a step's missing documents; a photo or PDF the customer sends back
 * on the chat passes the file checks, its masked copy is kept as a customer document, a model
 * suggests its kind on the masked copy alone, and the platform files it only when the answer is
 * sure, the sender is the project's customer and the company's trial is off; otherwise a person
 * files or rejects it.
 */

/** What came of sending a request on WhatsApp; recorded once on the request. */
export const DOCUMENT_REQUEST_SEND_OUTCOMES = [
  'queued',
  'no_template',
  'template_not_approved',
  'no_chat',
  'opted_out',
  'no_consent',
] as const;
export const DocumentRequestSendOutcomeSchema = z.enum(DOCUMENT_REQUEST_SEND_OUTCOMES);
export type DocumentRequestSendOutcome = z.infer<typeof DocumentRequestSendOutcomeSchema>;

/** Why a request stopped matching what the customer sends. */
export const DOCUMENT_REQUEST_CLOSE_REASONS = ['replaced', 'fulfilled'] as const;
export const DocumentRequestCloseReasonSchema = z.enum(DOCUMENT_REQUEST_CLOSE_REASONS);
export type DocumentRequestCloseReason = z.infer<typeof DocumentRequestCloseReasonSchema>;

/** The documents the page showed as missing of a step, in no order. */
export const MissingDocumentsAsRead = z.object({
  requirementKeys: z.array(DocumentRequirementKeySchema).transform((keys) => [...keys].sort()),
});
export type MissingDocumentsAsRead = z.input<typeof MissingDocumentsAsRead>;

/**
 * `documents.request.create`: ask the project's customer on WhatsApp for the mandatory documents
 * of a step that are not filed yet. At most once a step a day. An assistant's draft leaves `seen`
 * out: it names no documents.
 */
export const RequestDocumentsInput = z
  .object({
    entityId: EntityIdSchema,
    projectId: IdSchema,
    stepKey: DocumentStepKeySchema,
    seen: MissingDocumentsAsRead.strict().optional(),
  })
  .strict();
export type RequestDocumentsInput = z.infer<typeof RequestDocumentsInput>;

/** A document request as its readers see it. Strict. */
export const DocumentRequestDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    projectId: IdSchema,
    accountId: IdSchema,
    stepKey: z.string(),
    requirementKeys: z.array(DocumentRequirementKeySchema).min(1),
    requestedAt: z.iso.datetime({ offset: true }),
    requestedBy: IdSchema,
    sendOutcome: DocumentRequestSendOutcomeSchema.nullable(),
    closedAt: z.iso.datetime({ offset: true }).nullable(),
    closeReason: DocumentRequestCloseReasonSchema.nullable(),
  })
  .strict();
export type DocumentRequestDto = z.infer<typeof DocumentRequestDto>;

/**
 * `documents.request.deliver` (the platform, `messaging.process`): the request's template queued on
 * the customer's chat, with the list of documents in plain words as its one value. The words come
 * from the message catalogue, never from a person.
 */
export const DeliverDocumentRequestInput = z
  .object({ entityId: EntityIdSchema, requestId: IdSchema, documents: WhatsAppTemplateValueSchema })
  .strict();
export type DeliverDocumentRequestInput = z.infer<typeof DeliverDocumentRequestInput>;

export const DocumentRequestDelivered = z
  .object({
    outcome: z.union([DocumentRequestSendOutcomeSchema, z.literal('already')]),
    messageId: IdSchema.nullable(),
  })
  .strict();
export type DocumentRequestDelivered = z.infer<typeof DocumentRequestDelivered>;

/** The `document_filing` machine's states, as `document_intakes.state` holds them. */
export const DOCUMENT_INTAKE_STATES = [
  'pending',
  'scanning',
  'masked',
  'ready',
  'rejected',
] as const;
export const DocumentIntakeStateSchema = z.enum(DOCUMENT_INTAKE_STATES);
export type DocumentIntakeState = z.infer<typeof DocumentIntakeStateSchema>;

/**
 * Why a document waits for a person (phase4 §2 question 9): the company's trial is on, the sender is
 * not the project's customer, the model was not sure (no answer, an answer outside the closed list,
 * or no model here), its confidence is under the threshold, the kind is not one the request asked
 * for, or the masking step found an identity number in a paper the model named as another kind.
 */
export const DOCUMENT_REVIEW_REASONS = [
  'trial',
  'sender_not_customer',
  'not_sure',
  'low_confidence',
  'kind_not_requested',
  'identity_paper',
] as const;
export const DocumentReviewReasonSchema = z.enum(DOCUMENT_REVIEW_REASONS);
export type DocumentReviewReason = z.infer<typeof DocumentReviewReasonSchema>;

/**
 * The classifier's answer as the platform acts on it: one of the closed list of kinds and a
 * confidence from 0 to 1. Anything else the model writes is "not sure" (null), never acted on.
 */
export const DocumentClassificationSchema = z
  .object({ kind: DocumentKindSchema, confidence: z.number().min(0).max(1) })
  .strict();
export type DocumentClassification = z.infer<typeof DocumentClassificationSchema>;

/**
 * `documents.intake.receive` (the platform, `documents.classify`): a customer's WhatsApp file that
 * passed its checks, taken in when its chat's customer has an open request.
 */
export const ReceiveDocumentIntakeInput = z
  .object({ entityId: EntityIdSchema, fileId: IdSchema })
  .strict();
export type ReceiveDocumentIntakeInput = z.infer<typeof ReceiveDocumentIntakeInput>;

export const DocumentIntakeReceived = z
  .object({
    outcome: z.enum(['received', 'already', 'no_request', 'not_ready']),
    intakeId: IdSchema.nullable(),
  })
  .strict();
export type DocumentIntakeReceived = z.infer<typeof DocumentIntakeReceived>;

/** `documents.intake.scan`: the file's malware scan, as its checks recorded it. */
export const ScanDocumentIntakeInput = z
  .object({ entityId: EntityIdSchema, intakeId: IdSchema })
  .strict();
export type ScanDocumentIntakeInput = z.infer<typeof ScanDocumentIntakeInput>;

/** The content types a masked copy is kept as: a photo, or a PDF of the masked pages. */
export const DOCUMENT_INTAKE_CONTENT_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
] as const;

/**
 * `documents.intake.mask`: the masked copy the checks made, copied by the worker to a customer
 * document of the project's customer, which is the only copy a model or a filing ever reads.
 */
export const MaskDocumentIntakeInput = z
  .object({
    entityId: EntityIdSchema,
    intakeId: IdSchema,
    fileId: IdSchema,
    stored: z
      .object({
        bucket: z.string().min(1).max(200),
        key: z.string().min(1).max(500),
        contentType: z.enum(DOCUMENT_INTAKE_CONTENT_TYPES),
        size: z.number().int().min(1),
        sha256: z.string().regex(/^[0-9a-f]{64}$/),
      })
      .strict(),
  })
  .strict();
export type MaskDocumentIntakeInput = z.infer<typeof MaskDocumentIntakeInput>;

/**
 * `documents.intake.classify` (the platform, `documents.classify`): the classifier's answer, already
 * held to the closed list and a number from 0 to 1, or null when it was not sure.
 */
export const ClassifyDocumentInput = z
  .object({
    entityId: EntityIdSchema,
    intakeId: IdSchema,
    answer: DocumentClassificationSchema.nullable(),
  })
  .strict();
export type ClassifyDocumentInput = z.infer<typeof ClassifyDocumentInput>;

/** Where a document taken in stands after one of the platform's steps. Strict. */
export const DocumentIntakeMoved = z
  .object({
    intakeId: IdSchema,
    state: DocumentIntakeStateSchema,
    reviewReason: DocumentReviewReasonSchema.nullable(),
  })
  .strict();
export type DocumentIntakeMoved = z.infer<typeof DocumentIntakeMoved>;

/** A document taken in from WhatsApp, as the queue and the platform's commands answer it. Strict. */
export const DocumentIntakeDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    requestId: IdSchema,
    projectId: IdSchema,
    accountId: IdSchema,
    state: DocumentIntakeStateSchema,
    senderIsCustomer: z.boolean(),
    sensitive: z.boolean(),
    maskedFileId: IdSchema.nullable(),
    suggestedKind: DocumentKindSchema.nullable(),
    confidence: z.number().min(0).max(1).nullable(),
    reviewReason: DocumentReviewReasonSchema.nullable(),
    documentId: IdSchema.nullable(),
    createdAt: z.iso.datetime({ offset: true }),
  })
  .strict();
export type DocumentIntakeDto = z.infer<typeof DocumentIntakeDto>;

/** `documents.intake.file`: a person files a waiting document, choosing or confirming its kind. */
export const FileDocumentIntakeInput = z
  .object({
    entityId: EntityIdSchema,
    intakeId: IdSchema,
    kind: DocumentKindSchema,
    requirementKey: DocumentRequirementKeySchema.nullable(),
  })
  .strict();
export type FileDocumentIntakeInput = z.infer<typeof FileDocumentIntakeInput>;

/** `documents.intake.reject`: a person rejects a waiting document, with the reason. */
export const RejectDocumentIntakeInput = z
  .object({ entityId: EntityIdSchema, intakeId: IdSchema, reason: UnfileReasonSchema })
  .strict();
export type RejectDocumentIntakeInput = z.infer<typeof RejectDocumentIntakeInput>;

/**
 * `documents.trial.set` (an Executive): the company's trial, in which every document from WhatsApp
 * waits for a person (phase4 §2 question 9, PROJ-3). On until an Executive switches it off.
 */
export const SetDocumentTrialInput = z
  .object({ entityId: EntityIdSchema, trial: z.boolean() })
  .strict();
export type SetDocumentTrialInput = z.infer<typeof SetDocumentTrialInput>;

export const DocumentSettingsDto = z
  .object({ entityId: EntityIdSchema, trial: z.boolean() })
  .strict();
export type DocumentSettingsDto = z.infer<typeof DocumentSettingsDto>;

/** At most this many documents waiting for a person on one page of the queue. */
export const DOCUMENT_QUEUE_PAGE = 50;

/** Documents waiting for a person, oldest first; `after` is the last item's cursor. */
export const ListDocumentQueueInput = z
  .object({ entityId: EntityIdSchema, after: z.string().max(80).nullable().optional() })
  .strict();
export type ListDocumentQueueInput = z.infer<typeof ListDocumentQueueInput>;

/** One document waiting for a person, as the queue shows it. Strict. */
export const DocumentQueueItemDto = z
  .object({
    intakeId: IdSchema,
    entityId: EntityIdSchema,
    projectId: IdSchema,
    projectNo: z.string().nullable(),
    customerName: z.string().nullable(),
    stepKey: z.string(),
    requirementKeys: z.array(DocumentRequirementKeySchema),
    suggestedKind: DocumentKindSchema.nullable(),
    confidence: z.number().min(0).max(1).nullable(),
    reviewReason: DocumentReviewReasonSchema,
    senderIsCustomer: z.boolean(),
    sensitive: z.boolean(),
    /** The caller may open the masked copy: not an identity paper, or one they may see. */
    canOpen: z.boolean(),
    receivedAt: z.iso.datetime({ offset: true }),
  })
  .strict();
export type DocumentQueueItemDto = z.infer<typeof DocumentQueueItemDto>;

export const DocumentQueueDto = z
  .object({
    items: z.array(DocumentQueueItemDto),
    next: z.string().nullable(),
    /** Holds `documents.sensitive.read`: may open, file and reject identity and bank papers. */
    canFileSensitive: z.boolean(),
  })
  .strict();
export type DocumentQueueDto = z.infer<typeof DocumentQueueDto>;

/** How many documents wait for a person in each company of the request that has any. Strict. */
export const WaitingDocumentCountsDto = z.array(
  z.object({ entityId: EntityIdSchema, waiting: z.number().int().min(1) }).strict(),
);
export type WaitingDocumentCountsDto = z.infer<typeof WaitingDocumentCountsDto>;

/**
 * What opening a waiting document needs: its masked copy, which the screen signs an address for.
 * Opening an identity or bank paper is audited (`documents.intake.view`), as J3's is.
 */
export const DocumentIntakeViewDto = z
  .object({ intakeId: IdSchema, fileId: IdSchema, sensitive: z.boolean() })
  .strict();
export type DocumentIntakeViewDto = z.infer<typeof DocumentIntakeViewDto>;

/** Opening a waiting document's masked copy. */
export const OpenWaitingDocumentInput = z
  .object({ entityId: EntityIdSchema, intakeId: IdSchema })
  .strict();
export type OpenWaitingDocumentInput = z.infer<typeof OpenWaitingDocumentInput>;

/** A project's Documents tab: each step's missing papers and its latest ask. */
export const ProjectDocumentAsksInput = z
  .object({ entityId: EntityIdSchema, projectId: IdSchema })
  .strict();
export type ProjectDocumentAsksInput = z.infer<typeof ProjectDocumentAsksInput>;

export const ProjectDocumentAsksDto = z
  .object({
    entityId: EntityIdSchema,
    projectId: IdSchema,
    accountId: IdSchema,
    steps: z.array(
      z
        .object({
          stepKey: z.string(),
          missing: z.array(DocumentRequirementKeySchema),
          lastAsk: DocumentRequestDto.nullable(),
        })
        .strict(),
    ),
    /** Documents of the project waiting for a person. */
    waiting: z.number().int().min(0),
  })
  .strict();
export type ProjectDocumentAsksDto = z.infer<typeof ProjectDocumentAsksDto>;
