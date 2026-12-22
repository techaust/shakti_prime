import {
  DomainError,
  ProjectSegmentSchema,
  SURVEY_FIELDS,
  SurveyAnswersSchema,
  SurveyDto,
  surveyKindOf,
  SurveyKindSchema,
  SurveyStateSchema,
  type SurveyField,
  type SurveyKind,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, eq } from 'drizzle-orm';
import type { CommandContext } from '../../command/context';
import type { SurveyRecord } from '../../state-machines/machines/survey';
import { lockProject, type ProjectRow } from './project-shared';

/**
 * What the survey commands share (F3, docs/03-roadmap-appendix/phase4.md §8.4): the project
 * locked as the caller may write it, in progress; its one survey, read under that lock; the machine's record of
 * it; and the DTO. A project has one survey (`surveys_project_unique`), whatever id the phone gave
 * it: two phones that started the survey of one job offline write the same survey, merged field by
 * field.
 */

export type SurveyRow = typeof schema.surveys.$inferSelect;

/** Every key a survey command's audit row records besides ids: never an answer's value. */
export const SURVEY_AUDIT_FIELDS = ['surveyState', 'surveyFields', 'requirementCode'] as const;

/** The project, locked, as the caller may write it, refused unless it is in progress. */
export async function activeProject(
  ctx: CommandContext,
  entityId: number,
  projectId: string,
): Promise<ProjectRow> {
  const row = await lockProject(ctx, entityId, projectId);
  if (row.state !== 'active') {
    throw new DomainError('conflict', 'the project is not in progress', {
      reason: 'survey_project_not_active',
    });
  }
  return row;
}

/** The kind of the project's survey. */
export function kindOf(project: ProjectRow): SurveyKind {
  return surveyKindOf(ProjectSegmentSchema.parse(project.segment));
}

/**
 * The project's survey, or undefined when none is started. Every survey command locks the project
 * first (`activeProject()`), so the survey is read under that lock: a submitted survey, which its
 * update policy no longer lets anyone lock, is still read, and refused by the machine.
 */
export async function readSurvey(
  ctx: CommandContext,
  project: ProjectRow,
): Promise<SurveyRow | undefined> {
  const s = schema.surveys;
  const [row] = await ctx.tx
    .select()
    .from(s)
    .where(and(eq(s.projectId, project.id), eq(s.entityId, project.entityId)))
    .limit(1);
  return row;
}

/** The project's survey, read under the project's lock; `survey_missing` when none is started. */
export async function requireSurvey(ctx: CommandContext, project: ProjectRow): Promise<SurveyRow> {
  const row = await readSurvey(ctx, project);
  if (!row) {
    throw new DomainError('not_found', 'the project has no survey', { reason: 'survey_missing' });
  }
  return row;
}

/** The answers a survey holds, as a plain object. */
export function answersOf(row: Pick<SurveyRow, 'answersJson'>): Record<string, unknown> {
  const value = row.answersJson;
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/** The fields of the survey's kind still unanswered, in the kind's order. */
export function missingFields(kind: SurveyKind, answers: Readonly<Record<string, unknown>>) {
  return SURVEY_FIELDS[kind].filter((field) => answers[field] === undefined);
}

/** The survey as the `survey` machine reads it. */
export function surveyRecordOf(row: SurveyRow | undefined): SurveyRecord {
  if (!row) return { state: null, missing: [] };
  const kind = SurveyKindSchema.parse(row.kind);
  return {
    state: SurveyStateSchema.parse(row.state),
    missing: missingFields(kind, answersOf(row)),
  };
}

/** A survey as its commands answer it. */
export function surveyDto(row: SurveyRow, newerOnServer?: readonly SurveyField[]): SurveyDto {
  return SurveyDto.parse({
    id: row.id,
    entityId: row.entityId,
    projectId: row.projectId,
    kind: row.kind,
    state: row.state,
    answers: SurveyAnswersSchema.parse(answersOf(row)),
    engineerId: row.engineerId,
    submittedAt: row.submittedAt?.toISOString() ?? null,
    submittedBy: row.submittedBy,
    updatedAt: row.updatedAt.toISOString(),
    ...(newerOnServer === undefined ? {} : { newerOnServer: [...newerOnServer] }),
  });
}
