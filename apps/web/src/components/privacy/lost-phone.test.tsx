// @vitest-environment jsdom
import { newId, type IncidentPhoneDto, type PrivacyIncidentDto } from '@shakti/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  button,
  choose,
  click,
  field,
  mount,
  select,
  settled,
  type,
  unmount,
} from '../../testing/mount';
import { router } from '../../testing/navigation';
import type { LostPhone } from './privacy-dialogs';
import { PrivacyIncidentScreen } from './privacy-incident-screen';
import { RecordIncident } from './privacy-incidents-screen';

// fu-phone-empty: the entry for a lost phone in the register of privacy incidents, and what the
// entry says of the phone afterwards. The server actions are stand-ins.

const record = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => import('../../testing/navigation'));
vi.mock('../../actions/privacy', () => ({ recordPrivacyIncident: record }));

const phone: IncidentPhoneDto = {
  id: newId(),
  personId: newId(),
  person: 'Naveen Rao',
  name: 'Itel P55',
  lastSeenAt: '2026-12-24T05:00:00.000Z',
  waiting: { changes: 5, photos: 2, reportedAt: '2026-12-24T05:00:00.000Z' },
  emptyAskedAt: '2026-12-24T06:00:00.000Z',
  emptiedAt: null,
  companies: [
    { entityId: 1, incidentId: null },
    { entityId: 2, incidentId: null },
  ],
};
const lost: LostPhone = {
  phone,
  companies: [
    { id: 1, name: 'Shakti Supreme' },
    { id: 2, name: 'Shakti Motor Pumps' },
  ],
};

const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');
const happened = () => {
  const box = document.getElementById('incident-nature');
  if (!(box instanceof HTMLTextAreaElement)) throw new Error('no box for what happened');
  return box.value;
};
/** The dialog comes in a file of its own, the first time it is asked for. */
const opened = () =>
  vi.waitFor(async () => {
    await settled();
    expect(dialog()).not.toBeNull();
  });

beforeEach(() => {
  record.mockResolvedValue({ ok: true, data: { id: 'made', entityId: 2 } });
});
afterEach(async () => {
  await unmount();
  vi.clearAllMocks();
});

describe('the entry for a lost phone', () => {
  it('opens by itself with what is known of the phone, and again from the button once called off', async () => {
    await mount(<RecordIncident entityId={1} lost={lost} />);
    await opened();
    const words = happened();
    expect(words).toMatch(
      /^The phone Itel P55, which Naveen Rao uses for Shakti Field, was reported lost or stolen\./,
    );
    expect(words).toContain('5 changes and 2 photos were waiting to be sent.');
    expect(field('incident-detected').value).not.toBe('');
    await click(button('Cancel', dialog() ?? undefined));
    await settled();
    expect(dialog()).toBeNull();
    await click(button('Record incident'));
    await opened();
    expect(happened()).toBe(words);
  });

  it('is made for the company chosen, with the phone, and leads to that company’s entry', async () => {
    await mount(<RecordIncident entityId={1} lost={lost} />);
    await opened();
    await choose(select('incident-company'), '2');
    await type(field('incident-records'), '3');
    await click(button('Record incident', dialog() ?? undefined));
    await settled();
    expect(record).toHaveBeenCalledTimes(1);
    expect(record.mock.calls[0]?.[0]).toMatchObject({
      entityId: 2,
      phoneId: phone.id,
      recordsAffected: 3,
    });
    expect(router.push).toHaveBeenCalledWith('/admin/privacy/incidents/made?company=2');
  });

  it('asks for no company while the phone waits in one alone', async () => {
    await mount(
      <RecordIncident entityId={1} lost={{ phone, companies: lost.companies.slice(0, 1) }} />,
    );
    await opened();
    expect(document.getElementById('incident-company')).toBeNull();
  });

  it('is of no phone where the register was opened for none', async () => {
    await mount(<RecordIncident entityId={1} />);
    await settled();
    expect(dialog()).toBeNull();
    await click(button('Record incident'));
    await opened();
    expect(happened()).toBe('');
  });
});

describe('what an entry says of its phone', () => {
  const incident = (of: Partial<NonNullable<PrivacyIncidentDto['phone']>>): PrivacyIncidentDto => ({
    id: newId(),
    entityId: 1,
    detectedAt: '2026-12-24T06:00:00.000Z',
    nature: 'A field phone was lost',
    recordsAffected: 3,
    boardDueAt: '2026-12-27T06:00:00.000Z',
    peopleDueAt: '2026-12-27T06:00:00.000Z',
    boardNotifiedAt: null,
    peopleNotifiedAt: null,
    boardLate: false,
    peopleLate: false,
    steps: [],
    closedAt: null,
    phone: { emptiedAt: null, takenBack: false, personId: phone.personId, ...of },
  });
  const show = (of: Parameters<typeof incident>[0], opensPhones = true) =>
    mount(
      <PrivacyIncidentScreen
        incident={incident(of)}
        company="Shakti Supreme"
        canWrite
        opensPhones={opensPhones}
      />,
    );
  const text = () => document.body.textContent;
  const way = () => document.querySelector(`a[href="/hr/phones/${phone.personId}"]`);

  it('waits until the phone itself says that it is empty', async () => {
    await show({});
    expect(text()).toContain('The phone has not said that it is empty yet.Waiting');
    expect(way()?.textContent).toBe("Open this person's phones");
  });

  it('says when it was emptied', async () => {
    await show({ emptiedAt: '2026-12-24T07:00:00.000Z' });
    expect(text()).toMatch(/Emptied on 24-12-2026.+Done/);
    expect(text()).not.toContain('Waiting');
  });

  it('says that the office took the order back, and waits for nothing', async () => {
    await show({ takenBack: true });
    expect(text()).toContain(
      'The office took this back, so what is on the phone stays on it.Taken back',
    );
    expect(text()).not.toContain('The phone has not said');
  });

  it.each([
    ['who does not see the phone', { personId: null }, true],
    ['who may open nobody’s phones', {}, false],
  ])('has no way to the phones for a reader %s', async (_who, of, opensPhones) => {
    await show(of, opensPhones);
    expect(way()).toBeNull();
  });
});
