import { rupees, moneyText, sumOf, type DraftLine } from '../capture/capture';
import { dayOf } from '../dates';
import { t } from '../i18n';
import type { JobRecords } from '../jobs/job-records';
import { checklistName, jobName, stepName } from '../jobs/names';
import { commandTitle } from './describe';
import { madeAt } from './uuid';

/** A change the person made, as the outbox holds it. */
export interface Change {
  name: string;
  recordId: string;
  input: Record<string, unknown>;
}

/** The project a change is for: named in it, or that of its visit, its delivery or its site. */
export function projectOf({ input, recordId }: Change, records: JobRecords) {
  const id =
    typeof input.projectId === 'string'
      ? input.projectId
      : (records.slots.find((s) => s.id === (input.slotId ?? recordId))?.projectId ??
        records.material.find((m) => m.id === input.dispatchId)?.projectId ??
        records.projects.find((p) => p.siteId === (input.siteId ?? recordId))?.id);
  return records.projects.find((p) => p.id === id);
}

/** What the person did, a checklist and a step by their own names: `Installation checklist`. */
export function changeTitle(change: Change, records: JobRecords): string {
  const { name, input } = change;
  const project = projectOf(change, records);
  const step = records.milestones.find(
    (m) => m.projectId === project?.id && m.key === input.milestoneKey,
  );
  if (step !== undefined && name === 'projects.qc.submit') return checklistName(step);
  if (step !== undefined && name === 'projects.milestone.complete') {
    return t('conflicts.stepDone', { step: stepName(step) });
  }
  return t(commandTitle(name, input));
}

/** What a change was about, whether it was made or not: a step by its name alone, `Installation`. */
export function changeSubject(change: Change, records: JobRecords): string {
  const project = projectOf(change, records);
  const step =
    change.name === 'projects.milestone.complete'
      ? records.milestones.find(
          (m) => m.projectId === project?.id && m.key === change.input.milestoneKey,
        )
      : undefined;
  return step === undefined ? changeTitle(change, records) : stepName(step);
}

/** What a change is for: its customer and place, a claim's day and total, or the office. */
export function changePlace(change: Change, records: JobRecords): string | undefined {
  const { name, input } = change;
  if (name.startsWith('finance.expense.claim.')) {
    const day = dayOf(madeAt(String(input.id)));
    const lines = input.lines as readonly Pick<DraftLine, 'amount'>[] | undefined;
    return lines === undefined
      ? t('expenses.claimOf', { day })
      : t('kept.claim', {
          day,
          total: rupees(sumOf(lines.flatMap((l) => moneyText(l.amount) ?? []))),
        });
  }
  const project = projectOf(change, records);
  if (project !== undefined) return jobName(project);
  return name === 'hr.attendance.check_in' ? t('checkIn.atOffice') : undefined;
}
