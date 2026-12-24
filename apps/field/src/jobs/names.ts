import type { SyncScheduleSlotRecord } from '@shakti/contracts';
import { dayKey, dayOf, hourOf, whole } from '../dates';
import { t, type MessageKey } from '../i18n';
import type { JobRecords } from './job-records';

/** A step's name: the Executive's words, or the default step's from the catalogue. */
export function stepName(step: { key: string; title: string | null } | undefined): string {
  if (step === undefined) return '';
  if (step.title !== null) return step.title;
  const key = `jobs.stepNames.${step.key}` as MessageKey;
  const named = t(key);
  return named === key ? step.key : named;
}

/** What a visit is for: its step's name, or the subsidy stage's for a PM Surya Ghar project. */
export function visitName(
  slot: Pick<SyncScheduleSlotRecord, 'subsidyStage'>,
  step: { key: string; title: string | null } | undefined,
): string {
  return slot.subsidyStage === null ? stepName(step) : t(`jobs.stageNames.${slot.subsidyStage}`);
}

type Named = Pick<JobRecords['projects'][number], 'customerName' | 'village' | 'projectNo'>;

/** A job as people name it: the customer and their village, or its number when it has neither. */
export function jobName(project: Named | undefined): string {
  if (project === undefined) return '';
  const named = [project.customerName, project.village].filter((v) => v !== null).join(', ');
  return named === '' ? project.projectNo : named;
}

/** Whose job a piece of work is for, under its title: the customer, the place and the number. */
export const jobLine = (project: Named): string => {
  const name = jobName(project);
  return name === project.projectNo
    ? whole(name)
    : t('jobs.line', { name, number: whole(project.projectNo) });
};

/** The way back from a job's work: to the job, by its customer. */
export const backToJob = (project: Named): { label: string; name: string } => {
  const label = project.customerName ?? project.projectNo;
  return { label, name: t('jobs.backTo', { place: label }) };
};

/** When a visit is: `Today, 12:00 to 14:00`, or with its day. */
export function visitWhen(
  slot: Pick<SyncScheduleSlotRecord, 'startsAt' | 'endsAt'>,
  now: Date,
): string {
  const hours = { start: hourOf(slot.startsAt), end: hourOf(slot.endsAt) };
  return dayKey(slot.startsAt) === dayKey(now)
    ? t('jobs.visitToday', hours)
    : t('jobs.visitAt', { date: dayOf(slot.startsAt), ...hours });
}

/** A step's checklist, by its step: `Installation checklist`. */
export const checklistName = (step: { key: string; title: string | null } | undefined): string =>
  t('checklist.title', { step: stepName(step) });

/** A delivery as people name it. */
export const deliveryName = (delivery: { dispatchNo: number }): string =>
  t('material.delivery', { number: delivery.dispatchNo });
