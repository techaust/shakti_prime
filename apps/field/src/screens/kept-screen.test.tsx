import logger from '@nozbe/watermelondb/utils/common/logger';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { Api } from '../auth/api';
import { createSession } from '../auth/session';
import { SessionProvider } from '../auth/session-context';
import { recordCheckIn } from '../capture/check-in';
import { t } from '../i18n';
import { createSyncEngine, type SyncEngine } from '../sync/engine';
import { SyncEngineProvider } from '../sync/sync-context';
import { fakeApi } from '../test/fake-api';
import {
  ENTITY,
  fakeOffice,
  officeId,
  PERSON,
  projectRecord,
  siteRecord,
  stepRecord,
} from '../test/fake-office';
import { memoryDatabase } from '../test/memory-database';
import { UploadHandleProvider } from '../uploads/upload-context';
import type { Uploader, UploadStatus } from '../uploads/uploader';
import { KeptScreen } from './kept-screen';

// What the phone keeps for the office: each change by what it is and its job, each photo by what it
// is of, and where each stands, read from the phone alone. The office's clock stands at 11:30 in
// India on 28-11-2026.

logger.silence();
const COLD_START_MS = 20_000;
const JOB = 'Bhanwar Lal, Kishangarh';
let n = 0;

/** An uploader that only reports a status the test sets. */
function statusOnly() {
  let status: UploadStatus = { waiting: 0, oldestTakenAt: null, sending: null, landed: new Set() };
  const listeners = new Set<() => void>();
  const uploader = {
    getStatus: () => status,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  } as unknown as Uploader;
  return {
    uploader,
    set: (patch: Partial<UploadStatus>) =>
      act(() => {
        status = { ...status, ...patch };
        for (const listener of listeners) listener();
      }),
  };
}

async function phone() {
  const office = fakeOffice();
  const [siteId, projectId, stepId] = [officeId(), officeId(), officeId()];
  office.put('customer_sites', siteId, siteRecord(officeId()));
  office.put('projects', projectId, projectRecord(siteId));
  office.put('project_milestones', stepId, stepRecord(projectId, 1, 'install'));
  n += 1;
  const engine = createSyncEngine(memoryDatabase(`kept-${String(n)}`), office.transport(PERSON), {
    owner: PERSON,
    now: office.now,
  });
  await engine.syncOnce();
  const step = () =>
    engine.enqueue({
      recordId: stepId,
      collection: 'project_milestones',
      name: 'projects.milestone.complete',
      input: { entityId: ENTITY, projectId, milestoneKey: 'install' },
    });
  return { office, engine, projectId, stepId, step };
}

const checkIn = (engine: SyncEngine) =>
  recordCheckIn(engine, {
    type: 'office_in',
    entityId: ENTITY,
    photo: {
      uri: 'file:///photos/selfie.jpg',
      contentType: 'image/jpeg',
      size: 120_000,
      sha256: 'f'.repeat(64),
    },
    position: undefined,
    at: '2026-11-28T03:42:00.000Z',
  });

function view(engine: SyncEngine, props: Partial<Parameters<typeof KeptScreen>[0]> = {}) {
  const upload = statusOnly();
  const kicked: (boolean | undefined)[] = [];
  const page = (more: Partial<Parameters<typeof KeptScreen>[0]> = {}) => (
    <SessionProvider session={createSession(fakeApi() as unknown as Api)}>
      <SyncEngineProvider value={engine}>
        <UploadHandleProvider
          value={{
            uploader: upload.uploader,
            kick: (force) => {
              kicked.push(force);
            },
          }}
        >
          <KeptScreen
            onBack={() => undefined}
            onToCheck={() => undefined}
            now={() => new Date('2026-11-28T06:00:00.000Z')}
            {...props}
            {...more}
          />
        </UploadHandleProvider>
      </SyncEngineProvider>
    </SessionProvider>
  );
  return { upload, kicked, page };
}

