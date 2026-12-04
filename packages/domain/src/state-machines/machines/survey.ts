import type { SurveyState } from '@shakti/contracts';
import { defineMachine, type Guard } from '../define-machine';

export const SURVEY_STATES = ['open', 'submitted'] as const satisfies readonly SurveyState[];
export type SurveyEvent = 'start' | 'save' | 'photo.add' | 'photo.remove' | 'submit';

export interface SurveyRecord {
  state: SurveyState | null;
  /** The answers of the survey's kind still missing; none once every field is answered. */
  missing: readonly string[];
}

type G = Guard<SurveyRecord, Record<string, never>>;

const answered: G = {
  description: "every field of the survey's kind is answered (`survey_incomplete` names the rest)",
  check: (record) =>
    record.missing.length === 0
      ? undefined
      : { code: 'validation_failed', reason: 'survey_incomplete' },
};

/**
 * A project's site survey (F3, docs/03-roadmap-appendix/phase4.md §8.4, PRD FLD-01): the sizing
 * inputs of the project's kind, answered field by field on the phone, offline for days, with its
 * photos, then submitted once every field is answered. No reopen in Phase 4.
 */
export const surveyMachine = defineMachine<
  SurveyState,
  SurveyEvent,
  SurveyRecord,
  Record<string, never>
>({
  name: 'survey',
  title: 'Site survey',
  summary:
    '`surveys.state`, one row per project. Its answers merge field by field (`projects.survey.save`, `field_changed_at`); a submitted survey is final.',
  sources: ['BLUEPRINT §8.5, §16', 'PRD FLD-01', 'phase 4 design §8.4', 'DATABASE §6.6 `surveys`'],
  states: SURVEY_STATES,
  initial: 'open',
  terminal: ['submitted'],
  stored: { table: 'surveys', stateColumn: 'state', changedAtColumn: 'state_changed_at' },
  transitions: [
    {
      from: 'new',
      event: 'start',
      to: 'open',
      permission: 'projects.write',
      note: 'On a project in progress, by whoever writes it (a Field Engineer on their own job, `own`); the phone names the survey by its own id.',
    },
    {
      from: ['open'],
      event: 'save',
      to: 'open',
      permission: 'projects.write',
      effects: [
        {
          key: 'merge_fields',
          description:
            'each answer the person changed, as the phone dates it; one someone else changed later stays (`field_newer_on_server`)',
        },
      ],
    },
    {
      from: ['open'],
      event: 'photo.add',
      to: 'open',
      permission: 'projects.write',
      note: "The person's own checked survey photo; one tagged `site_photos` meets J3's requirement of the survey step.",
    },
    {
      from: ['open'],
      event: 'photo.remove',
      to: 'open',
      permission: 'projects.write',
      note: 'The photo is marked removed and kept.',
    },
    {
      from: ['open'],
      event: 'submit',
      to: 'submitted',
      permission: 'projects.write',
      guard: answered,
    },
  ],
});
