import type { Database } from '@nozbe/watermelondb';
import logger from '@nozbe/watermelondb/utils/common/logger';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { closeDrafts, keptDrafts } from '../capture/drafts';
import { hourOf } from '../dates';
import { t } from '../i18n';
import type { OutboxModel, PhotoModel } from '../sync/models';
import { SYNC_TABLES } from '../sync/schema';
import { fakeCapture } from '../test/fake-capture';
import {
  attendanceSiteRecord,
  companyRecord,
  fakeOffice,
  officeId,
  PERSON,
  projectRecord,
  siteRecord,
  slotRecord,
  stepRecord,
} from '../test/fake-office';
import { memoryDatabase } from '../test/memory-database';
import { officeApi, openApp } from '../test/open-app';

jest.mock('../../global.css', () => ({}));
jest.mock('../observability/sentry', () => ({ startSentry: () => false }));
jest.mock('../auth/api', () => ({
  ...(jest.requireActual('../auth/api') as object),
  createApi: () => mockPhone.api,
}));
jest.mock('../sync/native-database', () => ({ phoneDatabase: () => mockPhone.database }));
jest.mock('../jobs/photo-files', () => ({
  devicePhotoFiles: {
    keep: (uri: string) => mockPhone.keeping.then(() => uri),
    write: (_bytes: Uint8Array, name: string) => Promise.resolve(`file:///documents/${name}`),
    drop: () => undefined,
  },
}));
jest.mock('../capture/device', () => ({
  get deviceCapture() {
    return mockPhone.capture;
  },
}));

// The person's own work on its way from what is typed, to what waits, to what the office has, with
// the real app: nothing of it leaves the page between, is made twice or is written over unseen,
// whatever the signal does, whoever changes it on the website, and whatever the phone's clock says.

logger.silence();
const TEST_MS = 60_000;
const HOUR_MS = 60 * 60_000;
const HERE = { lat: 26.4508, lng: 74.6399, accuracyM: 12 };
let n = 0;
let mockPhone: {
  api: ReturnType<typeof officeApi>;
  database: Database;
  capture: ReturnType<typeof fakeCapture>;
  /** Until this is over, a photo just taken is still being kept. */
  keeping: Promise<void>;
};

/** A phone and an office with one job of the person's; the phone's clock is `clock` ahead. */
async function opened(clock = 0) {
  const office = fakeOffice();
  office.advance(Date.now() - clock - office.now());
  const [siteId, projectId, stepId] = [officeId(), officeId(), officeId()];
  office.put('reference', '00000000-0000-7000-8000-000000000002', companyRecord());
  office.put('attendance_sites', officeId(), attendanceSiteRecord());
  office.put('customer_sites', siteId, siteRecord(officeId()));
  office.put('projects', projectId, projectRecord(siteId));
  office.put('project_milestones', stepId, stepRecord(projectId, 1, 'survey'));
  n += 1;
  const api = officeApi(office);
  /** What the signal does to the next answers of a pull: lost, while it is false. */
  const signal = { pulls: true };
  const pull = api.syncPull;
  api.syncPull = (...args: Parameters<typeof pull>) =>
    signal.pulls ? pull(...args) : Promise.resolve({ ok: false, reason: 'offline' });
  mockPhone = {
    api,
    database: memoryDatabase(`hands-${String(n)}`),
    capture: fakeCapture({ position: HERE }),
    keeping: Promise.resolve(),
  };
  mockPhone.capture.now = () => new Date();
  const phone = await openApp();
  await waitFor(() => {
    expect(screen.getByText(t('today.otherJobs'))).toBeTruthy();
  });
  return { office, siteId, projectId, stepId, phone, signal };
}
type Opened = Awaited<ReturnType<typeof opened>>;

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
/** The phone is full: it keeps so many changes more, and then none. */
function fullAfter(changes: number) {
  const table = mockPhone.database.get<OutboxModel>(SYNC_TABLES.outbox);
  const create = table.create.bind(table);
  let kept = 0;
  return jest.spyOn(table, 'create').mockImplementation((...args: never[]) => {
    kept += 1;
    return kept > changes
      ? Promise.reject(new Error('full'))
      : create(...(args as unknown as Parameters<typeof create>));
  });
}
const claimsAt = ({ office }: Opened) =>
  [...office.records.values()]
    .filter((r) => r.collection === 'expense_claims')
    .map((r) => r as typeof r & { record: { lines: Line[]; state: string; total: string } });
interface Line {
  id: string;
  description: string;
  amount: string;
}
const spendsAt = (at: Opened) =>
  claimsAt(at).map(({ record }) => record.lines.map((l) => `${l.description} ${l.amount}`));

