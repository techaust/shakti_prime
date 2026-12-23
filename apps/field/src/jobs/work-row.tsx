import { useDraft } from '../capture/drafts';
import type { ChecklistDraft, SurveyDraft } from '../capture/draft-kinds';
import { OpenRow, StateLabel, type IconName, type StateTone } from '../components/ui';
import { dayOf, whenOf } from '../dates';
import { t } from '../i18n';
import { useSyncEngine } from '../sync/sync-context';
import { answeredCount, earlierAnswers, formOf, NOTHING_ANSWERED } from './checklist-answers';
import type { Work } from './job-line';
import { arrivalState, checklistOf, localSurvey, stepState, type JobRecords } from './job-records';
import { checklistName, deliveryName } from './names';
import { signedOnPhone } from './next-work';
import { SURVEY_FIELDS, surveyLeft } from './survey-answers';

interface WorkRowProps {
  records: JobRecords;
  project: JobRecords['projects'][number];
  now: Date;
  onPress: () => void;
}

/** A state in a word, with its icon, for the row and for a screen reader. */
const stateOf = (words: string, tone: StateTone, icon: IconName) => ({
  words,
  label: (
    <StateLabel tone={tone} icon={icon}>
      {words}
    </StateLabel>
  ),
});

/** A piece of a job's work under its step: what it is, how far it is, and the way into it. */
export function WorkRow({ work, ...props }: WorkRowProps & { work: Work }) {
  switch (work.kind) {
    case 'survey':
      return <SurveyRow {...props} />;
    case 'checklist':
      return <ChecklistRow {...props} step={work.step} />;
    case 'delivery':
      return <DeliveryRow {...props} delivery={work.delivery} />;
    case 'signature':
      return <SignatureRow {...props} />;
    case 'material':
      return <OpenRow icon="dispatch" title={t('material.title')} onPress={props.onPress} />;
  }
}

const answered = (done: number, total: number): string =>
  done === 0 ? t('jobs.notStarted') : t('jobs.answered', { done, total });

const NOTHING_TYPED: SurveyDraft = {};

function SurveyRow({ records, project, now, onPress }: WorkRowProps) {
  const engine = useSyncEngine();
  const typed = useDraft(engine, 'survey', project.id, NOTHING_TYPED).value;
  const survey = localSurvey(records, project.id);
  const total = SURVEY_FIELDS[survey.kind].length;
  const sent = survey.state === 'submitted';
  return (
    <OpenRow
      icon="survey"
      title={t('survey.title')}
      detail={
        sent
          ? survey.submittedAt === null
            ? undefined
            : t('jobs.submittedOn', { when: whenOf(survey.submittedAt, now) })
          : survey.submitWaiting
            ? t('jobs.waitsToGo')
            : answered(total - surveyLeft(survey, typed).length, total)
      }
      state={
        sent || survey.submitWaiting
          ? stateOf(t('survey.state'), 'success', 'done')
          : undefined
      }
      onPress={onPress}
    />
  );
}

function ChecklistRow({
  records,
  project,
  step,
  now,
  onPress,
}: WorkRowProps & { step: Extract<Work, { kind: 'checklist' }>['step'] }) {
  const engine = useSyncEngine();
  const kept = useDraft<ChecklistDraft>(
    engine,
    `checklist:${step.key}`,
    project.id,
    NOTHING_ANSWERED,
  ).value;
  const checklist = checklistOf(records, project.id, step.key);
  const { inspections, waiting, canFill } = stepState(records, project, step);
  const last = inspections[0];
  const items = checklist?.items ?? [];
  const form =
    checklist === undefined ? kept : formOf(kept, earlierAnswers(checklist, last, engine.owner));
  const back = !waiting && last?.state === 'rejected';
  return (
    <OpenRow
      icon="checklist"
      title={checklistName(step)}
      detail={
        waiting
          ? t('jobs.waitsToGo')
          : last !== undefined && last.state !== 'rejected'
            ? t('jobs.sentOn', { when: whenOf(last.submittedAt, now) })
            : canFill
              ? answered(answeredCount(items, form), items.length)
              : undefined
      }
      state={
        waiting || last?.state === 'submitted'
          ? stateOf(t('checklist.states.submitted'), 'info', 'waits')
          : back
            ? stateOf(t('checklist.states.rejected'), 'danger', 'needsYou')
            : last?.state === 'signed_off'
              ? stateOf(t('checklist.states.signed_off'), 'success', 'done')
              : undefined
      }
      onPress={onPress}
    />
  );
}

function DeliveryRow({
  records,
  project,
  delivery,
  onPress,
}: WorkRowProps & { delivery: JobRecords['material'][number] }) {
  const { arrival } = arrivalState(records, project, delivery);
  const arrived = delivery.state === 'delivered' || arrival !== undefined;
  return (
    <OpenRow
      icon="dispatch"
      title={deliveryName(delivery)}
      detail={
        arrival !== undefined
          ? t('jobs.waitsToGo')
          : t('material.items', { count: delivery.lines.length })
      }
      state={
        arrived
          ? stateOf(t('material.delivered'), 'success', 'done')
          : stateOf(t('material.inTransit'), 'info', 'waits')
      }
      onPress={onPress}
    />
  );
}

function SignatureRow({ records, project, onPress }: WorkRowProps) {
  const signed = signedOnPhone(records, project.id);
  return (
    <OpenRow
      icon="sign"
      title={t('signature.title')}
      detail={
        signed === undefined
          ? t('jobs.notSigned')
          : signed.signerName === undefined
            ? t('jobs.signedOn', { day: dayOf(signed.recordedAt) })
            : t('jobs.signedBy', { name: signed.signerName })
      }
      state={
        signed === undefined
          ? undefined
          : signed.state === 'waiting'
            ? stateOf(t('uploads.waiting'), 'info', 'waits')
            : stateOf(t('uploads.sent'), 'success', 'done')
      }
      onPress={onPress}
    />
  );
}
