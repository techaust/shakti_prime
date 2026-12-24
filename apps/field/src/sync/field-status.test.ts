import logger from '@nozbe/watermelondb/utils/common/logger';
import { formatFieldStatus, parseFieldStatus, type FieldStatus } from '@shakti/contracts';
import { createApi } from '../auth/api';
import {
  PERSON,
  ENTITY,
  fakeOffice,
  milestoneRecord,
  officeId,
  projectRecord,
  siteRecord,
} from '../test/fake-office';
import { memoryDatabase } from '../test/memory-database';
import { createSyncEngine, type EngineOptions, type SyncTransport } from './engine';

// G4 (docs/runs/phase4/g4-phase4-exit.md point 3): each pull carries what waits on the phone, the
// commands not yet sent and F5's photos not yet with the office, as counts and an age only, so the
// office's Phones lines and `field.uploads_pending` see an upload the phone has not even begun.

logger.silence();
let n = 0;

function phoneWithStatus(options: Pick<EngineOptions, 'photosWaiting'> = {}) {
  const office = fakeOffice();
  const siteId = officeId();
  const projectId = officeId();
  office.put('customer_sites', siteId, siteRecord(officeId()));
  office.put('projects', projectId, projectRecord(siteId));
  const steps = [1, 2].map((i) => {
    const id = officeId();
    office.put('project_milestones', id, milestoneRecord(projectId, i));
    return id;
  });
  const sent: (FieldStatus | undefined)[] = [];
  const inner = office.transport();
  const transport: SyncTransport = {
    pull: (since, limit, status) => {
      sent.push(status);
      return inner.pull(since, limit);
    },
    push: (batchKey, commands) => inner.push(batchKey, commands),
  };
  n += 1;
  const engine = createSyncEngine(memoryDatabase(`status-${String(n)}`), transport, {
    owner: PERSON,
    now: office.now,
    ...options,
  });
  return { office, engine, projectId, steps, sent };
}

describe('what waits on the phone, sent with each pull (G4)', () => {
  it('sends the commands waiting and the oldest photo waiting, in minutes', async () => {
    let now = 0;
    const phone = phoneWithStatus({
      photosWaiting: () =>
        Promise.resolve({
          waiting: 3,
          oldestTakenAt: new Date(now - 90 * 60_000 - 30_000).toISOString(),
        }),
    });
    now = phone.office.now();
    await phone.engine.syncOnce();
    for (const [index, step] of phone.steps.entries()) {
      await phone.engine.enqueue({
        recordId: step,
        collection: 'project_milestones',
        name: 'projects.milestone.complete',
        input: {
          entityId: ENTITY,
          projectId: phone.projectId,
          milestoneKey: `step_${String(index + 1)}`,
        },
      });
    }
    await phone.engine.syncOnce();

    expect(phone.sent[0]).toEqual({ photos: 3, oldestPhotoMinutes: 90, commands: 0 });
    // The two steps wait while the pull goes; the pull after their push finds none waiting.
    expect(phone.sent[1]).toEqual({ photos: 3, oldestPhotoMinutes: 90, commands: 2 });
    expect(phone.sent.at(-1)).toEqual({ photos: 3, oldestPhotoMinutes: 90, commands: 0 });
    // As the header carries it, and as the office reads it back.
    const second = phone.sent[1];
    if (second === undefined) throw new Error('the second sync sent no status');
    const header = formatFieldStatus(second);
    expect(header).toBe('photos=3; oldest=90; commands=2');
    expect(parseFieldStatus(header)).toEqual(second);
  });

  it('sends no photos and no age when the uploader has none, or the app has no uploader', async () => {
    const empty = phoneWithStatus({
      photosWaiting: () => Promise.resolve({ waiting: 0, oldestTakenAt: null }),
    });
    await empty.engine.syncOnce();
    expect(empty.sent).toEqual([{ photos: 0, oldestPhotoMinutes: null, commands: 0 }]);

    const none = phoneWithStatus();
    await none.engine.syncOnce();
    expect(none.sent).toEqual([{ photos: 0, oldestPhotoMinutes: null, commands: 0 }]);
  });
});

describe('the pull call (G4)', () => {
  it('carries the status as x-field-status, and no such header without one', async () => {
    const fetchImpl = jest.fn(() => Promise.resolve(Response.json({})));
    const api = createApi(fetchImpl as unknown as typeof fetch);
    await api.syncPull('t', undefined, 500, { photos: 2, oldestPhotoMinutes: 1500, commands: 7 });
    await api.syncPull('t', undefined, 500);
    const calls = fetchImpl.mock.calls as unknown as [string, RequestInit][];
    expect(calls[0]?.[1].headers).toMatchObject({
      'x-field-status': 'photos=2; oldest=1500; commands=7',
      authorization: 'Bearer t',
    });
    expect(Object.keys(calls[1]?.[1].headers as object)).not.toContain('x-field-status');
  });
});
