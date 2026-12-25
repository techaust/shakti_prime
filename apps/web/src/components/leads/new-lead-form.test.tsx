// @vitest-environment jsdom
import type { PipelineDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import type { ComponentProps } from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { handOverPhone } from '../../calls/new-lead-phone';
import type { leadProblems } from '../../screens/lead-check';
import { NewLeadForm } from './new-lead-form';

// What the form does with a press on Save. Its checks and the words of a refusal come after the page
// (js-budget.json), so a press before they are here, and one they never come for, count as well.

const server = vi.hoisted(() => ({
  takeEnquiry: vi.fn(),
  /** What holds the code of the checks back, and whether it can come at all. */
  checks: { held: Promise.resolve(), gone: false },
}));
vi.mock('../../actions/crm', () => ({ takeEnquiry: server.takeEnquiry }));
vi.mock('../../actions/pin-codes', () => ({ lookupPin: vi.fn() }));
vi.mock('next/navigation', () => ({
  usePathname: () => '/leads/new',
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock('../../screens/lead-check', async (original) => {
  const real = await original<{ leadProblems: typeof leadProblems }>();
  await server.checks.held;
  return {
    get leadProblems() {
      if (server.checks.gone) throw new Error('no signal');
      return real.leadProblems;
    },
  };
});

const pipeline: PipelineDto = {
  id: '01990000-0000-7000-8000-000000000001',
  entityId: null,
  key: 'farmer_pumps',
  name: 'Farmer pumps',
  segment: 'farmer_pumps',
  stages: [],
} as unknown as PipelineDto;

let host: HTMLElement;
let root: Root;
const box = (name: string) =>
  host.querySelector<HTMLInputElement>(`[name="${name}"]`) ?? new HTMLInputElement();
const wait = () =>
  act(async () => {
    await new Promise((done) => setTimeout(done, 20));
  });
async function save() {
  act(() => {
    host
      .querySelector('form')
      ?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });
  await wait();
}
function fill(phone = '98765 43210') {
  box('name').value = 'Ramesh Choudhary';
  box('phone').value = phone;
  act(() => {
    box('pipelineKey').click();
  });
}
async function show(props: Partial<ComponentProps<typeof NewLeadForm>> = {}) {
  act(() => {
    root.render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
        <NewLeadForm
          companies={[{ id: 1, name: 'Shakti Supreme', mayMakeDealer: false, mayCall: false }]}
          pipelines={[pipeline]}
          cancelHref="/leads"
          {...props}
        />
      </NextIntlClientProvider>,
    );
  });
  await Promise.resolve();
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  // Nothing has a size in jsdom.
  vi.stubGlobal(
    'ResizeObserver',
    vi.fn(function observer() {
      return { observe: vi.fn(), disconnect: vi.fn() };
    }),
  );
  server.takeEnquiry.mockReset();
  server.checks.gone = false;
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => {
    root.unmount();
  });
  host.remove();
  vi.unstubAllGlobals();
});

describe('a press on Save', () => {
  it('waits for the checks when it comes before them, and sends one lead for two presses', async () => {
    let arrive: () => void = () => undefined;
    server.checks.held = new Promise((done) => {
      arrive = done;
    });
    server.takeEnquiry.mockResolvedValue({ ok: false, error: 'internal' });
    await show();
    fill();
    await save();
    await save();
    expect(server.takeEnquiry).not.toHaveBeenCalled();
    arrive();
    await wait();
    expect(server.takeEnquiry).toHaveBeenCalledTimes(1);
  });

  it('says every wrong box at once, under itself, and goes to the first', async () => {
    await show();
    await wait();
    box('phone').value = '98765';
    await save();
    expect(server.takeEnquiry).not.toHaveBeenCalled();
    const { name, wants } = en.leadNew.problem;
    expect(host.textContent).toContain(name);
    expect(host.textContent).toContain(wants);
    expect(box('phone').getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(box('name'));
  });

  it('sends the lead all the same when the checks cannot come: the server checks it', async () => {
    server.checks.gone = true;
    server.takeEnquiry.mockResolvedValue({
      ok: false,
      error: 'phone_invalid',
      field: 'contact.phone',
    });
    await show();
    await wait();
    fill('98765');
    await save();
    await wait();
    expect(server.takeEnquiry).toHaveBeenCalledTimes(1);
    const line = host.querySelector('#lead-phone-error [role="alert"]');
    expect(line?.textContent).toBe(en.errors.phone_invalid);
    expect(document.activeElement).toBe(box('phone'));
  });

  it('says a refusal that is about no box once, under the form', async () => {
    server.takeEnquiry.mockResolvedValue({ ok: false, error: 'not_saved' });
    await show();
    await wait();
    fill();
    await save();
    await wait();
    const alerts = [...host.querySelectorAll('[role="alert"]')].map((one) => one.textContent);
    expect(alerts).toEqual([en.errors.not_saved]);
  });
});

describe('the number of a call the screen-pop opened the form for', () => {
  it('stands in its box, and never over one that was typed', async () => {
    handOverPhone('+919876543210');
    await show();
    await wait();
    expect(box('phone').value).toBe('98765 43210');
    act(() => {
      root.render(null);
    });
    handOverPhone('+919812345678');
    await show();
    box('phone').value = '90000 00001';
    await wait();
    expect(box('phone').value).toBe('90000 00001');
  });
});
