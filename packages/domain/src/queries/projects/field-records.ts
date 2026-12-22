import {
  ArrivalRecordDto,
  ArrivalRecordInput,
  DomainError,
  HandoverSignatureViewDto,
  PhotoCapturesDto,
  PhotoCapturesInput,
  ProjectFieldInput,
  ProjectSurveyViewDto,
  SurveyAnswersSchema,
  SurveyDto,
  type PhotoCaptureDto,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { checkPermission } from '../../command/run-command';
import { parseQueryInput } from '../parse-input';

/**
 * F3's reads for the web (docs/03-roadmap-appendix/phase4.md §8.4, docs/runs/phase4/
 * f3-field-jobs.md point 11): the project page's Survey tab, the handover signature on its Steps
 * tab, a field photo's place and time where J6's QC tab and D2's sheet show a photo, and whether
 * an arrival was recorded in the field app. Each reads as the caller under row security: a photo's
 * place and time come only with a file the caller reads.
 */

type ReadContext = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

function requireCompany(ctx: ReadContext, entityId: number): void {
  if (!ctx.entityIds.includes(entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', { entityId });
  }
}

interface CaptureRow {
  id: string;
  capturedAt: Date | null;
  capturedLat: string | null;
  capturedLng: string | null;
  capturedAccuracyM: number | null;
}

function captureOf(row: CaptureRow): PhotoCaptureDto {
  return {
    capturedAt: row.capturedAt?.toISOString() ?? null,
    lat: row.capturedLat === null ? null : Number(row.capturedLat),
    lng: row.capturedLng === null ? null : Number(row.capturedLng),
    accuracyM: row.capturedAccuracyM,
  };
}

/** The files named that the caller reads, with their place and time, by id. */
async function readCaptures(
  ctx: ReadContext,
  entityId: number,
  fileIds: readonly string[],
): Promise<Map<string, PhotoCaptureDto>> {
  if (fileIds.length === 0) return new Map();
  const f = schema.files;
  const rows = await ctx.tx
    .select({
      id: f.id,
      capturedAt: f.capturedAt,
      capturedLat: f.capturedLat,
      capturedLng: f.capturedLng,
      capturedAccuracyM: f.capturedAccuracyM,
    })
    .from(f)
    .where(and(eq(f.entityId, entityId), inArray(f.id, [...fileIds]), isNull(f.deletedAt)));
  return new Map(rows.map((r) => [r.id, captureOf(r)]));
}

/** People's names by id. */
async function namesOf(
  ctx: ReadContext,
  ids: readonly (string | null)[],
): Promise<Map<string, string>> {
  const wanted = [...new Set(ids.filter((id): id is string => id !== null))];
  if (wanted.length === 0) return new Map();
  const p = schema.principals;
  const rows = await ctx.tx
    .select({ id: p.id, name: p.displayName })
    .from(p)
    .where(inArray(p.id, wanted));
  return new Map(rows.map((r) => [r.id, r.name]));
}

/** The project as the caller reads it; not found otherwise. */
async function readableProject(ctx: ReadContext, entityId: number, projectId: string) {
  checkPermission(ctx.principal, 'projects.read', 'own');
  requireCompany(ctx, entityId);
  const p = schema.projects;
  const [project] = await ctx.tx
    .select({ id: p.id })
    .from(p)
    .where(and(eq(p.id, projectId), eq(p.entityId, entityId)))
    .limit(1);
  if (!project) {
    throw new DomainError('not_found', 'project not found', { reason: 'project_missing' });
  }
  return project;
}

/** The place and time of the field photos named that the caller reads (J6's QC tab). */
export async function readPhotoCaptures(
  ctx: ReadContext,
  rawInput: unknown,
): Promise<PhotoCapturesDto> {
  const input = parseQueryInput(PhotoCapturesInput, rawInput, 'files.captures.read');
  requireCompany(ctx, input.entityId);
  const captures = await readCaptures(ctx, input.entityId, input.fileIds);
  return PhotoCapturesDto.parse({
    captures: [...captures].map(([fileId, capture]) => ({ fileId, capture })),
  });
}

/**
 * The project page's Survey tab: the project's survey, read-only on the web in Phase 4, its photos
 * not removed, oldest first, each with its place and time when the caller reads the file.
 */
export async function readProjectSurvey(
  ctx: ReadContext,
  rawInput: unknown,
): Promise<ProjectSurveyViewDto> {
  const input = parseQueryInput(ProjectFieldInput, rawInput, 'projects.survey.read');
  const project = await readableProject(ctx, input.entityId, input.projectId);
  const s = schema.surveys;
  const [survey] = await ctx.tx.select().from(s).where(eq(s.projectId, project.id)).limit(1);
  if (!survey) {
    return { survey: null, photos: [], engineerName: null, submittedByName: null };
  }
  const sp = schema.surveyPhotos;
  const photos = await ctx.tx
    .select()
    .from(sp)
    .where(and(eq(sp.surveyId, survey.id), isNull(sp.removedAt)))
    .orderBy(sp.addedAt, sp.id);
  const [captures, names] = await Promise.all([
    readCaptures(
      ctx,
      survey.entityId,
      photos.map((p) => p.fileId),
    ),
    namesOf(ctx, [survey.engineerId, survey.submittedBy]),
  ]);
  return ProjectSurveyViewDto.parse({
    survey: SurveyDto.parse({
      id: survey.id,
      entityId: survey.entityId,
      projectId: survey.projectId,
      kind: survey.kind,
      state: survey.state,
      answers: SurveyAnswersSchema.parse(survey.answersJson),
      engineerId: survey.engineerId,
      submittedAt: survey.submittedAt?.toISOString() ?? null,
      submittedBy: survey.submittedBy,
      updatedAt: survey.updatedAt.toISOString(),
    }),
    photos: photos.map((p) => ({
      id: p.id,
      entityId: p.entityId,
      projectId: p.projectId,
      surveyId: p.surveyId,
      fileId: p.fileId,
      requirementCode: p.requirementCode,
      addedBy: p.addedBy,
      addedAt: p.addedAt.toISOString(),
      removedAt: null,
      capture: captures.get(p.fileId) ?? null,
      canOpen: captures.has(p.fileId),
    })),
    engineerName: names.get(survey.engineerId) ?? null,
    submittedByName: survey.submittedBy === null ? null : (names.get(survey.submittedBy) ?? null),
  });
}

/** The Steps tab's handover line: the newest signature of the project, and how many there are. */
export async function readHandoverSignature(
  ctx: ReadContext,
  rawInput: unknown,
): Promise<HandoverSignatureViewDto> {
  const input = parseQueryInput(ProjectFieldInput, rawInput, 'projects.signature.read');
  const project = await readableProject(ctx, input.entityId, input.projectId);
  const g = schema.projectSignatures;
  const rows = await ctx.tx
    .select({ row: g, total: sql<number>`(count(*) over ())::int` })
    .from(g)
    .where(eq(g.projectId, project.id))
    .orderBy(desc(g.createdAt), desc(g.id))
    .limit(1);
  const newest = rows[0];
  if (!newest) return { signature: null, count: 0 };
  const { row } = newest;
  const [captures, names] = await Promise.all([
    readCaptures(ctx, row.entityId, [row.fileId]),
    namesOf(ctx, [row.recordedBy]),
  ]);
  return HandoverSignatureViewDto.parse({
    signature: {
      id: row.id,
      entityId: row.entityId,
      projectId: row.projectId,
      milestoneId: row.milestoneId,
      fileId: row.fileId,
      signerName: row.signerName,
      recordedBy: row.recordedBy,
      createdAt: row.createdAt.toISOString(),
      recordedByName: names.get(row.recordedBy) ?? null,
      capture: captures.get(row.fileId) ?? null,
      canOpen: captures.has(row.fileId),
    },
    count: newest.total,
  });
}

/**
 * D2's sheet: whether a delivered dispatch's arrival was recorded in the field app, by whom, and
 * the photo's place and time. Only the app sends a photo's place and time, and both arrival paths
 * take the recorder's own photo, so the photo says both. Null when the caller reads no arrival
 * photo of the dispatch.
 */
export async function readArrivalRecord(
  ctx: ReadContext,
  rawInput: unknown,
): Promise<ArrivalRecordDto | null> {
  const input = parseQueryInput(ArrivalRecordInput, rawInput, 'inventory.arrival.read');
  requireCompany(ctx, input.entityId);
  const d = schema.dispatches;
  const f = schema.files;
  const [row] = await ctx.tx
    .select({
      id: f.id,
      createdBy: f.createdBy,
      capturedAt: f.capturedAt,
      capturedLat: f.capturedLat,
      capturedLng: f.capturedLng,
      capturedAccuracyM: f.capturedAccuracyM,
    })
    .from(d)
    .innerJoin(f, and(eq(f.id, d.arrivalPhotoFileId), eq(f.entityId, d.entityId)))
    .where(and(eq(d.id, input.dispatchId), eq(d.entityId, input.entityId)))
    .limit(1);
  if (!row) return null;
  const inApp = row.capturedAt !== null;
  const names = inApp ? await namesOf(ctx, [row.createdBy]) : new Map<string, string>();
  return ArrivalRecordDto.parse({
    recordedInApp: inApp,
    recordedByName: names.get(row.createdBy) ?? null,
    capture: inApp ? captureOf(row) : null,
  });
}
