import { z } from 'zod';
import { ConsentChannelSchema, ConsentPurposeSchema } from '../../crm/enums';
import { EntityIdSchema, IdSchema } from '../../ids';
import { LEAD_QUALIFICATION_FACTS } from './ingest';

/**
 * Settings › Lead sources (docs/03-roadmap-appendix/phase2.md §6.2): each company's connected Lead
 * Ads forms, Google lead forms and websites (`ingest_sources`), and the website's ingest keys
 * (`ingest_keys`). Written by an Executive (`crm.sources.write`), never by an agent.
 */

export const INGEST_SOURCE_PROVIDERS = ['meta_leadgen', 'google_leadform', 'website'] as const;
export const IngestSourceProviderSchema = z.enum(INGEST_SOURCE_PROVIDERS);
export type IngestSourceProvider = z.infer<typeof IngestSourceProviderSchema>;

/**
 * What a form's question fills on the lead: the person's name (whole, or first and last), their
 * phone, the site's PIN and village, the message, or a qualification fact. A question the map
 * does not name is not read.
 */
export const INGEST_FIELD_TARGETS = [
  'fullName',
  'firstName',
  'lastName',
  'phone',
  'pin',
  'village',
  'message',
  ...LEAD_QUALIFICATION_FACTS,
] as const;
export const IngestFieldTargetSchema = z.enum(INGEST_FIELD_TARGETS);
export type IngestFieldTarget = z.infer<typeof IngestFieldTargetSchema>;

/** A form's own name for a question (Meta's field name, Google's column id). */
export const QuestionKeySchema = z.string().trim().min(1).max(200);

/** Each question of the form to what it fills, at most fifty. */
export const IngestFieldMapSchema = z
  .record(QuestionKeySchema, IngestFieldTargetSchema)
  .refine((m) => Object.keys(m).length <= 50, { error: 'at most fifty questions' });
export type IngestFieldMap = z.infer<typeof IngestFieldMapSchema>;

/** The form's consent question, the version of its wording, and what a tick consents to. */
export const IngestSourceConsentSchema = z
  .object({
    questionKey: QuestionKeySchema,
    textVersion: z.string().trim().min(1).max(60),
    channels: z.array(ConsentChannelSchema).min(1).max(4),
    purpose: ConsentPurposeSchema,
  })
  .strict()
  .refine((c) => new Set(c.channels).size === c.channels.length, {
    error: 'each channel once',
    path: ['channels'],
  });
export type IngestSourceConsent = z.infer<typeof IngestSourceConsentSchema>;

/** A form or Page id as the provider gives it, or a website's host name. */
export const SourceExternalIdSchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9_.:-]{1,200}$/);

/**
 * `crm.source.set`: connects a form, Page or site to a company (no `sourceId`), or changes a
 * connection (`sourceId`; its provider and external id stay as they are). `pageToken` is the Meta
 * Page's access token, sealed before it is stored and never shown again; left out, the stored one
 * stays. `consent: null` takes the consent question away. A change sends in `opened` the settings the
 * person was looking at, so what somebody else changed meanwhile is never put back.
 */
export const SetIngestSourceInput = z
  .object({
    entityId: EntityIdSchema,
    sourceId: IdSchema.optional(),
    opened: z
      .object({
        name: z.string().max(200),
        pipelineId: IdSchema,
        fieldMap: z.record(z.string(), IngestFieldTargetSchema),
        consent: IngestSourceConsentSchema.nullable(),
        pageTokenSet: z.boolean(),
      })
      .strict()
      .optional(),
    provider: IngestSourceProviderSchema,
    // A website's address is kept in lower case.
    externalId: SourceExternalIdSchema,
    name: z.string().trim().min(1).max(80),
    pipelineId: IdSchema,
    fieldMap: IngestFieldMapSchema,
    consent: IngestSourceConsentSchema.nullable(),
    pageToken: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9_.|=+/-]{20,1000}$/)
      .optional(),
  })
  .strict()
  .refine((v) => (v.sourceId === undefined) === (v.opened === undefined), {
    error: 'a change says what it was opened on',
    path: ['opened'],
  })
  .refine((v) => v.pageToken === undefined || v.provider === 'meta_leadgen', {
    error: 'only a Lead Ads form has a Page token',
    path: ['pageToken'],
  })
  .transform((v) =>
    v.provider === 'website' ? { ...v, externalId: v.externalId.toLowerCase() } : v,
  );
export type SetIngestSourceInput = z.infer<typeof SetIngestSourceInput>;

export const ArchiveIngestSourceInput = z
  .object({ entityId: EntityIdSchema, sourceId: IdSchema })
  .strict();
export type ArchiveIngestSourceInput = z.infer<typeof ArchiveIngestSourceInput>;

/** A question the form asked in its newest lead, for the field map's preview. */
export const SourceQuestionSchema = z
  .object({ key: QuestionKeySchema, label: z.string().max(200).nullable() })
  .strict();

export const IngestSourceDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    provider: IngestSourceProviderSchema,
    externalId: z.string(),
    name: z.string(),
    pipelineId: IdSchema,
    fieldMap: z.record(z.string(), IngestFieldTargetSchema),
    consent: IngestSourceConsentSchema.nullable(),
    pageTokenSet: z.boolean(),
    lastQuestions: z.array(SourceQuestionSchema),
    lastLeadAt: z.iso.datetime().nullable(),
    archivedAt: z.iso.datetime().nullable(),
  })
  .strict();
export type IngestSourceDto = z.infer<typeof IngestSourceDto>;

/**
 * `crm.source.set`'s answer: the source, and the messages of its form that had been set aside and
 * the same transaction put back to be read (oldest first), which the caller then has read. Empty for
 * a website, and when nothing waited or the change mends nothing that held them up.
 */
