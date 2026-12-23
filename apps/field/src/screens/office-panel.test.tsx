import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { Api } from '../auth/api';
import { createSession } from '../auth/session';
import { SessionProvider } from '../auth/session-context';
import { t } from '../i18n';
import type { AlertsState } from '../push/alerts';
import type { SyncEngine, SyncStatus } from '../sync/engine';
import { SyncEngineProvider } from '../sync/sync-context';
import { fakeApi } from '../test/fake-api';
import { UploadHandleProvider } from '../uploads/upload-context';
import type { Uploader, UploadStatus } from '../uploads/uploader';
import { ageOf, OfficePanel } from './office-panel';

// The person's work at the office, in Settings: what has gone, what waits, and the one button that
// sends it now.

let mockAlerts: { state: AlertsState; turnOn: () => void };
jest.mock('../push/alerts-context', () => ({ useAlerts: () => mockAlerts }));

const NOW = new Date('2026-12-23T05:54:00.000Z');
const SENT: SyncStatus = {
  running: false,
  lastSyncedAt: NOW.getTime() - 4 * 60_000,
  offline: false,
  waiting: 0,
  toCheck: 0,
  othersWaiting: 0,
};
const NONE: UploadStatus = { waiting: 0, oldestTakenAt: null, sending: null, landed: new Set() };

async function panel(changes: Partial<SyncStatus> = {}, photos: Partial<UploadStatus> = {}) {
  const [status, uploads] = [
    { ...SENT, ...changes },
    { ...NONE, ...photos },
  ];
  let finish: (outcome: { kind: 'done' }) => void = () => undefined;
  const syncOnce = jest.fn(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const forced: (boolean | undefined)[] = [];
  const kick = (force?: boolean) => {
    forced.push(force);
  };
  const subscribe = () => () => undefined;
  const engine = { getStatus: () => status, subscribe, syncOnce } as unknown as SyncEngine;
  const uploader = { getStatus: () => uploads, subscribe } as unknown as Uploader;
  await render(
    <SessionProvider session={createSession(fakeApi() as unknown as Api)}>
      <SyncEngineProvider value={engine}>
        <UploadHandleProvider value={{ uploader, kick }}>
          <OfficePanel now={() => NOW} />
        </UploadHandleProvider>
      </SyncEngineProvider>
    </SessionProvider>,
  );
  return {
    syncOnce,
    forced,
    finish: () =>
      act(() => {
        finish({ kind: 'done' });
      }),
  };
}
/** What a fact says, found by its label: the two are read out in one go. */
const fact = (label: string): string => {
  const [, value] = screen.getByText(label).parent?.children ?? [];
  return JSON.stringify(typeof value === 'object' ? value.children : value);
};

describe('the work at the office', () => {
  beforeEach(() => {
    mockAlerts = { state: { kind: 'on' }, turnOn: jest.fn() };
  });

  it('is four facts, and says nothing more when everything has gone', async () => {
    await panel();
    expect(fact(t('settings.changes'))).toContain(t('settings.allSent'));
    expect(fact(t('settings.photos'))).toContain(t('settings.allSent'));
    expect(fact(t('settings.lastSent'))).toContain('11:20');
    expect(fact(t('settings.alerts'))).toContain(t('settings.alertsOn'));
    for (const said of [t('sync.offline'), t('alerts.why')]) {
      expect(screen.queryByText(said)).toBeNull();
    }
  });

  it('says what waits, since when, what needs the person, and that there is no signal', async () => {
    await panel(
      { waiting: 3, toCheck: 2, othersWaiting: 1, offline: true, lastSyncedAt: null },
      { waiting: 1, oldestTakenAt: new Date(NOW.getTime() - 50 * 60_000).toISOString() },
    );
    expect(fact(t('settings.changes'))).toContain(t('settings.waiting', { count: 3 }));
    expect(fact(t('settings.photos'))).toContain(t('settings.waiting', { count: 1 }));
    expect(fact(t('settings.lastSent'))).toContain(t('settings.neverSent'));
    for (const said of [
      t('uploads.oldest.minutes', { count: 50 }),
      t('sync.toCheck', { count: 2 }),
      t('sync.othersWaiting', { count: 1 }),
      t('sync.offline'),
    ]) {
      expect(screen.getByText(said)).toBeTruthy();
    }
  });

  it('sends the changes and the photos by one button, which says so until it has ended', async () => {
    const { syncOnce, forced, finish } = await panel({ waiting: 1 });
    await fireEvent.press(screen.getByRole('button', { name: t('sync.retry') }));
    expect(forced).toEqual([true]);
    expect(syncOnce).toHaveBeenCalledTimes(1);
    const busy = screen.getByRole('button', { name: t('sync.sending') });
    expect(busy.props.accessibilityState).toMatchObject({ busy: true });
    await fireEvent.press(busy);
    expect(syncOnce).toHaveBeenCalledTimes(1);
    await finish();
    expect(screen.getByRole('button', { name: t('sync.retry') })).toBeTruthy();
  });

  it('offers alerts where the phone has them off, and says when the app cannot give them yet', async () => {
    mockAlerts.state = { kind: 'off' };
    await panel();
    await fireEvent.press(screen.getByRole('button', { name: t('alerts.turnOn') }));
    expect(mockAlerts.turnOn).toHaveBeenCalledTimes(1);
    mockAlerts.state = { kind: 'unavailable' };
    await panel();
    expect(screen.getByText(t('alerts.notSetUp'))).toBeTruthy();
    expect(screen.queryByRole('button', { name: t('alerts.turnOn') })).toBeNull();
  });

  it('tells an age in minutes, then hours, then days', () => {
    const ago = (minutes: number) =>
      ageOf(new Date(NOW.getTime() - minutes * 60_000).toISOString(), NOW.getTime());
    expect([0, 119, 120, 47 * 60, 48 * 60, -5].map(ago)).toEqual([
      { key: 'minutes', count: 0 },
      { key: 'minutes', count: 119 },
      { key: 'hours', count: 2 },
      { key: 'hours', count: 47 },
      { key: 'days', count: 2 },
      { key: 'minutes', count: 0 },
    ]);
  });
});