const beginClaim = async () => {
  await tab('expenses');
  await press(t('expenses.newClaim'));
};
const fill = async (amount: string, what: string, photograph = true) => {
  await type(t('expenses.amount'), amount);
  await pick(t('expenses.categories.fuel'));
  await type(t('expenses.description'), what);
  if (photograph) {
    await press(t('expenses.photograph'));
    await press('shutter');
    await screen.findByText(t('expenses.receiptPhoto'));
  }
};
const saveSpend = () => press(t('expenses.saveSpend'));
/** The website changes the claim: its spends as they are to be. */
const onWebsite = (
  { office }: Opened,
  change: (record: { lines: Line[] }) => Record<string, unknown>,
) => {
  const [claim] = [...office.records.values()].filter((r) => r.collection === 'expense_claims');
  if (claim === undefined) throw new Error('the office has no claim');
  const record = { ...claim.record, ...change(claim.record as unknown as { lines: Line[] }) };
  office.put('expense_claims', claim.id, record);
};
const spend = ({ office }: Opened, description: string, amount: string) => {
  const receiptFileId = officeId();
  // Its receipt is at the office, uploaded there.
  const [some] = [...office.uploads.values()];
  if (some === undefined) throw new Error('no upload to copy');
  office.uploads.set(receiptFileId, { ...some, fileId: receiptFileId });
  return {
    id: officeId(),
    category: 'fuel',
    spentOn: '2026-11-27',
    amount,
    description,
    receiptFileId,
    projectId: null,
    overLimit: false,
  };
};
const total = (lines: readonly Line[]) =>
  lines.reduce((sum, l) => sum + Number(l.amount), 0).toFixed(2);
const adding = (line: ReturnType<typeof spend>) => (record: { lines: Line[] }) => {
  const lines = [...record.lines, line];
  return { lines, total: total(lines) };
};

