import { claimUnsaved, type ClaimWork } from '../capture/capture';
import type { ArrivalDraft } from '../capture/draft-kinds';
import { keptDrafts } from '../capture/drafts';
import { t } from '../i18n';
import type { SyncEngine } from '../sync/engine';
import { arrivalState, localSurvey, readJobRecords, stepsOf, stepState } from './job-records';
import { stepName } from './today-screen';

/**
 * What the person has typed and not saved, in words: `Site survey, SS/PRJ/2026-27/0001`. It is no
 * change of theirs yet, so nothing sends it, and it leaves the phone when someone else signs in.
 * Only what can still be opened and saved is named: not a survey someone else submitted, a closed
 * step, a delivery that arrived, or a job that left the person's work.
 */
export async function unsavedWork(engine: SyncEngine): Promise<string[]> {
  const records = await readJobRecords(engine);
  const names: string[] = [];
  for (const { kind, projectId, value } of await keptDrafts(engine)) {
    const [form, stepKey] = kind.split(':');
    if (form === 'claim') {
      if (claimUnsaved(value as ClaimWork)) names.push(t('expenses.claimTitle'));
      continue;
    }
    const project = records.projects.find((p) => p.id === projectId);
    if (project === undefined) continue;
    const steps = stepsOf(records, project.id);
    const ofJob = (name: string) => names.push(`${name}, ${project.projectNo}`);
    if (form === 'survey') {
      const survey = localSurvey(records, project.id);
      if (survey.state === 'open' && !survey.submitWaiting) ofJob(t('survey.title'));
    } else if (form === 'checklist') {
      const step = steps.find((s) => s.key === stepKey);
      if (step !== undefined && stepState(records, project, step).canFill) {
        ofJob(t('checklist.title', { step: stepName(step) }));
      }
    } else if (form === 'arrival') {
      const taken = value as ArrivalDraft;
      const open = records.material.some(
        (d) => taken[d.id] !== undefined && arrivalState(records, project, d).canRecord,
      );
      if (open) ofJob(t('material.title'));
    } else if (steps.some((s) => s.key === 'handover')) ofJob(t('signature.title'));
  }
  return names;
}