export const SavedIngestSourceDto = IngestSourceDto.extend({
  readAgain: z.array(IdSchema).max(1000),
}).strict();
export type SavedIngestSourceDto = z.infer<typeof SavedIngestSourceDto>;

/** Why a lead form's message still waits for a person: what the form's connection lacks. */
export const WAITING_LEAD_CAUSES = ['form_not_matched', 'page_access', 'other'] as const;
export type WaitingLeadCause = (typeof WAITING_LEAD_CAUSES)[number];

/** `crm.source.waiting.read`: what became of the messages a save put back to be read. */
export const ReadWaitingLeadsInput = z
  .object({
    entityId: EntityIdSchema,
    sourceId: IdSchema,
    inboxIds: z.array(IdSchema).min(1).max(1000),
  })
  .strict();
export type ReadWaitingLeadsInput = z.infer<typeof ReadWaitingLeadsInput>;

export const WaitingLeadsDto = z
  .object({
    /** Made or joined a lead. */
    cameIn: z.number().int().min(0),
    /** A provider's trial leads, which make none. */
    tests: z.number().int().min(0),
    /** Still set aside, and for what. */
    setAside: z.number().int().min(0),
    causes: z.array(z.enum(WAITING_LEAD_CAUSES)),
    /** Not read yet: they come in by themselves. */
    waiting: z.number().int().min(0),
  })
  .strict();
export type WaitingLeadsDto = z.infer<typeof WaitingLeadsDto>;

/** A website key's SHA-256, as `ingest_keys.key_hash` keeps it. */
export const IngestKeyHashSchema = z.string().regex(/^[0-9a-f]{64}$/);
/** The last four characters of a key, so the screen tells keys apart. */
export const IngestKeyHintSchema = z.string().regex(/^[A-Za-z0-9_-]{4}$/);

/**
 * `crm.ingest_key.create`: the key itself is made by the caller (`newIngestKey()`), shown to the
 * Executive once and never sent to the command, which stores only its hash and last four
 * characters; so no audit row, stored answer or log line ever holds it.
 */
export const CreateIngestKeyInput = z
  .object({
    entityId: EntityIdSchema,
    label: z.string().trim().min(1).max(80),
    /** The company's website the key is for: its line of business and consent setting. */
    sourceId: IdSchema.nullable(),
    keyHash: IngestKeyHashSchema,
    keyHint: IngestKeyHintSchema,
  })
  .strict();
export type CreateIngestKeyInput = z.infer<typeof CreateIngestKeyInput>;

/** What the screen sends to make a key: the action makes the key itself (`createIngestKey`). */
export const CreateIngestKeyRequest = z
  .object({
    entityId: EntityIdSchema,
    label: z.string().trim().min(1).max(80),
    sourceId: IdSchema.nullable(),
  })
  .strict();
export type CreateIngestKeyRequest = z.infer<typeof CreateIngestKeyRequest>;

export const RevokeIngestKeyInput = z
  .object({ entityId: EntityIdSchema, keyId: IdSchema })
  .strict();
export type RevokeIngestKeyInput = z.infer<typeof RevokeIngestKeyInput>;

export const IngestKeyDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    label: z.string(),
    keyHint: IngestKeyHintSchema,
    sourceId: IdSchema.nullable(),
    lastUsedAt: z.iso.datetime().nullable(),
    revokedAt: z.iso.datetime().nullable(),
    createdAt: z.iso.datetime(),
  })
  .strict();
export type IngestKeyDto = z.infer<typeof IngestKeyDto>;

/** Settings › Lead sources: one company's connections and keys. */
export const ListIngestSourcesInput = z.object({ entityId: EntityIdSchema }).strict();
export type ListIngestSourcesInput = z.infer<typeof ListIngestSourcesInput>;

export const IngestSourcesDto = z
  .object({
    sources: z.array(IngestSourceDto),
    keys: z.array(IngestKeyDto),
  })
  .strict();
export type IngestSourcesDto = z.infer<typeof IngestSourcesDto>;

/**
 * `crm.source.record_questions` (the platform's): the questions of the newest lead a connected
 * form sent, keys and labels only, for the field map's preview.
 */
export const RecordSourceQuestionsInput = z
  .object({
    entityId: EntityIdSchema,
    sourceId: IdSchema,
    questions: z.array(SourceQuestionSchema).max(100),
  })
  .strict();
export type RecordSourceQuestionsInput = z.infer<typeof RecordSourceQuestionsInput>;

export const RecordSourceQuestionsDto = z.object({ recorded: z.boolean() }).strict();
export type RecordSourceQuestionsDto = z.infer<typeof RecordSourceQuestionsDto>;

/** How many leads from integrations without an owner Integration health lists, newest first. */
export const UNOWNED_LEADS_SHOWN = 50;

/**
 * A lead from an integration that nobody owns (the company had no caller present and no Sales
 * Team Lead), for Integration health, so it is never left unseen.
 */
export const UnownedIngestLeadDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    accountId: IdSchema,
    channel: z.string(),
    createdAt: z.iso.datetime(),
  })
  .strict();
export type UnownedIngestLeadDto = z.infer<typeof UnownedIngestLeadDto>;

export const UnownedIngestLeadsDto = z
  .object({ total: z.number().int().min(0), items: z.array(UnownedIngestLeadDto) })
  .strict();
export type UnownedIngestLeadsDto = z.infer<typeof UnownedIngestLeadsDto>;

/** The lead sheet's qualification card: the lead whose facts it reads. */
export const ReadLeadQualificationInput = z
  .object({ entityId: EntityIdSchema, opportunityId: IdSchema })
  .strict();
export type ReadLeadQualificationInput = z.infer<typeof ReadLeadQualificationInput>;