describe('a claim the office has', () => {
  it(
    'is changed, not made again, when the pull after its first sending was lost',
    async () => {
      const at = await opened();
      await beginClaim();
      await fill('640', 'Diesel for the van');
      await saveSpend();
      // Left open for another place of the app: it is handed over and sent, and the pull that would
      // show what came of it is lost.
      const push = mockPhone.api.syncPush;
      mockPhone.api.syncPush = (...args) => {
        at.signal.pulls = false;
        return push(...args);
      };
      await at.phone.today();
      await waitFor(async () => {
        await at.phone.wake();
        expect(claimsAt(at)).toHaveLength(1);
      });
      await tab('expenses');
      expect(await screen.findByRole('button', { name: t('expenses.addLine') })).toBeTruthy();
      await press(t('expenses.addLine'));
      await fill('180', 'Lunch for two');
      await saveSpend();
      mockPhone.api.syncPush = push;
      at.signal.pulls = true;
      await press(t('expenses.send'));
      await waitFor(async () => {
        await at.phone.wake();
        expect(await outbox()).toEqual([]);
      });
      expect(spendsAt(at)).toEqual([['Diesel for the van 640.00', 'Lunch for two 180.00']]);
      expect(claimsAt(at)[0]?.record.state).toBe('submitted');
    },
    TEST_MS,
  );

  it(
    'keeps a spend whose photo was being kept as an alert opened a job',
    async () => {
      const at = await opened();
      await beginClaim();
      await fill('640', 'Diesel for the van');
      await saveSpend();
      await press(t('expenses.addLine'));
      // The photo takes its time, and an alert opens a job meanwhile.
      let kept: () => void = () => undefined;
      mockPhone.keeping = new Promise<void>((resolve) => {
        kept = resolve;
      });
      await press(t('expenses.photograph'));
      await press('shutter');
      await at.phone.tapNotice(at.projectId);
      await screen.findByRole('header', { name: 'Bhanwar Lal' });
      await waitFor(async () => {
        await at.phone.wake();
        expect(claimsAt(at)).toHaveLength(1);
      });
      await act(async () => {
        kept();
        await Promise.resolve();
      });
      await tab('expenses');
      // The second spend is there, with its photo and nothing else yet.
      await press(/^Spend 2/);
      await type(t('expenses.amount'), '180');
      await pick(t('expenses.categories.food'));
      await type(t('expenses.description'), 'Lunch for two');
      await saveSpend();
      await press(t('expenses.send'));
      await waitFor(async () => {
        await at.phone.wake();
        expect(claimsAt(at)[0]?.record.state).toBe('submitted');
      });
      expect(spendsAt(at)).toEqual([['Diesel for the van 640.00', 'Lunch for two 180.00']]);
    },
    TEST_MS,
  );

  it(
    'is one claim when its sending stopped half-way, with what was added after',
    async () => {
      const at = await opened();
      at.office.setOnline(false);
      await beginClaim();
      await fill('640', 'Diesel for the van');
      await saveSpend();
      // The phone is full between the claim and its sending.
      const full = fullAfter(1);
      await press(t('expenses.send'));
      expect(await screen.findByText(t('drafts.notDone'))).toBeTruthy();
      full.mockRestore();
      await press(t('expenses.addLine'));
      await fill('90', 'Tea');
      await saveSpend();
      await press(t('expenses.send'));
      expect(await screen.findByText(t('expenses.sent'))).toBeTruthy();
      expect((await outbox()).map((r) => r.name)).toEqual([
        'finance.expense.claim.create',
        'finance.expense.claim.update',
        'finance.expense.claim.submit',
      ]);
      at.office.setOnline(true);
      await waitFor(async () => {
        await at.phone.wake();
        expect(claimsAt(at)[0]?.record.state).toBe('submitted');
      });
      expect(spendsAt(at)).toEqual([['Diesel for the van 640.00', 'Tea 90.00']]);
    },
    TEST_MS,
  );

  it(
    'shows what the website added, and the next change keeps it',
    async () => {
      const at = await opened();
      await beginClaim();
      await fill('640', 'Diesel for the van');
      await saveSpend();
      // Put away with the claim open: it is sent, and the phone closes the app.
      await waitFor(async () => {
        await at.phone.wake();
        expect(claimsAt(at)).toHaveLength(1);
      });
      onWebsite(at, adding(spend(at, 'Toll', '500.00')));
      await waitFor(async () => {
        await at.phone.wake();
        expect(screen.getByText('₹1,140.00')).toBeTruthy();
      });
      await press(t('expenses.addLine'));
      await fill('90', 'Tea');
      await saveSpend();
      await press(t('expenses.send'));
      await waitFor(async () => {
        await at.phone.wake();
        expect(claimsAt(at)[0]?.record.state).toBe('submitted');
      });
      expect(spendsAt(at)).toEqual([['Diesel for the van 640.00', 'Toll 500.00', 'Tea 90.00']]);
      expect(await keptDrafts(engineLike())).toEqual([]);
    },
    TEST_MS,
  );

  it.each([['mine'], ['theirs']])(
    'changed here with no signal and on the website, is a choice of the two side by side: %s',
    async (side) => {
      const at = await opened();
      await beginClaim();
      await fill('640', 'Diesel for the van');
      await saveSpend();
      await waitFor(async () => {
        await at.phone.wake();
        expect(claimsAt(at)).toHaveLength(1);
      });
      at.office.setOnline(false);
      await press(t('expenses.addLine'));
      await fill('90', 'Tea');
      await saveSpend();
      await press(t('expenses.send'));
      expect(await screen.findByText(t('expenses.sent'))).toBeTruthy();
      onWebsite(at, adding(spend(at, 'Toll', '500.00')));
      at.office.setOnline(true);
      await at.phone.wake();
      await waitFor(() => {
        expect(screen.getByRole('tab', { name: /^To check, 1/ })).toBeTruthy();
      });
      // Neither was written over: the office has the website's, the phone the person's.
      expect(spendsAt(at)).toEqual([['Diesel for the van 640.00', 'Toll 500.00']]);
      await tab('conflicts');
      expect(await screen.findByText(t('conflicts.reasons.claim_changed'))).toBeTruthy();
      expect(
        await screen.findByRole('radio', {
          name: /^₹1,140\.00: Diesel for the van ₹640\.00, Toll ₹500\.00/,
        }),
      ).toBeTruthy();
      await pick(side === 'mine' ? /Tea ₹90\.00/ : /Toll ₹500\.00/);
      await press(t('conflicts.send'));
      await waitFor(async () => {
        await at.phone.wake();
        expect(claimsAt(at)[0]?.record.state).toBe('submitted');
      });
      expect(spendsAt(at)).toEqual([
        ['Diesel for the van 640.00', side === 'mine' ? 'Tea 90.00' : 'Toll 500.00'],
      ]);
    },
    TEST_MS,
  );

  /** Diesel at the office, Tea added here with no signal and Toll on the website: one to choose. */
  const twoVersions = async () => {
    const at = await opened();
    await beginClaim();
    await fill('640', 'Diesel for the van');
    await saveSpend();
    await waitFor(async () => {
      await at.phone.wake();
      expect(claimsAt(at)).toHaveLength(1);
    });
    at.office.setOnline(false);
    await press(t('expenses.addLine'));
    await fill('90', 'Tea');
    await saveSpend();
    await press(t('expenses.backToAll'));
    onWebsite(at, adding(spend(at, 'Toll', '500.00')));
    at.office.setOnline(true);
    await at.phone.wake();
    await toChoose();
    return at;
  };
  const toChoose = () =>
    waitFor(() => {
      expect(screen.getByRole('tab', { name: /^To check, 1/ })).toBeTruthy();
    });
  /** The claim from My claims: its page where that opens, and what is done there. */
  const fromMyClaims = async (act: () => Promise<void>) => {
    await tab('expenses');
    await press(/₹/);
    await waitFor(() => {
      expect(
        screen.queryByRole('button', { name: t('expenses.addLine') }) ??
          screen.queryByText(t('conflicts.reasons.claim_changed')),
      ).toBeTruthy();
    });
    if (screen.queryByRole('button', { name: t('expenses.addLine') }) !== null) await act();
  };
  const choose = async (words: RegExp) => {
    await tab('conflicts');
    await pick(words);
    await press(t('conflicts.send'));
  };
  const addParking = async () => {
    await press(t('expenses.addLine'));
    await fill('30', 'Parking');
    await saveSpend();
    await press(t('expenses.backToAll'));
  };
  const atOfficeSoon = (at: Opened, spends: string[]) =>
    waitFor(async () => {
      await at.phone.wake();
      expect(spendsAt(at)).toEqual([spends]);
      expect(await outbox()).toEqual([]);
    });

  it(
    'of two versions is not sent from My claims before the choice, and the one chosen stays',
    async () => {
      const at = await twoVersions();
      await tab('expenses');
      expect(await screen.findByText(t('expenses.unsent.toChoose'))).toBeTruthy();
      expect(screen.getByText(t('expenses.twoVersions'))).toBeTruthy();
      await fromMyClaims(() => press(t('expenses.send')));
      await choose(/Tea ₹90\.00/);
      await atOfficeSoon(at, ['Diesel for the van 640.00', 'Tea 90.00']);
      expect(claimsAt(at)[0]?.record.state).toBe('draft');
    },
    TEST_MS,
  );

  it.each([[false], [true]])(
    'of two versions takes no spend before the choice, and the next one goes on from it (changed again on the website: %s)',
    async (twice) => {
      const at = await twoVersions();
      await fromMyClaims(addParking);
      await choose(/Tea ₹90\.00/);
      if (twice) {
        onWebsite(at, adding(spend(at, 'Rope', '70.00')));
        await at.phone.wake();
        await waitFor(async () => {
          await at.phone.wake();
          const left = await outbox();
          expect(left.length === 0 || left.some((r) => r.status === 'conflict')).toBe(true);
        });
        if ((await outbox()).length > 0) await choose(/Tea ₹90\.00/);
      }
      await waitFor(async () => {
        await at.phone.wake();
        expect(spendsAt(at)[0]).toEqual(expect.arrayContaining(['Tea 90.00']));
        expect(await outbox()).toEqual([]);
      });
      await tab('expenses');
      await press(/₹/);
      await addParking();
      await waitFor(async () => {
        await at.phone.wake();
        expect(spendsAt(at)[0]).toEqual(expect.arrayContaining(['Tea 90.00', 'Parking 30.00']));
      });
    },
    TEST_MS,
  );

  it.each([['locked'], ['closed']])(
    'of two versions still waits for the choice in an app %s and opened again',
    async (how) => {
      const at = await twoVersions();
      if (how === 'locked') await at.phone.lockAndOpen();
      else {
        await at.phone.app.unmount();
        closeDrafts(mockPhone.database);
        at.phone = await openApp();
      }
      await toChoose();
      await fromMyClaims(() => press(t('expenses.send')));
      expect(spendsAt(at)).toEqual([['Diesel for the van 640.00', 'Toll 500.00']]);
      await choose(/Tea ₹90\.00/);
      await atOfficeSoon(at, ['Diesel for the van 640.00', 'Tea 90.00']);
    },
    TEST_MS,
  );

  it.each([['Tea'], ['Toll']])(
    'whose second version comes as a spend is typed keeps the spend, for the one chosen: %s',
    async (chosen) => {
      const at = await opened();
      await beginClaim();
      await fill('640', 'Diesel for the van');
      await saveSpend();
      await waitFor(async () => {
        await at.phone.wake();
        expect(claimsAt(at)).toHaveLength(1);
      });
      at.office.setOnline(false);
      await press(t('expenses.addLine'));
      await fill('90', 'Tea');
      await saveSpend();
      await at.phone.wake();
      await press(t('expenses.addLine'));
      await type(t('expenses.amount'), '30');
      onWebsite(at, adding(spend(at, 'Toll', '500.00')));
      at.office.setOnline(true);
      await at.phone.wake();
      await toChoose();
      // The spend is still open, as it was typed.
      expect(screen.getByLabelText(t('expenses.amount')).props.value).toBe('30');
      await fill('30', 'Parking');
      await saveSpend();
      expect(await screen.findByText(t('expenses.twoVersions'))).toBeTruthy();
      expect(spendsAt(at)).toEqual([['Diesel for the van 640.00', 'Toll 500.00']]);
      await choose(chosen === 'Tea' ? /Tea ₹90\.00/ : /Toll ₹500\.00/);
      await tab('expenses');
      await waitFor(() => {
        expect(screen.queryByText(t('expenses.twoVersions'))).toBeNull();
      });
      await press(/₹/);
      await press(t('expenses.send'));
      await waitFor(async () => {
        await at.phone.wake();
        expect(claimsAt(at)[0]?.record.state).toBe('submitted');
      });
      expect(spendsAt(at)).toEqual([
        [
          'Diesel for the van 640.00',
          chosen === 'Tea' ? 'Tea 90.00' : 'Toll 500.00',
          'Parking 30.00',
        ],
      ]);
    },
    TEST_MS,
  );

  it(
    'stays without a spend removed while its photo was still being kept',
    async () => {
      const at = await opened();
      await beginClaim();
      await fill('640', 'Diesel for the van');
      await saveSpend();
      await press(t('expenses.addLine'));
      await fill('90', 'Tea', false);
      let kept: () => void = () => undefined;
      mockPhone.keeping = new Promise<void>((resolve) => {
        kept = resolve;
      });
      await press(t('expenses.photograph'));
      await press('shutter');
      await at.phone.tapNotice(at.projectId);
      await screen.findByRole('header', { name: 'Bhanwar Lal' });
      await tab('expenses');
      await press(/^(Fuel|Tea|Spend 2).*₹90\.00/);
      await press(t('expenses.moreForSpend'));
      await press(t('expenses.removeLine'));
      await press(t('expenses.removeYes'));
      await act(async () => {
        kept();
        await Promise.resolve();
      });
      await waitFor(async () => {
        await at.phone.wake();
        expect(spendsAt(at)).toEqual([['Diesel for the van 640.00']]);
      });
      expect(screen.queryByText('₹90.00')).toBeNull();
    },
    TEST_MS,
  );

  /** The office refuses the next first sending of a claim, and holds what comes behind it. */
  const refuseNext = (reason: string) => {
    const push = mockPhone.api.syncPush;
    mockPhone.api.syncPush = (token, key, commands) => {
      const refused = commands.find((c) => c.name === 'finance.expense.claim.create');
      if (refused === undefined) return push(token, key, commands);
      mockPhone.api.syncPush = push;
      const results = commands.map((c) => {
        const base = { id: c.id, idempotencyKey: c.idempotencyKey };
        return c === refused
          ? {
              ...base,
              status: 'rejected' as const,
              error: { code: 'not_found' as const, reason },
            }
          : { ...base, status: 'held' as const, blockedBy: refused.idempotencyKey };
      });
      return Promise.resolve({
        ok: true,
        data: { serverTime: new Date().toISOString(), results },
      });
    };
  };

  it(
    'whose first sending was refused stays in My claims, and is sent once put right',
    async () => {
      const at = await opened();
      await beginClaim();
      await fill('640', 'Diesel for the van');
      await saveSpend();
      refuseNext('expense_project_missing');
      await press(t('expenses.send'));
      await waitFor(async () => {
        await at.phone.wake();
        expect(screen.getByRole('tab', { name: /^To check, 1/ })).toBeTruthy();
      });
      await tab('expenses');
      expect(await screen.findByText(t('expenses.unsent.refused'))).toBeTruthy();
      expect(screen.getByText(t('conflicts.refused.expense_project_missing'))).toBeTruthy();
      await press(/₹640\.00/);
      expect(await screen.findByText(t('expenses.refusedTitle'))).toBeTruthy();
      await press(/^Fuel.*₹640\.00/);
      await type(t('expenses.amount'), '600');
      await saveSpend();
      await press(t('expenses.send'));
      await waitFor(async () => {
        await at.phone.wake();
        expect(claimsAt(at)[0]?.record.state).toBe('submitted');
      });
      expect(spendsAt(at)).toEqual([['Diesel for the van 600.00']]);
      expect(screen.getByRole('tab', { name: 'To check' })).toBeTruthy();
    },
    TEST_MS,
  );

  it(
    'refused with its page open says so there, and goes only when the person gives it up',
    async () => {
      const at = await opened();
      await beginClaim();
      await fill('640', 'Diesel for the van');
      await saveSpend();
      refuseNext('expense_project_missing');
      await waitFor(async () => {
        await at.phone.wake();
        expect(screen.getByText(t('expenses.refusedTitle'))).toBeTruthy();
      });
      await press(t('expenses.backToAll'));
      expect(await screen.findByText(t('expenses.unsent.refused'))).toBeTruthy();
      for (let i = 0; i < 3; i += 1) await at.phone.wake();
      expect(claimsAt(at)).toEqual([]);
      await press(/₹640\.00/);
      await press(t('expenses.moreForClaim'));
      await press(t('expenses.giveUpClaim'));
      expect(await screen.findByText(t('expenses.askGiveUpClaim'))).toBeTruthy();
      await press(t('expenses.removeNo'));
      expect(screen.getByRole('button', { name: /^Fuel.*₹640\.00/ })).toBeTruthy();
      await press(t('expenses.moreForClaim'));
      await press(t('expenses.giveUpClaim'));
      await press(t('expenses.giveUpClaimYes'));
      expect(await screen.findByText(t('expenses.emptyTitle'))).toBeTruthy();
      expect(await outbox()).toEqual([]);
      expect(await keptDrafts(engineLike())).toEqual([]);
    },
    TEST_MS,
  );

  it.each([['mine'], ['theirs']])(
    'changed on the website between the pull and the push, is the same choice: %s',
    async (side) => {
      const at = await opened();
      await beginClaim();
      await fill('640', 'Diesel for the van');
      await saveSpend();
      await waitFor(async () => {
        await at.phone.wake();
        expect(claimsAt(at)).toHaveLength(1);
      });
      at.office.setOnline(false);
      await press(t('expenses.addLine'));
      await fill('90', 'Tea');
      await saveSpend();
      // Handed over and gone on with: two changes of the claim wait, and its sending after them.
      await at.phone.today();
      await waitFor(async () => {
        expect((await outbox()).filter((r) => r.status === 'pending')).toHaveLength(1);
      });
      await tab('expenses');
      await press(t('expenses.addLine'));
      await fill('45', 'Water');
      await saveSpend();
      await press(t('expenses.send'));
      expect(await screen.findByText(t('expenses.sent'))).toBeTruthy();
      expect((await outbox()).map((r) => r.name)).toEqual([
        'finance.expense.claim.update',
        'finance.expense.claim.update',
        'finance.expense.claim.submit',
      ]);
      // The pull of this round has passed when the website's change comes.
      const push = mockPhone.api.syncPush;
      let changed = false;
      mockPhone.api.syncPush = (...args) => {
        if (!changed) onWebsite(at, adding(spend(at, 'Toll', '500.00')));
        changed = true;
        return push(...args);
      };
      at.office.setOnline(true);
      await at.phone.wake();
      await waitFor(() => {
        expect(screen.getByRole('tab', { name: /^To check, 1/ })).toBeTruthy();
      });
      expect(spendsAt(at)).toEqual([['Diesel for the van 640.00', 'Toll 500.00']]);
      // One choice, of the claim as the person last had it, and its sending waits behind it.
      expect((await outbox()).map((r) => r.status)).toEqual(['conflict', 'pending']);
      await tab('conflicts');
      expect(await screen.findByText(t('conflicts.reasons.claim_changed'))).toBeTruthy();
      await pick(side === 'mine' ? /Tea ₹90\.00, Water ₹45\.00/ : /Toll ₹500\.00/);
      await press(t('conflicts.send'));
      await waitFor(async () => {
        await at.phone.wake();
        expect(claimsAt(at)[0]?.record.state).toBe('submitted');
      });
      expect(spendsAt(at)).toEqual([
        [
          'Diesel for the van 640.00',
          ...(side === 'mine' ? ['Tea 90.00', 'Water 45.00'] : ['Toll 500.00']),
        ],
      ]);
    },
    TEST_MS,
  );

  it.each([['mine'], ['theirs']])(
    'changed on the website between its last change and its sending, is chosen before it goes: %s',
    async (side) => {
      const at = await opened();
      await beginClaim();
      await fill('640', 'Diesel for the van');
      await saveSpend();
      await press(t('expenses.addLine'));
      await fill('90', 'Tea');
      await saveSpend();
      // The website saves its own over the claim once the office has the phone's, before the sending.
      const push = mockPhone.api.syncPush;
      let saved = false;
      mockPhone.api.syncPush = async (token, key, commands) => {
        const cut = commands.findIndex((c) => c.name === 'finance.expense.claim.submit');
        if (saved || cut === -1) return push(token, key, commands);
        saved = true;
        const before = cut === 0 ? undefined : await push(token, key, commands.slice(0, cut));
        const [claim] = claimsAt(at);
        const lines = [claim?.record.lines[0]].flatMap((l) => (l === undefined ? [] : [l]));
        onWebsite(at, () => ({ lines, total: total(lines) }));
        const after = await push(token, key, commands.slice(cut));
        if (!after.ok || before?.ok === false) return after;
        const results = [...(before?.data.results ?? []), ...after.data.results];
        return { ok: true, data: { ...after.data, results } };
      };
      await press(t('expenses.send'));
      await at.phone.wake();
      await waitFor(() => {
        expect(screen.getByRole('tab', { name: /^To check, 1/ })).toBeTruthy();
      });
      // Nothing was sent for approval, and the page says that there are two.
      expect(claimsAt(at)[0]?.record.state).toBe('draft');
      await tab('expenses');
      expect(await screen.findByText(t('expenses.unsent.toChoose'))).toBeTruthy();
      await choose(side === 'mine' ? /Tea ₹90\.00/ : /^₹640\.00: Diesel/);
      await waitFor(async () => {
        await at.phone.wake();
        expect(claimsAt(at)[0]?.record.state).toBe('submitted');
      });
      expect(spendsAt(at)).toEqual([
        ['Diesel for the van 640.00', ...(side === 'mine' ? ['Tea 90.00'] : [])],
      ]);
      await waitFor(async () => {
        await at.phone.wake();
        expect(await outbox()).toEqual([]);
      });
    },
    TEST_MS,
  );

  it.each([['newClaim'], ['giveUp']])(
    'sent from the website while more is typed here, shows both, and %s loses neither unseen',
    async (what) => {
      const at = await opened();
      await beginClaim();
      await fill('640', 'Diesel for the van');
      await saveSpend();
      await waitFor(async () => {
        await at.phone.wake();
        expect(claimsAt(at)).toHaveLength(1);
      });
      await press(t('expenses.addLine'));
      await type(t('expenses.amount'), '90');
      await at.phone.today();
      onWebsite(at, () => ({ state: 'submitted', submittedAt: '2026-11-28T05:00:00.000Z' }));
      // The claim was left open: the page has both sides, and the list says that there are two.
      await waitFor(async () => {
        await at.phone.wake();
        await tab('expenses');
        expect(screen.getByText(t('expenses.crossedTitle'))).toBeTruthy();
      });
      await press(t('expenses.backToAll'));
      expect(await screen.findByText(t('expenses.typedAfter'))).toBeTruthy();
      // The list says how it stands at the office, and with the office's sum.
      expect(screen.getByText(t('expenses.states.submitted'))).toBeTruthy();
      await press(/₹640\.00/);
      expect(await screen.findByText(t('expenses.crossedTitle'))).toBeTruthy();
      expect(screen.getByRole('header', { name: t('expenses.typedHere') })).toBeTruthy();
      expect(screen.getByRole('header', { name: t('expenses.atOffice') })).toBeTruthy();
      expect(screen.getByText('₹730.00')).toBeTruthy();
      if (what === 'giveUp') {
        await press(t('expenses.giveUp'));
        await press(t('expenses.giveUpYes'));
        await waitFor(() => {
          expect(screen.queryByText(t('expenses.typedAfter'))).toBeNull();
        });
        expect(await keptDrafts(engineLike())).toEqual([]);
      } else {
        await press(t('expenses.newWithMine'));
        await press(/^Spend 1.*₹90\.00/);
        await pick(t('expenses.categories.food'));
        await type(t('expenses.description'), 'Tea');
        await press(t('expenses.photograph'));
        await press('shutter');
        await saveSpend();
        await press(t('expenses.send'));
        await waitFor(async () => {
          await at.phone.wake();
          expect(claimsAt(at).map((c) => c.record.state)).toEqual(['submitted', 'submitted']);
        });
      }
      expect(spendsAt(at)).toEqual([
        ['Diesel for the van 640.00'],
        ...(what === 'giveUp' ? [] : [['Tea 90.00']]),
      ]);
      expect((await outbox()).filter((r) => r.status !== 'sent')).toEqual([]);
    },
    TEST_MS,
  );

  it(
    'takes no day still to come, and says so',
    async () => {
      const at = await opened();
      await beginClaim();
      await fill('640', 'Diesel for the van');
      await type(t('expenses.spentOn'), '01-12-2099');
      expect(await screen.findByText(t('expenses.wrong.dayToCome'))).toBeTruthy();
      await at.phone.wake();
      await at.phone.today();
      await at.phone.wake();
      expect(await outbox()).toEqual([]);
      expect(claimsAt(at)).toEqual([]);
    },
    TEST_MS,
  );
});

