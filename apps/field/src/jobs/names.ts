import type { SyncScheduleSlotRecord } from '@shakti/contracts';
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
