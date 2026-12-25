import type { Database } from '@nozbe/watermelondb';
import logger from '@nozbe/watermelondb/utils/common/logger';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { t } from '../i18n';
import { createSyncEngine } from '../sync/engine';
import type { OutboxModel, PhotoModel } from '../sync/models';
import { SYNC_TABLES } from '../sync/schema';
import { fakeCapture } from '../test/fake-capture';
import {
  attendanceSiteRecord,
  companyRecord,
  ENTITY,
  fakeOffice,
  officeId,
  PERSON,
  projectRecord,
  siteRecord,
  stepRecord,
} from '../test/fake-office';
import { memoryDatabase } from '../test/memory-database';
import { officeApi, openApp } from '../test/open-app';

let mockScale = 1;
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: 360, height: 800, scale: 2, fontScale: mockScale }),
}));
jest.mock('../../global.css', () => ({}));
jest.mock('../observability/sentry', () => ({ startSentry: () => false }));
jest.mock('../auth/api', () => ({
  ...(jest.requireActual('../auth/api') as object),
  createApi: () => mockPhone.api,
}));
jest.mock('../sync/native-database', () => ({ phoneDatabase: () => mockPhone.database }));
jest.mock('../jobs/photo-files', () => ({
  devicePhotoFiles: {
    keep: (uri: string) => Promise.resolve(uri),
    write: (_bytes: Uint8Array, name: string) => Promise.resolve(`file:///documents/${name}`),
    drop: () => undefined,
    list: () => [],
  },
}));
jest.mock('../capture/device', () => ({
  get deviceCapture() {
    return mockPhone.capture;
  },
}));

// The person's own day, with the real app and the real router (`test/open-app.tsx`): in and out,
// two claims at once, the list of what waits as it goes, and an answer someone else changed.

logger.silence();
const TEST_MS = 60_000;
const HERE = { lat: 26.4508, lng: 74.6399, accuracyM: 12 };
let n = 0;
let mockPhone: {
  api: ReturnType<typeof officeApi>;
  database: Database;
  capture: ReturnType<typeof fakeCapture>;
};

async function opened() {
  mockScale = 1;
  const office = fakeOffice();
  const [siteId, projectId] = [officeId(), officeId()];
  office.put('reference', '00000000-0000-7000-8000-000000000002', companyRecord());
  office.put('attendance_sites', officeId(), attendanceSiteRecord());
  office.put('customer_sites', siteId, siteRecord(officeId()));
  office.put('projects', projectId, projectRecord(siteId));
  office.put('project_milestones', officeId(), stepRecord(projectId, 1, 'survey'));
  n += 1;
  mockPhone = {
    api: officeApi(office),
    database: memoryDatabase(`day-${String(n)}`),
    capture: fakeCapture({ position: HERE }),
  };
  mockPhone.capture.now = () => new Date();
  const phone = await openApp();
  return { office, siteId, projectId, phone };
}

const press = async (name: string | RegExp) =>
  fireEvent.press(await screen.findByRole('button', { name }));
const pick = async (name: string | RegExp) =>
  fireEvent.press(await screen.findByRole('radio', { name }));
const type = async (label: string, value: string) =>
  fireEvent.changeText(await screen.findByLabelText(label), value);
const tab = (name: 'checkIn' | 'expenses' | 'conflicts') =>
  fireEvent.press(screen.getByRole('tab', { name: new RegExp(`^${t(`tabs.${name}`)}`) }));
const outbox = async () =>
  (await mockPhone.database.get<OutboxModel>(SYNC_TABLES.outbox).query().fetch()).sort(
    (x, y) => x.seq - y.seq,
  );
/** Every word on the page that shows and every name it is read by, as the person meets them. */
const said = () => {
  const words: string[] = [];
  const read = (node: unknown): void => {
    if (typeof node === 'string') words.push(node);
    if (Array.isArray(node)) node.forEach(read);
    if (node === null || typeof node !== 'object' || Array.isArray(node)) return;
    const { props, children } = node as { props?: Record<string, unknown>; children?: unknown };
    if (props?.['aria-hidden'] === true) return;
    if (typeof props?.accessibilityLabel === 'string') words.push(props.accessibilityLabel);
    read(children);
  };
  read(screen.toJSON());
  return words.join('\n');
};