/** Whose drafts the phone holds, as the engine asks. */
const engineLike = () => ({ database: mockPhone.database, owner: PERSON, now: () => Date.now() });

describe('a check-in', () => {
  const checkIn = async () => {
    await tab('checkIn');
    await press(t('checkIn.takePhoto'));
    await press('shutter');
  };
  const nowhere = () => screen.queryByText(t('checkIn.notYet'));
  let over: () => void = () => undefined;
  afterEach(() => {
    over();
  });

  it(
    'stays on the page from the shutter to the office’s own record, however long that takes',
    async () => {
      const at = await opened();
      // The office takes the check-in, and no pull after that comes through.
      const push = mockPhone.api.syncPush;
      mockPhone.api.syncPush = (...args) => {
        at.signal.pulls = false;
        return push(...args);
      };
      const seen: string[] = [];
      let done = false;
      const look = () => {
        if (done) return;
        if (nowhere() !== null) seen.push('not checked in');
        setTimeout(look, 1);
      };
      over = () => {
        done = true;
      };
      look();
      await checkIn();
      expect(await screen.findByText(t('checkIn.inTitle'))).toBeTruthy();
      seen.length = 0;
      await waitFor(async () => {
        await at.phone.wake();
        expect(at.office.checkIns.size).toBe(1);
      });
      for (let i = 0; i < 3; i += 1) await at.phone.wake();
      expect(screen.getByText(t('checkIn.inTitle'))).toBeTruthy();
      expect(screen.getAllByText(t('checkIn.waits'))).toHaveLength(1);
      expect(await outbox()).toHaveLength(1);

      at.signal.pulls = true;
      await waitFor(async () => {
        await at.phone.wake();
        expect(screen.getByText(t('checkIn.hasIt'))).toBeTruthy();
      });
      expect(await outbox()).toEqual([]);
      expect(at.office.checkIns.size).toBe(1);
      expect(seen).toEqual([]);
    },
    TEST_MS,
  );

  it.each([[-2 * 24], [-2], [3]])(
    'is made at the office’s time on a phone whose clock is %s hours off, with its own beside',
    async (hours) => {
      const at = await opened(hours * HOUR_MS);
      const before = at.office.now();
      await checkIn();
      expect(
        await screen.findByText(
          t('checkIn.since', { place: t('checkIn.theOffice'), hour: hourOf(before) }),
        ),
      ).toBeTruthy();
      await waitFor(async () => {
        await at.phone.wake();
        expect(at.office.checkIns.size).toBe(1);
      });
      const [sent] = [...at.office.checkIns.values()];
      expect(Math.abs(Date.parse(String(sent?.at)) - before)).toBeLessThan(60_000);
      expect(Math.abs(Date.parse(String(sent?.deviceAt)) - before - hours * HOUR_MS)).toBeLessThan(
        60_000,
      );
      // Sent, it is still today's: the person is not asked to check in again.
      expect(screen.getByText(t('checkIn.inTitle'))).toBeTruthy();
    },
    TEST_MS,
  );

  it(
    'at a job with no site is made there, says that no place is set, and claims no distance',
    async () => {
      const at = await opened();
      const noon = new Date(Date.now()).toISOString();
      at.office.put('projects', at.projectId, { ...projectRecord(at.siteId), siteId: null });
      at.office.put('schedule_slots', officeId(), slotRecord(at.projectId, at.stepId, noon));
      await at.phone.wake();
      await tab('checkIn');
      // The visit stands first and chosen, as any other.
      await waitFor(() => {
        expect(screen.getByRole('radio', { selected: true }).props.accessibilityLabel).toMatch(
          /Bhanwar Lal.*Survey/,
        );
      });
      expect(await screen.findByText(t('checkIn.noSite'))).toBeTruthy();
      expect(screen.getByText(t('checkIn.withoutPlace'))).toBeTruthy();
      expect(screen.queryByText(/ m from | km from /)).toBeNull();
      at.office.setOnline(false);
      await press(t('checkIn.takePhoto'));
      await press('shutter');
      expect(await screen.findByText(t('checkIn.inTitle'))).toBeTruthy();
      // The office enters the site while the person is in: they leave the job as they came to it.
      at.office.put('projects', at.projectId, projectRecord(at.siteId));
      await press(t('checkIn.checkOut'));
      await press(t('checkIn.askOutYes'));
      await press('shutter');
      await waitFor(async () => {
        expect(await outbox()).toHaveLength(2);
      });
      expect(at.office.checkIns.size).toBe(0);
      at.office.setOnline(true);
      await waitFor(async () => {
        await at.phone.wake();
        expect(at.office.checkIns.size).toBe(2);
      });
      for (const [i, type] of ['site_in', 'site_out'].entries()) {
        const sent = [...at.office.checkIns.values()][i];
        expect(sent).toMatchObject({ type, projectId: at.projectId, geo: HERE });
        expect(sent).not.toHaveProperty('siteId');
      }
    },
    TEST_MS,
  );

  it(
    'out of a job the office took away is out of that job, not of the office',
    async () => {
      const at = await opened();
      await tab('checkIn');
      await pick(/Bhanwar Lal/);
      await press(t('checkIn.takePhoto'));
      await press('shutter');
      await waitFor(async () => {
        await at.phone.wake();
        expect(at.office.checkIns.size).toBe(1);
        expect(screen.getByText(t('checkIn.hasIt'))).toBeTruthy();
      });
      at.office.remove(at.projectId);
      await at.phone.wake();
      await press(t('checkIn.checkOut'));
      await press(t('checkIn.askOutYes'));
      await press('shutter');
      await waitFor(async () => {
        await at.phone.wake();
        expect(at.office.checkIns.size).toBe(2);
      });
      const [, out] = [...at.office.checkIns.values()];
      expect(out).toMatchObject({
        type: 'site_out',
        projectId: at.projectId,
        siteId: at.siteId,
      });
      expect(
        await screen.findByText(t('checkIn.outAt', { place: t('checkIn.aJob') })),
      ).toBeTruthy();
    },
    TEST_MS,
  );

  it(
    'stays when the phone cannot keep the change, with its place, and goes when it can',
    async () => {
      const at = await opened();
      const full = fullAfter(0);
      await checkIn();
      expect(await screen.findByText(t('checkIn.inTitle'))).toBeTruthy();
      await waitFor(async () => {
        const [draft] = await keptDrafts(engineLike());
        expect(draft?.value).toMatchObject({ type: 'office_in', position: HERE });
      });
      await at.phone.wake();
      expect(screen.getByText(t('checkIn.inTitle'))).toBeTruthy();
      expect(at.office.checkIns.size).toBe(0);
      full.mockRestore();
      await waitFor(async () => {
        await at.phone.wake();
        expect(at.office.checkIns.size).toBe(1);
      });
      expect([...at.office.checkIns.values()][0]).toMatchObject({ geo: HERE });
      const photos = await mockPhone.database.get<PhotoModel>(SYNC_TABLES.photos).query().fetch();
      expect(photos).toHaveLength(1);
      closeDrafts(mockPhone.database);
    },
    TEST_MS,
  );
});
