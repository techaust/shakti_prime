// @vitest-environment jsdom
import type { LeadPeopleDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';

// "Who asked?" on a lead (docs/runs/phase7/fu-lead-asker.md, the people's side, P9 and P10): what
// it offers and what it sends.

const actions = vi.hoisted(() => ({ leadPeople: vi.fn(), setLeadPerson: vi.fn() }));
vi.mock('../../actions/lead-person', () => actions);
const { WhoAskedDialog } = await import('./who-asked-dialog');

const OPPORTUNITY = '01990000-0000-7000-8000-00000000e101';
const [HARIRAM, MUKESH] = [
  '01990000-0000-7000-8000-00000000e102',
  '01990000-0000-7000-8000-00000000e103',
];
const PEOPLE: LeadPeopleDto['people'] = [
  { id: HARIRAM, name: 'Hariram Farmer', role: 'owner', phoneLast4: '7181' },
  { id: MUKESH, name: 'Mukesh Farmer', role: 'family', phoneLast4: null },
];

let root: Root;
const onSet = vi.fn();
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  actions.setLeadPerson.mockResolvedValue({
    ok: true,
    data: { entityId: 1, opportunityId: OPPORTUNITY, contactId: MUKESH, notSent: 0 },
  });
});
afterEach(() => {
  act(() => {
    root.unmount();
  });
  document.body.replaceChildren();
  vi.clearAllMocks();
});

const settled = () =>
  act(async () => {
    for (let i = 0; i < 20; i += 1) await Promise.resolve();
  });

async function open(contactId: string | null) {
  actions.leadPeople.mockResolvedValue({ ok: true, data: { contactId, people: PEOPLE } });
  act(() => {
    root.render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
        <WhoAskedDialog
          lead={{ entityId: 1, opportunityId: OPPORTUNITY }}
          returnFocusTo={() => []}
          onCancel={() => undefined}
          onSet={onSet}
        />
      </NextIntlClientProvider>,
    );
  });
  await settled();
}

const field = (name: string) =>
  document.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[name="${name}"]`);
const choice = (value: string) =>
  document.querySelector<HTMLInputElement>(`[name="person"][value="${value}"]`);
const submit = () => document.querySelector<HTMLButtonElement>('button[type="submit"]');
function fill(name: string, value: string) {
  const input = field(name);
  if (input === null) throw new Error(`no field ${name}`);
  input.value = value;
}
async function choose(value: string) {
  act(() => {
    choice(value)?.click();
  });
  await settled();
}
async function save() {
  act(() => {
    submit()?.click();
  });
  await settled();
}

describe('who asked on a lead', () => {
  it('is nobody until chosen, where the lead names nobody', async () => {
    await open(null);
    expect(document.querySelectorAll('[name="person"]:checked')).toHaveLength(0);
    expect(submit()?.disabled).toBe(true);
    expect(document.body.textContent).toContain('Hariram Farmer Owner · phone ending 7181');
    expect(document.body.textContent).toContain('no phone number');
  });

  it('opens on the person it names, and asks for the number they have not', async () => {
    await open(MUKESH);
    expect(choice(MUKESH)?.checked).toBe(true);
    fill('phone', '98765 40913');
    fill('reason', 'His father said so');
    await save();
    expect(actions.setLeadPerson.mock.calls[0]?.[0]).toEqual({
      entityId: 1,
      opportunityId: OPPORTUNITY,
      person: { kind: 'known', contactId: MUKESH, phone: '98765 40913' },
      reason: 'His father said so',
      seen: { askedBy: { id: MUKESH, name: 'Mukesh Farmer' } },
    });
    expect(onSet).toHaveBeenCalledOnce();
    // Somebody with a number is not asked for another.
    await choose(HARIRAM);
    expect(field('phone')).toBeNull();
  });

  it('says who is named by now when somebody else changed it, and replaces them only then', async () => {
    await open(HARIRAM);
    const vikas = { id: '01990000-0000-7000-8000-00000000e104', name: 'Vikas Farmer' };
    actions.setLeadPerson.mockResolvedValueOnce({
      ok: false,
      error: 'changed_since_read',
      asRead: { changed: ['askedBy'], by: null, at: null, now: { askedBy: vikas } },
    });
    await choose(MUKESH);
    fill('phone', '98765 40913');
    fill('reason', 'His father said so');
    await save();
    expect(onSet).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('The person on the lead');
    expect(document.body.textContent).toContain('Hariram Farmer');
    expect(document.body.textContent).toContain('Vikas Farmer');
    expect(field('reason')?.value).toBe('His father said so');
    await save();
    expect(actions.setLeadPerson.mock.calls[1]?.[0]).toMatchObject({
      person: { contactId: MUKESH },
      seen: { askedBy: vikas },
    });
    expect(onSet).toHaveBeenCalledOnce();
  });

  it('takes a new person with their name, and says who they are to the customer', async () => {
    await open(HARIRAM);
    expect(field('name')).toBeNull();
    await choose('someone_else');
    fill('name', 'Vikas Farmer');
    fill('reason', 'He said so himself');
    await save();
    expect(actions.setLeadPerson.mock.calls[0]?.[0]).toMatchObject({
      person: { kind: 'new', name: 'Vikas Farmer', role: 'family' },
    });
  });

  it('says what is still to be typed, sends nothing and goes to it', async () => {
    await open(HARIRAM);
    await choose('someone_else');
    await save();
    expect(document.body.textContent).toContain('Enter their name.');
    expect(document.activeElement).toBe(field('name'));
    fill('name', 'Vikas Farmer');
    await save();
    expect(document.body.textContent).not.toContain('Enter their name.');
    expect(document.body.textContent).toContain('Say who told you.');
    expect(document.activeElement).toBe(field('reason'));
    expect(actions.setLeadPerson).not.toHaveBeenCalled();
  });
});
