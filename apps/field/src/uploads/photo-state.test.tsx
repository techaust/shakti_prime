import { act, render, screen } from '@testing-library/react-native';
import { recordCheckIn } from '../capture/check-in';
import { t } from '../i18n';
import { createSyncEngine } from '../sync/engine';
import { SYNC_TABLES } from '../sync/schema';
import { SyncEngineProvider } from '../sync/sync-context';
import { PERSON, ENTITY, fakeOffice } from '../test/fake-office';
import { memoryDatabase } from '../test/memory-database';
import { PhotoState } from './photo-state';
import { UploadHandleProvider } from './upload-context';
import type { UploadStatus, Uploader } from './uploader';

// F5: the line beside a photo reads its row again when its own sending starts or ends or it lands,
// not at each byte another photo sends (docs/runs/phase4/f5-uploads-push.md, the review's point 10).

/** An uploader that only reports a status the test sets. */
function statusOnly() {
  let status: UploadStatus = { waiting: 1, oldestTakenAt: null, sending: null, landed: new Set() };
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
    set(patch: Partial<UploadStatus>) {
      status = { ...status, ...patch };
      for (const listener of listeners) listener();
    },
  };
}

it('reads its row only when its own photo starts, ends or lands', async () => {
  const engine = createSyncEngine(memoryDatabase('photo-state'), fakeOffice().transport(), {
    owner: PERSON,
  });
  await recordCheckIn(engine, {
    type: 'office_in',
    entityId: ENTITY,
    photo: {
      uri: 'file:///photos/selfie.jpg',
      contentType: 'image/jpeg',
      size: 120_000,
      sha256: 'f'.repeat(64),
    },
    position: { lat: 26.4508, lng: 74.6399, accuracyM: 12 },
    at: '2026-12-04T05:00:00.000Z',
  });
  const [photo] = await engine.database.get(SYNC_TABLES.photos).query().fetch();
  const photoId = photo?.id ?? '';
  const reads = jest.spyOn(engine.database, 'get');
  const upload = statusOnly();
  await render(
    <SyncEngineProvider value={engine}>
      <UploadHandleProvider value={{ uploader: upload.uploader, kick: () => undefined }}>
        <PhotoState photoId={photoId} />
      </UploadHandleProvider>
    </SyncEngineProvider>,
  );
  expect(await screen.findByText(t('uploads.waiting'))).toBeTruthy();
  expect(reads).toHaveBeenCalledTimes(1);

  // Another photo's progress, byte after byte: no read.
  for (const sent of [10_000, 60_000, 120_000]) {
    await act(() => {
      upload.set({ sending: { photoId: 'another-photo', sent, total: 120_000 } });
    });
  }
  expect(reads).toHaveBeenCalledTimes(1);

  // Its own sending: one read as it starts, none for its progress.
  await act(() => {
    upload.set({ sending: { photoId, sent: 0, total: 120_000 } });
  });
  await act(() => {
    upload.set({ sending: { photoId, sent: 60_000, total: 120_000 } });
  });
  expect(screen.getByText(t('uploads.sending', { percent: 50 }))).toBeTruthy();
  expect(reads).toHaveBeenCalledTimes(2);
  reads.mockRestore();
});
