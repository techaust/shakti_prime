import {
  DomainError,
  INGEST_CHANNELS,
  IngestSourceConsentSchema,
  IngestSourcesDto,
  ListIngestSourcesInput,
  ReadLeadQualificationInput,
  ReadWaitingLeadsInput,
  UNOWNED_LEADS_SHOWN,
  UnownedIngestLeadsDto,
  WaitingLeadsDto,
  type IngestFieldTarget,
  type IngestSourceConsent,
  type IngestSourceProvider,
  type LeadQualificationDto,
  type WaitingLeadCause,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import {
  KEY_COLUMNS,
  SOURCE_COLUMNS,
  toIngestKeyDto,
  toIngestSourceDto,
} from '../../commands/crm/ingest-sources';
import { readQualification, toLeadQualificationDto } from '../../commands/crm/lead-qualification';
import { FieldEnvelopeSchema, type FieldEnvelope } from '../../privacy/field-cipher';

type Ctx = Pick<RequestContext, 'tx' | 'entityIds'>;

function requireCompany(ctx: Ctx, entityId: number): void {
  if (!ctx.entityIds.includes(entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', { entityId });
  }
}

/**
 * `crm.source.list`: one company's connected forms and sites, live ones first by name, and its
 * website keys, newest first, for Settings › Lead sources. Read under the tables' policies
 * (`crm.sources.write:all`); the sealed token and the key hash are never selected.
 */
export async function listIngestSources(ctx: Ctx, rawInput: unknown): Promise<IngestSourcesDto> {
  const input = ListIngestSourcesInput.parse(rawInput);
  requireCompany(ctx, input.entityId);
  const s = schema.ingestSources;
  const k = schema.ingestKeys;
  const [sources, keys] = await Promise.all([
    ctx.tx
      .select(SOURCE_COLUMNS)
      .from(s)
      .where(eq(s.entityId, input.entityId))
      .orderBy(sql`${s.archivedAt} is not null`, asc(s.provider), asc(s.name), asc(s.id))
      .limit(200),
    ctx.tx
      .select(KEY_COLUMNS)
      .from(k)
      .where(eq(k.entityId, input.entityId))
      .orderBy(desc(k.createdAt), desc(k.id))
      .limit(200),
  ]);
  return IngestSourcesDto.parse({
    sources: sources.map(toIngestSourceDto),
    keys: keys.map(toIngestKeyDto),
  });
}

/** What holds a set-aside message up, by the code its handler left. */
const causeOf = (code: string): WaitingLeadCause =>
  code === 'form_map_incomplete'
    ? 'form_not_matched'
    : code === 'page_token_missing' || code === 'page_token_refused'
      ? 'page_access'
      : 'other';

/**
 * `crm.source.waiting.read`: what became of the messages `crm.source.set` put back to be read, from
 * what is stored of them (`app.ingest_source_outcomes()`: counts and codes, never a message). One
 * that is not of this form counts nowhere, and one removed meanwhile is not counted either.
 */
export async function readWaitingLeads(ctx: Ctx, rawInput: unknown): Promise<WaitingLeadsDto> {
  const input = ReadWaitingLeadsInput.parse(rawInput);
  requireCompany(ctx, input.entityId);
  const [row] = (await ctx.tx.execute(sql`
    select came_in, tests, set_aside, causes, waiting
      from app.ingest_source_outcomes(${input.sourceId}::uuid,
                                      ${`{${input.inboxIds.join(',')}}`}::uuid[])`)) as unknown as {
    came_in: number;
    tests: number;
    set_aside: number;
    causes: string[];
    waiting: number;
  }[];
  return WaitingLeadsDto.parse({
    cameIn: row?.came_in ?? 0,
    tests: row?.tests ?? 0,
    setAside: row?.set_aside ?? 0,
    causes: [...new Set((row?.causes ?? []).map(causeOf))].sort(),
    waiting: row?.waiting ?? 0,
  });
}

/** A live connected form, Page or site, as the platform's lead handlers read it. */
export interface FoundIngestSource {
  sourceId: string;
  entityId: number;
  pipelineKey: string;
  segment: string;
  fieldMap: Record<string, IngestFieldTarget>;
  consent: IngestSourceConsent | null;
  hasPageToken: boolean;
}

interface SourceRow {
  source_id: string;
  entity_id: number;
  pipeline_key: string;
  segment: string;
  field_map_json: Record<string, IngestFieldTarget>;
  consent_question_key: string | null;
  consent_text_version: string | null;
  consent_channels: string[] | null;
  consent_purpose: string | null;
  has_page_token: boolean;
}

/**
 * The platform's lookup of a form by its provider and id (`app.ingest_source()`, `crm.ingest.run`):
 * which company it belongs to, with no company in the request, since a delivery names none.
 */
export async function findIngestSource(
  ctx: Ctx,
  provider: IngestSourceProvider,
  externalId: string,
): Promise<FoundIngestSource | undefined> {
  const [row] = (await ctx.tx.execute(
    sql`select source_id, entity_id, pipeline_key, segment, field_map_json, consent_question_key,
               consent_text_version, consent_channels, consent_purpose, has_page_token
          from app.ingest_source(${provider}::text, ${externalId}::text)`,
  )) as unknown as SourceRow[];
  if (row === undefined) return undefined;
  const consent =
    row.consent_question_key === null
      ? null
      : IngestSourceConsentSchema.parse({
          questionKey: row.consent_question_key,
          textVersion: row.consent_text_version,
          channels: row.consent_channels,
          purpose: row.consent_purpose,
        });
  return {
    sourceId: row.source_id,
    entityId: row.entity_id,
    pipelineKey: row.pipeline_key,
    segment: row.segment,
    fieldMap: row.field_map_json,
    consent,
    hasPageToken: row.has_page_token,
  };
}

/** The sealed Page token of a live Meta connection of the request's company, for the handler. */
export async function ingestSourceToken(
  ctx: Ctx,
  sourceId: string,
): Promise<FieldEnvelope | undefined> {
  const [row] = (await ctx.tx.execute(
    sql`select app.ingest_source_token(${sourceId}::uuid) as token`,
  )) as unknown as { token: unknown }[];
  const parsed = FieldEnvelopeSchema.safeParse(row?.token);
  return parsed.success ? parsed.data : undefined;
}

/** A live website key: its company, and its connected website with that site's consent setting. */
export interface FoundIngestKey {
  keyId: string;
  entityId: number;
  entityCode: string;
  /** The key's website while it is connected; null for a key with none. */
  site: {
    sourceId: string;
    consent: {
      channels: IngestSourceConsent['channels'];
      purpose: IngestSourceConsent['purpose'];
      textVersion: string;
    } | null;
  } | null;
}

interface KeyRow {
  key_id: string;
  entity_id: number;
  entity_code: string;
  source_id: string | null;
  consent_channels: string[] | null;
  consent_purpose: string | null;
  consent_text_version: string | null;
}

/** The website route's key by its hash, or undefined (unknown or revoked). */
export async function findIngestKey(
  ctx: Ctx,
  keyHash: string,
): Promise<FoundIngestKey | undefined> {
  const [row] = (await ctx.tx.execute(
    sql`select key_id, entity_id, entity_code, source_id, consent_channels, consent_purpose,
               consent_text_version
          from app.ingest_key_find(${keyHash}::text)`,
  )) as unknown as KeyRow[];
  if (row === undefined) return undefined;
  const consent =
    row.consent_channels === null ||
    row.consent_purpose === null ||
    row.consent_text_version === null
      ? null
      : {
          channels: IngestSourceConsentSchema.shape.channels.parse(row.consent_channels),
          purpose: IngestSourceConsentSchema.shape.purpose.parse(row.consent_purpose),
          textVersion: row.consent_text_version,
        };
  return {
    keyId: row.key_id,
    entityId: row.entity_id,
    entityCode: row.entity_code,
    site: row.source_id === null ? null : { sourceId: row.source_id, consent },
  };
}

/**
 * Integration health's open leads from an integration that nobody owns, in the request's
 * companies, newest first, under the caller's own lead policies: a company with no caller present
 * and no Sales Team Lead leaves them unassigned (`crm.lead.ingest`), and this list keeps them seen.
 * Served by `opportunities_entity_owner_idx` (owner null).
 */
export async function listUnownedIngestLeads(ctx: Ctx): Promise<UnownedIngestLeadsDto> {
  const o = schema.opportunities;
  const ls = schema.leadSources;
  const where = and(
    inArray(o.entityId, [...ctx.entityIds]),
    isNull(o.ownerId),
    eq(o.state, 'open'),
    isNull(o.archivedAt),
    inArray(ls.code, [...INGEST_CHANNELS]),
  );
  const [rows, [total]] = await Promise.all([
    ctx.tx
      .select({
        id: o.id,
        entityId: o.entityId,
        accountId: o.accountId,
        channel: ls.code,
        createdAt: o.createdAt,
      })
      .from(o)
      .innerJoin(ls, eq(ls.id, o.sourceId))
      .where(where)
      .orderBy(desc(o.createdAt), desc(o.id))
      .limit(UNOWNED_LEADS_SHOWN),
    ctx.tx
      .select({ n: sql<number>`count(*)::int` })
      .from(o)
      .innerJoin(ls, eq(ls.id, o.sourceId))
      .where(where),
  ]);
  return UnownedIngestLeadsDto.parse({
    total: total?.n ?? 0,
    items: rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
  });
}

/** `crm.lead.qualification.read`: the lead's facts as the card shows them, under its read rule. */
export async function readLeadQualification(
  ctx: Ctx,
  rawInput: unknown,
): Promise<LeadQualificationDto> {
  const input = ReadLeadQualificationInput.parse(rawInput);
  requireCompany(ctx, input.entityId);
  const o = schema.opportunities;
  const [lead] = await ctx.tx
    .select({ id: o.id, entityId: o.entityId })
    .from(o)
    .where(and(eq(o.id, input.opportunityId), eq(o.entityId, input.entityId)))
    .limit(1);
  if (!lead) {
    throw new DomainError('not_found', `opportunity ${input.opportunityId} is not visible`, {
      reason: 'lead_missing',
    });
  }
  const row = await readQualification(ctx, lead.id);
  return toLeadQualificationDto({ opportunityId: lead.id, entityId: lead.entityId }, row);
}