describe('Kept on this phone', () => {
  it(
    'names each change and each photo with its job, its hour and where it stands, and no id',
    async () => {
      const { office, engine, step } = await phone();
      office.setOnline(false);
      await checkIn(engine);
      const [taken] = (await engine.waitingCommands())[0]?.photos ?? [];
      await step();
      await engine.syncOnce();
      const { upload, page } = view(engine);
      await render(page());
      const heads = await screen.findByText(
        new RegExp(
          t('kept.sub', {
            changes: t('kept.changes', { count: 2 }),
            photos: t('kept.photos', { count: 1 }),
          }),
        ),
      );
      expect(heads).toBeTruthy();
      expect(screen.getByText(t('kept.safeOffline'))).toBeTruthy();
      const said = screen
        .getAllByLabelText(new RegExp(`, ${t('kept.waits')}$`))
        .map((row) => row.props.accessibilityLabel as string);
      expect(said).toEqual([
        `${t('conflicts.commands.checkIn')}, ${t('checkIn.atOffice')}, 11:30, 1 photo, ${t('kept.waits')}`,
        `Installation marked done, ${JOB}, 11:30, ${t('kept.waits')}`,
        `${t('kept.purposes.attendance_selfie')}, ${t('checkIn.atOffice')}, 09:12, ${t('kept.waits')}`,
      ]);
      expect(JSON.stringify(screen.toJSON())).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}/);

      // The photo going now says how far it is, and its change is going with it.
      await upload.set({ sending: { photoId: taken ?? '', sent: 60_000, total: 120_000 } });
      expect(screen.getByText(t('kept.percent', { percent: 50 }))).toBeTruthy();
      expect(screen.getAllByLabelText(new RegExp(`, ${t('kept.sending')}$`))).toHaveLength(2);
    },
    COLD_START_MS,
  );

  it('shows what went as sent until the person leaves, and one that came back as to check', async () => {
    const { office, engine, stepId, projectId, step } = await phone();
    office.setOnline(false);
    await step();
    await engine.enqueue({
      recordId: projectId,
      collection: 'projects',
      name: 'other.command.name',
      input: { entityId: ENTITY, projectId },
    });
    const { kicked, page } = view(engine);
    const app = await render(page());
    await screen.findByText(t('kept.safeOnline'));
    office.setOnline(true);
    office.put('project_milestones', stepId, {
      ...stepRecord(projectId, 1, 'install'),
      state: 'skipped',
    });
    await fireEvent.press(screen.getByRole('button', { name: t('sync.retry') }));
    expect(kicked).toEqual([true]);
    await waitFor(() => {
      expect(screen.getAllByLabelText(new RegExp(`, ${t('kept.toCheck')}$`))).not.toHaveLength(0);
    });
    expect(await screen.findByText(t('kept.emptyTitle'))).toBeTruthy();
    expect(screen.queryByRole('button', { name: t('sync.retry') })).toBeNull();
    await app.rerender(page({ shown: false }));
    await app.rerender(page());
    await screen.findByText(t('kept.emptyTitle'));
    expect(screen.queryByText(t('kept.changesTitle'))).toBeNull();
  });

  it('with nothing kept, says that all was sent, or leads to what came back', async () => {
    const { office, engine, stepId, projectId, step } = await phone();
    const first = await render(view(engine).page());
    expect(await screen.findByText(t('kept.emptyBody'))).toBeTruthy();
    await first.unmount();
    await step();
    office.put('project_milestones', stepId, {
      ...stepRecord(projectId, 1, 'install'),
      state: 'skipped',
    });
    await engine.syncOnce();
    const onToCheck = jest.fn();
    await render(view(engine, { onToCheck }).page());
    expect(await screen.findByText(t('kept.emptyCheck', { count: 1 }))).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: t('conflicts.title') }));
    expect(onToCheck).toHaveBeenCalledTimes(1);
  });

  it('names the place it was opened from on its way back', async () => {
    const { engine } = await phone();
    for (const [from, label] of [
      [undefined, 'tabs.today'],
      ['settings', 'tabs.settings'],
      ['conflicts', 'tabs.conflicts'],
    ] as const) {
      const onBack = jest.fn();
      const app = await render(view(engine, { from, onBack }).page());
      await screen.findByText(t('kept.emptyBody'));
      await fireEvent.press(screen.getByRole('button', { name: new RegExp(t(label)) }));
      expect(onBack).toHaveBeenCalledTimes(1);
      await app.unmount();
    }
  });
});
