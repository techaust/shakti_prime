import logger from '@nozbe/watermelondb/utils/common/logger';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { t } from '../i18n';
import { memoryDatabase } from '../test/memory-database';
import { createSyncEngine, type SyncEngine } from '../sync/engine';
import { SyncEngineProvider } from '../sync/sync-context';
import {
  ENTITY,
  fakeOffice,
  milestoneRecord,
  officeId,
  PERSON,
  projectRecord,
  siteRecord,
} from '../test/fake-office';
import { ConflictsScreen } from './conflicts-screen';

// The Conflicts screen (ADR 0012): each change the office did not make as sent, with both versions
// and the person's choice; nothing leaves the phone until they choose.

logger.silence();
const COLD_START_MS = 20_000;
let n = 0;

async function phoneWithConflicts(): Promise<SyncEngine> {
  const office = fakeOffice();
  const siteId = officeId();
  const projectId = officeId();
  const stepId = officeId();
  office.put('customer_sites', siteId, siteRecord(officeId()));
  office.put('projects', projectId, projectRecord(siteId));
  office.put('project_milestones', stepId, milestoneRecord(projectId, 1));
  n += 1;
  const engine = createSyncEngine(memoryDatabase(`screen-${String(n)}`), office.transport(PERSON), {
    owner: PERSON,
    now: office.now,
  });
  await engine.syncOnce();
  await engine.enqueue({
    recordId: stepId,
    collection: 'project_milestones',
    name: 'projects.milestone.complete',
    input: { entityId: ENTITY, projectId, milestoneKey: 'step_1' },
  });
  await engine.enqueue({
    recordId: siteId,
    collection: 'customer_sites',
    name: 'crm.site.upsert',
    input: { entityId: ENTITY, accountId: officeId(), siteId, type: 'borewell', village: 'Mine' },
    edited: ['village'],
  });
  office.advance(60_000);
  office.put('project_milestones', stepId, { ...milestoneRecord(projectId, 1), state: 'done' });
  office.editSite(siteId, { village: 'Theirs' });
  await engine.syncOnce();
  return engine;
}

describe('the Conflicts screen', () => {
  it(
    'shows each change with both versions, and keeps it until the person chooses',
    async () => {
      const engine = await phoneWithConflicts();
      await render(
        <SyncEngineProvider value={engine}>
          <ConflictsScreen />
        </SyncEngineProvider>,
      );
      expect(await screen.findByText(t('conflicts.commands.completeStep'))).toBeOnTheScreen();
      // Both sides hold it done: it says so, and offers nothing to compare.
      expect(screen.getByText(t('conflicts.reasons.step_already_done'))).toBeOnTheScreen();
      expect(
        screen.queryByText(`${t('conflicts.yours')}: ${t('conflicts.states.done')}`),
      ).toBeNull();
      expect(screen.getByText(t('conflicts.commands.editSite'))).toBeOnTheScreen();
      expect(screen.getByText(t('conflicts.reasons.field_newer_on_server'))).toBeOnTheScreen();
      expect(screen.getByText(`${t('conflicts.yours')}: Mine`)).toBeOnTheScreen();
      expect(screen.getByText(`${t('conflicts.office')}: Theirs`)).toBeOnTheScreen();

      // The step: seen, and the office's kept. The site: the person sends theirs again.
      await fireEvent.press(screen.getByRole('button', { name: t('conflicts.dismiss') }));
      await waitFor(() => {
        expect(screen.queryByText(t('conflicts.commands.completeStep'))).toBeNull();
      });
      await fireEvent.press(screen.getByRole('button', { name: t('conflicts.keep') }));
      await waitFor(() => {
        expect(screen.getByText(t('conflicts.emptyTitle'))).toBeOnTheScreen();
      });
      expect(engine.getStatus()).toMatchObject({ waiting: 1, toCheck: 0 });
    },
    COLD_START_MS,
  );
});
