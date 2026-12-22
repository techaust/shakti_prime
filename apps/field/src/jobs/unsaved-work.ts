import { claimUnsaved, type ClaimWork } from '../capture/capture';
import { keptDrafts } from '../capture/drafts';
import { t } from '../i18n';
import type { SyncEngine } from '../sync/engine';
import { SYNC_TABLES } from '../sync/schema';
import { stepName } from './today-screen';

/**
 * What the person has typed and not saved, in words: `Site survey, SS/PRJ/2026-27/0001`. It is no
 * change of theirs yet, so nothing sends it, and it leaves the phone when someone else signs in.
 */
export async function unsavedWork(engine: SyncEngine): Promise<string[]> {
  const records = async (table: string) =>
    (await engine.database.get(table).query().fetch()).map((r) => ({
      id: r.id,
      record: JSON.parse(String(r._getRaw('record'))) as Record<string, unknown>,
    }));
  const projects = await records(SYNC_TABLES.projects);
  const steps = await records(SYNC_TABLES.projectMilestones);
  const names: string[] = [];
  for (const { kind, projectId, value } of await keptDrafts(engine)) {
    const [form, stepKey] = kind.split(':');
    const no = projects.find((p) => p.id === projectId)?.record.projectNo;
    const ofJob = (name: string) => (typeof no === 'string' ? `${name}, ${no}` : name);
    if (form === 'claim') {
      if (claimUnsaved(value as ClaimWork)) names.push(t('expenses.claimTitle'));
    } else if (form === 'checklist' && stepKey !== undefined) {
      const step = steps.find(
        ({ record }) => record.projectId === projectId && record.key === stepKey,
      );
      const title = typeof step?.record.title === 'string' ? step.record.title : null;
      names.push(ofJob(t('checklist.title', { step: stepName({ key: stepKey, title }) })));
    } else if (form === 'arrival') names.push(ofJob(t('material.title')));
    else if (form === 'signature') names.push(ofJob(t('signature.title')));
    else names.push(ofJob(t('survey.title')));
  }
  return names;
}
