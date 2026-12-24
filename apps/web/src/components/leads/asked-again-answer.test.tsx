// @vitest-environment jsdom
import { toast } from '@shakti/ui';
import { NextIntlClientProvider } from 'next-intl';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';

// What the two forms answer when an enquiry joined a lead that is open already: whose lead it is,
// and who asked when that is somebody else (docs/runs/phase7/fu-lead-asker.md, the people's side,
// P7).

const takeEnquiry = vi.hoisted(() => vi.fn());
vi.mock('../../actions/crm', () => ({ takeEnquiry }));
vi.mock('../../actions/pin-codes', () => ({ lookupPin: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
const { NewLeadForm } = await import('./new-lead-form');
const { WalkInForm } = await import('./walk-in-form');

const companies = [{ id: 1, name: 'Shakti Supreme', mayMakeDealer: false }];
let root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  takeEnquiry.mockResolvedValue({
    ok: true,
    data: { outcome: 'attached', account: { id: 'a', name: 'Hariram Farmer' } },
  });
});
afterEach(() => {
  act(() => {
    root.unmount();
  });
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

async function answerTo(form: ReactNode, name: string): Promise<unknown> {
  const said = vi.spyOn(toast, 'success').mockImplementation(() => undefined);
  act(() => {
    root.render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
        {form}
      </NextIntlClientProvider>,
    );
  });
  const input = document.querySelector<HTMLInputElement>('[name="name"]');
  const village = document.querySelector<HTMLInputElement>('[name="village"]');
  if (input === null) throw new Error('no field for the name');
  input.value = name;
  if (village !== null) village.value = 'Bagru';
  await act(async () => {
    document.querySelector('form')?.requestSubmit();
    for (let i = 0; i < 20; i += 1) await Promise.resolve();
  });
  return said.mock.calls[0]?.[0];
}

describe.each([
  ['a new lead', <NewLeadForm key="new" companies={companies} pipelines={[]} sources={[]} />],
  ['a walk-in', <WalkInForm key="walk" companies={companies} pipelines={[]} consent={undefined} />],
])('%s added to an open lead', (_, form) => {
  it('says whose lead it is and who asked', async () => {
    expect(await answerTo(form, 'Mukesh Farmer')).toBe(
      'Hariram Farmer already has an open lead for this. The enquiry from Mukesh Farmer was added to it.',
    );
  });

  it('says one name when it is the same person', async () => {
    expect(await answerTo(form, 'Hariram Farmer')).toBe(
      'Hariram Farmer already has an open lead for this. The enquiry was added to it.',
    );
  });
});