describe("a person's own day", () => {
  it(
    'in with a selfie, the app closed while it looks for the place, and out in the evening',
    async () => {
      const { office, phone } = await opened();
      office.setOnline(false);
      // The place takes its time, and the phone is put away meanwhile.
      const looking: ((fix: undefined) => void)[] = [];
      const place = mockPhone.capture.position;
      mockPhone.capture.position = () =>
        new Promise((resolve) => {
          looking.push(resolve);
        });
      await tab('checkIn');
      await press(t('checkIn.takePhoto'));
      await press('shutter');
      expect(await screen.findByText(t('checkIn.inTitle'))).toBeTruthy();
      const photos = await mockPhone.database.get<PhotoModel>(SYNC_TABLES.photos).query().fetch();
      expect(photos).toHaveLength(1);
      expect(await outbox()).toEqual([]);
      await phone.lockAndOpen();
      await screen.findByText(t('today.otherJobs'));
      await tab('checkIn');
      expect(await screen.findByText(t('checkIn.inTitle'))).toBeTruthy();
      await act(() => {
        for (const found of looking) found(undefined);
      });
      mockPhone.capture.position = place;
      await waitFor(async () => {
        expect((await outbox()).map((r) => r.input.type)).toEqual(['office_in']);
      });

      await press(t('checkIn.checkOut'));
      await press(t('checkIn.askOutYes'));
      await press('shutter');
      expect(await screen.findByText(/^You checked out at/)).toBeTruthy();
      await waitFor(async () => {
        expect((await outbox()).map((r) => r.input.type)).toEqual(['office_in', 'office_out']);
      });
      // Nothing of the two has gone, and the page says so of each.
      expect(screen.getAllByText(t('checkIn.waits'))).toHaveLength(2);
      office.setOnline(true);
      await phone.today();
      await press(/^No signal/);
      await press(t('sync.retry'));
      await waitFor(() => {
        expect(office.checkIns.size).toBe(2);
      });
    },
    TEST_MS,
  );

  it(
    'two claims at once, and the list of what waits as both go to the office',
    async () => {
      const { office, phone } = await opened();
      office.setOnline(false);
      await phone.wake();
      await tab('expenses');
      const claim = async (amount: string, what: string, category: 'fuel' | 'food') => {
        await press(t('expenses.newClaim'));
        await type(t('expenses.amount'), amount);
        await pick(t(`expenses.categories.${category}`));
        await type(t('expenses.description'), what);
        await press(t('expenses.photograph'));
        await press('shutter');
        await screen.findByText(t('expenses.receiptPhoto'));
        await press(t('expenses.saveSpend'));
      };
      await claim('640', 'Diesel for the van', 'fuel');
      // The phone's own Back leads to the list, and the claim is one of it.
      await phone.phoneBack();
      expect(await screen.findByText(t('expenses.states.draft'))).toBeTruthy();
      await claim('180', 'Lunch for two', 'food');
      await press(t('expenses.send'));
      expect(await screen.findByText(t('expenses.sent'))).toBeTruthy();
      expect(screen.getByText(t('expenses.unsent.toSend'))).toBeTruthy();

      await phone.today();
      await press(new RegExp(t('today.kept', { count: 3 })));
      await screen.findByRole('header', { name: t('kept.title') });
      expect(screen.getByText(t('kept.safeOffline'))).toBeTruthy();
      expect(said()).toMatch(/Claim of .*₹640\.00/);
      expect(said()).toMatch(/Claim of .*₹180\.00/);
      expect(
        screen.getAllByLabelText(new RegExp(`^${t('kept.purposes.expense_receipt')}`)),
      ).toHaveLength(2);
      // The bar still shows where the list was opened from.
      const marked = screen.getByRole('tab', { selected: true });
      expect(marked.props.accessibilityLabel).toBe(t('tabs.today'));

      office.setOnline(true);
      await press(t('sync.retry'));
      await waitFor(
        () => {
          expect(screen.getAllByText(t('kept.sent'))).toHaveLength(3);
        },
        { timeout: 20_000 },
      );
      expect(await screen.findByText(t('kept.emptyTitle'))).toBeTruthy();
      expect(office.effects.map((e) => e.name).sort()).toEqual([
        'finance.expense.claim.create',
        'finance.expense.claim.create',
        'finance.expense.claim.submit',
      ]);
      expect(office.uploads.size).toBe(2);
      await phone.phoneBack();
      expect(await screen.findByText(t('today.otherJobs'))).toBeTruthy();
    },
    TEST_MS,
  );

  it(
    'one change of two answers: one kept as the person typed it, one as the office has it',
    async () => {
      const { office, siteId, phone } = await opened();
      office.setOnline(false);
      const accountId = String(office.records.get(siteId)?.record.accountId);
      const edited = { village: 'Silora', pin: '305802' };
      const beside = createSyncEngine(mockPhone.database, office.transport(PERSON), {
        owner: PERSON,
        now: office.now,
      });
      await beside.enqueue({
        recordId: siteId,
        collection: 'customer_sites',
        name: 'crm.site.upsert',
        input: { entityId: ENTITY, accountId, siteId, type: 'borewell', ...edited },
        edited: ['village', 'pin'],
      });
      office.advance(60 * 60 * 1000);
      office.editSite(siteId, { village: 'Rupangarh', pin: '305811' });
      office.setOnline(true);
      await phone.wake();
      await waitFor(() => {
        expect(screen.getByRole('tab', { name: /^To check, 1/ })).toBeTruthy();
      });
      await tab('conflicts');
      expect(
        await screen.findByRole('header', { name: /Bhanwar Lal, Kishangarh|Bhanwar Lal, / }),
      ).toBeTruthy();
      await pick(/^Silora/);
      // An alert's job in between takes nothing of the choice, and sends nothing.
      await phone.tapNotice(
        [...office.records.values()].find((r) => r.collection === 'projects')?.id ?? '',
      );
      await screen.findByRole('header', { name: 'Bhanwar Lal' });
      await tab('conflicts');
      expect(
        (await screen.findByRole('radio', { name: /^Silora/ })).props.accessibilityState,
      ).toMatchObject({ selected: true });
      await press(t('conflicts.send'));
      expect(screen.getByText(t('conflicts.chooseFirst'))).toBeTruthy();
      await pick(/^305811/);
      await press(t('conflicts.send'));
      expect(await screen.findByText(t('conflicts.emptyTitle'))).toBeTruthy();
      await phone.wake();
      await waitFor(() => {
        expect(office.records.get(siteId)?.record).toMatchObject({
          village: 'Silora',
          pin: '305811',
        });
      });
      await press(t('conflicts.goToday'));
      expect(await screen.findByText(t('today.otherJobs'))).toBeTruthy();
    },
    TEST_MS,
  );

  it(
    'a refused claim opened again beside another one, put right and sent',
    async () => {
      const { office, phone } = await opened();
      office.setOnline(false);
      const beside = createSyncEngine(mockPhone.database, office.transport(PERSON), {
        owner: PERSON,
        now: office.now,
      });
      const id = beside.newRecordId();
      // Its receipt is one the office no longer has.
      const spend = { spentOn: '2026-11-27', projectId: null, receiptFileId: officeId() };
      await beside.enqueue({
        recordId: id,
        collection: 'expense_claims',
        name: 'finance.expense.claim.create',
        input: {
          id,
          entityId: ENTITY,
          lines: [
            {
              ...spend,
              id: beside.newRecordId(),
              category: 'fuel',
              amount: '1240.50',
              description: 'Diesel for the van',
            },
          ],
        },
      });
      await beside.enqueue({
        recordId: id,
        collection: 'expense_claims',
        name: 'finance.expense.claim.submit',
        input: { id, entityId: ENTITY },
      });
      await phone.wake();
      // Another claim is being filled, with its amount alone typed.
      await tab('expenses');
      await press(t('expenses.newClaim'));
      await type(t('expenses.amount'), '95');
      office.setOnline(true);
      await phone.wake();
      await waitFor(() => {
        expect(screen.getByRole('tab', { name: /^To check, 1/ })).toBeTruthy();
      });
      await tab('conflicts');
      expect(await screen.findByText(t('conflicts.refused.expense_receipt_missing'))).toBeTruthy();
      await press(t('conflicts.openClaim'));

      expect(await screen.findByRole('header', { name: /^Claim of/ })).toBeTruthy();
      expect(said()).toContain(t('expenses.refusedTitle'));
      expect(said()).toContain(t('conflicts.refused.expense_receipt_missing'));
      await press(/^Fuel, .*₹1,240\.50/);
      await press(t('photos.removeNamed', { photo: t('expenses.receiptPhoto') }));
      await press(t('photos.removeYes'));
      await press(t('expenses.photograph'));
      await press('shutter');
      await press(t('expenses.saveSpend'));
      await press(t('expenses.send'));
      expect(await screen.findByText(t('expenses.sent'))).toBeTruthy();
      await phone.wake();
      // The other claim stands as it was typed.
      expect(said()).toContain('₹95.00');
      await waitFor(
        () => {
          expect(office.records.get(id)?.record).toMatchObject({
            state: 'submitted',
            total: '1240.50',
          });
        },
        { timeout: 20_000 },
      );
      await tab('conflicts');
      expect(await screen.findByText(t('conflicts.emptyTitle'))).toBeTruthy();
    },
    TEST_MS,
  );

  it(
    'keeps its names, one main button, and no place or id in its words, at every size of text',
    async () => {
      const { office, projectId, phone } = await opened();
      office.setOnline(false);
      await phone.wake();
      await tab('checkIn');
      await press(t('checkIn.takePhoto'));
      await press('shutter');
      await waitFor(async () => {
        expect(await outbox()).toHaveLength(1);
      });
      for (const scale of [1, 1.3, 2]) {
        mockScale = scale;
        for (const [path, title, main] of [
          ['/check-in', t('checkIn.inTitle'), t('checkIn.checkOut')],
          ['/expenses', t('expenses.title'), t('expenses.newClaim')],
          ['/kept', t('kept.title'), t('sync.retry')],
          ['/conflicts', t('conflicts.title'), t('conflicts.seeKept')],
        ] as const) {
          await act(() => {
            router.navigate(path);
          });
          expect(await screen.findByRole('header', { name: title })).toBeTruthy();
          expect(await screen.findAllByRole('button', { name: main })).toHaveLength(1);
          const words = said();
          expect(words).not.toMatch(/26\.4|74\.6|[0-9a-f]{8}-[0-9a-f]{4}/);
          expect(words).not.toContain(projectId);
          expect(words).not.toMatch(/\{|undefined|null/);
        }
      }
      mockScale = 1;
    },
    TEST_MS,
  );
});
