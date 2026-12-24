import {
  DomainError,
  SaveSurveyInput,
  SubmitSurveyInput,
  SURVEY_EDIT_FIELDS,
  surveyEditsOf,
  SurveyDto,
  type SurveyField,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { eq } from 'drizzle-orm';
import { defineCommand } from '../../command/define-command';
import { transition } from '../../state-machines/define-machine';
import { surveyMachine } from '../../state-machines/machines/survey';
import { fieldStamps, fieldsNewerOnServer, sameValue } from '../../sync/conflicts';
import { personActor } from './project-shared';
import {
  activeProject,
  answersOf,
  kindOf,
  readSurvey,
  missingFields,
  requireSurvey,
  SURVEY_AUDIT_FIELDS,
  surveyDto,
  surveyRecordOf,
} from './survey-shared';

/**
 * A project's site survey (F3, docs/03-roadmap-appendix/phase4.md §8.4, docs/runs/phase4/
 * f3-field-jobs.md point 5), filled on the phone, offline for days, by whoever writes the project
 * (a Field Engineer on their own job, `own`). People only; the database holds the same line
 * (`app.surveys_guard()`). An audit row names the fields that changed, never an answer.
 */

/** The answers as they are stored: a field the person emptied has none. */
function answered(answers: Readonly<Record<string, unknown>>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(answers).filter(([, answer]) => answer !== null));
}

/**
 * `projects.survey.save`: starts the project's survey on the phone's id, or edits it while it is
 * open, under the survey's lock. Only the fields the person changed (`editedAt`) are written; one
 * someone else changed later on the server stays as it is and is named in `newerOnServer`, as
 * `crm.site.upsert` merges a site. A field sent as null is emptied: it leaves the answers, and its
 * time is stamped as any change's (`app.surveys_stamp_fields()`). A time after the server's own counts as the server's.
 */
export const saveSurvey = defineCommand({
  name: 'projects.survey.save',
  permission: 'projects.write',
  minScope: 'own',
  peopleOnly: true,
  input: SaveSurveyInput,
  output: SurveyDto,
  auditFields: [...SURVEY_AUDIT_FIELDS],
  async handler(ctx, input) {
    const project = await activeProject(ctx, input.entityId, input.projectId);
    const kind = kindOf(project);
    const parsed = surveyEditsOf(kind).safeParse(input.answers);
    if (!parsed.success) {
      throw new DomainError('validation_failed', `answers of another kind than ${kind}`, {
        reason: 'survey_kind_mismatch',
      });
    }
    const sent = parsed.data as Record<string, unknown>;
    const named = SURVEY_EDIT_FIELDS.filter(
      (field) => input.editedAt[field] !== undefined && sent[field] !== undefined,
    );
    const existing = await readSurvey(ctx, project);
    const event = existing ? 'save' : 'start';
    transition(surveyMachine, surveyRecordOf(existing), event, {
      actor: personActor(ctx),
      now: ctx.now,
      params: {},
    });
    const s = schema.surveys;

    if (!existing) {
      const answers = answered(Object.fromEntries(named.map((field) => [field, sent[field]])));
      const [row] = await ctx.tx
        .insert(s)
        .values({
          id: input.surveyId,
          entityId: project.entityId,
          projectId: project.id,
          kind,
          engineerId: ctx.principal.id,
          answersJson: answers,
          state: 'open',
          stateChangedAt: ctx.now,
          createdBy: ctx.principal.id,
        })
        .returning();
      if (!row) throw new DomainError('internal', 'survey insert returned no row');
      ctx.audit({
        aggregateType: 'survey',
        aggregateId: row.id,
        entityId: row.entityId,
        after: { surveyState: row.state, surveyFields: [...named] },
      });
      return surveyDto(row, []);
    }

    // An edit naming no field it carries would change nothing and still answer as made, so the
    // phone would drop the person's edit unseen: it is refused, and the phone shows the refusal.
    if (named.length === 0) {
      throw new DomainError('validation_failed', 'a survey edit names no field it changed', {
        reason: 'survey_edit_no_fields',
      });
    }
    const current = answersOf(existing);
    const editedAt: Record<string, string | undefined> = input.editedAt;
    const newer = fieldsNewerOnServer({
      sent: Object.fromEntries(named.map((field) => [field, sent[field]])),
      server: current,
      stamps: fieldStamps(existing.fieldChangedAt),
      editedAt,
      personId: ctx.principal.id,
      now: ctx.now,
    }) as SurveyField[];
    const changed = named.filter(
      (field) => !newer.includes(field) && !sameValue(sent[field], current[field]),
    );
    if (changed.length === 0) return surveyDto(existing, newer);
    const answers = answered({
      ...current,
      ...Object.fromEntries(changed.map((field) => [field, sent[field]])),
    });
    const [row] = await ctx.tx
      .update(s)
      .set({ answersJson: answers, updatedBy: ctx.principal.id })
      .where(eq(s.id, existing.id))
      .returning();
    if (!row) {
      throw new DomainError('not_found', 'survey not found', { reason: 'survey_missing' });
    }
    ctx.audit({
      aggregateType: 'survey',
      aggregateId: row.id,
      entityId: row.entityId,
      before: { surveyFields: [] },
      after: { surveyFields: [...changed] },
    });
    return surveyDto(row, newer);
  },
});

/**
 * `projects.survey.submit`: the open survey, once every field of its kind is answered
 * (`survey_incomplete` names the rest). A submitted survey is final in Phase 4.
 */
export const submitSurvey = defineCommand({
  name: 'projects.survey.submit',
  permission: 'projects.write',
  minScope: 'own',
  peopleOnly: true,
  input: SubmitSurveyInput,
  output: SurveyDto,
  auditFields: [...SURVEY_AUDIT_FIELDS],
  async handler(ctx, input) {
    const project = await activeProject(ctx, input.entityId, input.projectId);
    const existing = await requireSurvey(ctx, project);
    try {
      transition(surveyMachine, surveyRecordOf(existing), 'submit', {
        actor: personActor(ctx),
        now: ctx.now,
        params: {},
      });
    } catch (error) {
      if (error instanceof DomainError && error.details?.reason === 'survey_incomplete') {
        throw new DomainError(error.code, error.message, {
          ...error.details,
          missing: missingFields(kindOf(project), answersOf(existing)),
        });
      }
      throw error;
    }
    const s = schema.surveys;
    const [row] = await ctx.tx
      .update(s)
      .set({
        state: 'submitted',
        stateChangedAt: ctx.now,
        submittedAt: ctx.now,
        submittedBy: ctx.principal.id,
        updatedBy: ctx.principal.id,
      })
      .where(eq(s.id, existing.id))
      .returning();
    if (!row) {
      throw new DomainError('not_found', 'survey not found', { reason: 'survey_missing' });
    }
    ctx.audit({
      aggregateType: 'survey',
      aggregateId: row.id,
      entityId: row.entityId,
      before: { surveyState: existing.state },
      after: { surveyState: row.state },
    });
    return surveyDto(row);
  },
});
