import {
  AddSurveyPhotoInput,
  DomainError,
  RemoveSurveyPhotoInput,
  SURVEY_PHOTO_REQUIREMENTS,
  SurveyPhotoDto,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, eq, isNull, notInArray } from 'drizzle-orm';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import { UNUSABLE_UPLOAD_STATUSES } from '../../files/own-upload';
import { transition } from '../../state-machines/define-machine';
import { surveyMachine } from '../../state-machines/machines/survey';
import { personActor } from './project-shared';
import {
  activeProject,
  requireSurvey,
  SURVEY_AUDIT_FIELDS,
  surveyRecordOf,
  type SurveyRow,
} from './survey-shared';

/**
 * The photos of a project's survey (F3, docs/03-roadmap-appendix/phase4.md §8.4): each the
 * person's own uploaded `survey_photo` (its upload completed and not refused by its checks), with its place and time on the file (`files.captured_*`),
 * added and removed only while the survey is open. A photo tagged `site_photos` meets J3's
 * requirement of that key on the survey step (`app.documents_missing()`); any other tag is
 * refused. People only.
 */

type PhotoRow = typeof schema.surveyPhotos.$inferSelect;

function photoDto(row: PhotoRow): SurveyPhotoDto {
  return SurveyPhotoDto.parse({
    id: row.id,
    entityId: row.entityId,
    projectId: row.projectId,
    surveyId: row.surveyId,
    fileId: row.fileId,
    requirementCode: row.requirementCode,
    addedBy: row.addedBy,
    addedAt: row.addedAt.toISOString(),
    removedAt: row.removedAt?.toISOString() ?? null,
  });
}

async function readPhoto(
  ctx: CommandContext,
  survey: SurveyRow,
  photoId: string,
): Promise<PhotoRow | undefined> {
  const sp = schema.surveyPhotos;
  const [row] = await ctx.tx
    .select()
    .from(sp)
    .where(and(eq(sp.id, photoId), eq(sp.surveyId, survey.id)))
    .limit(1);
  return row;
}

/** `projects.survey.photo.add`: the person's own uploaded survey photo on the open survey. */
export const addSurveyPhoto = defineCommand({
  name: 'projects.survey.photo.add',
  permission: 'projects.write',
  minScope: 'own',
  peopleOnly: true,
  input: AddSurveyPhotoInput,
  output: SurveyPhotoDto,
  auditFields: [...SURVEY_AUDIT_FIELDS],
  constraintReasons: {
    survey_photos_file_unique: 'survey_photo_file',
    // Never "not now": a phone would send it again for good, before all it made later.
    survey_photos_pkey: 'record_id_taken',
  },
  async handler(ctx, input) {
    const project = await activeProject(ctx, input.entityId, input.projectId);
    const survey = await requireSurvey(ctx, project);
    transition(surveyMachine, surveyRecordOf(survey), 'photo.add', {
      actor: personActor(ctx),
      now: ctx.now,
      params: {},
    });
    const requirement = input.requirementCode ?? null;
    if (
      requirement !== null &&
      !(SURVEY_PHOTO_REQUIREMENTS as readonly string[]).includes(requirement)
    ) {
      throw new DomainError('validation_failed', 'a survey photo meets site_photos only', {
        reason: 'survey_photo_requirement',
      });
    }
    const f = schema.files;
    const [file] = await ctx.tx
      .select({ id: f.id })
      .from(f)
      .where(
        and(
          eq(f.id, input.fileId),
          eq(f.entityId, project.entityId),
          eq(f.purpose, 'survey_photo'),
          notInArray(f.status, [...UNUSABLE_UPLOAD_STATUSES]),
          eq(f.createdBy, ctx.principal.id),
          isNull(f.deletedAt),
        ),
      )
      .limit(1);
    if (!file) {
      throw new DomainError('validation_failed', 'not the person’s own usable survey photo', {
        reason: 'survey_photo_file',
      });
    }
    const [row] = await ctx.tx
      .insert(schema.surveyPhotos)
      .values({
        id: input.photoId,
        entityId: project.entityId,
        surveyId: survey.id,
        projectId: project.id,
        fileId: input.fileId,
        requirementCode: requirement,
        addedBy: ctx.principal.id,
        addedAt: ctx.now,
      })
      .returning();
    if (!row) throw new DomainError('internal', 'survey photo insert returned no row');
    ctx.audit({
      aggregateType: 'survey_photo',
      aggregateId: row.id,
      entityId: row.entityId,
      after: { surveyState: survey.state, requirementCode: requirement },
    });
    return photoDto(row);
  },
});

/** `projects.survey.photo.remove`: a photo of the open survey, marked removed and kept. */
export const removeSurveyPhoto = defineCommand({
  name: 'projects.survey.photo.remove',
  permission: 'projects.write',
  minScope: 'own',
  peopleOnly: true,
  input: RemoveSurveyPhotoInput,
  output: SurveyPhotoDto,
  auditFields: [...SURVEY_AUDIT_FIELDS],
  async handler(ctx, input) {
    const project = await activeProject(ctx, input.entityId, input.projectId);
    const survey = await requireSurvey(ctx, project);
    transition(surveyMachine, surveyRecordOf(survey), 'photo.remove', {
      actor: personActor(ctx),
      now: ctx.now,
      params: {},
    });
    const photo = await readPhoto(ctx, survey, input.photoId);
    if (!photo) {
      throw new DomainError('not_found', 'survey photo not found', {
        reason: 'survey_photo_missing',
      });
    }
    if (photo.removedAt !== null) return photoDto(photo);
    const sp = schema.surveyPhotos;
    const [row] = await ctx.tx
      .update(sp)
      .set({ removedAt: ctx.now, removedBy: ctx.principal.id })
      .where(and(eq(sp.id, photo.id), isNull(sp.removedAt)))
      .returning();
    if (!row) {
      throw new DomainError('not_found', 'survey photo not found', {
        reason: 'survey_photo_missing',
      });
    }
    ctx.audit({
      aggregateType: 'survey_photo',
      aggregateId: row.id,
      entityId: row.entityId,
      before: { requirementCode: photo.requirementCode },
      after: {},
    });
    return photoDto(row);
  },
});
