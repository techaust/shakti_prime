import type { HomeFirstStepDto, HomeFirstStepsDto, StaffRoleKey } from '@shakti/contracts';
import { grantsForRole } from '@shakti/db/testing';
import { createTranslator, NextIntlClientProvider } from 'next-intl';
import { createElement } from 'react';
import { renderToReadableStream } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { homeReach } from '../../screens/menu-access';
import { FirstSteps, somethingComesFirst, type FirstStepsViewer } from './first-steps';

// What comes first on Home (docs/runs/phase7/fu-first-morning.md point 1), in the words a person
// reads: the list of an Executive on the first morning, and the lines of those who wait for it.

vi.mock('next-intl/server', () => ({
  getTranslations: (namespace: string) =>
    Promise.resolve(
      createTranslator({ locale: 'en', messages: en, namespace: namespace as 'home' }),
    ),
}));
const answer = vi.hoisted(() => ({ parts: [] as unknown[], coversGroup: true, ok: true }));
vi.mock('./reads', () => ({
  readFirstSteps: () =>
    Promise.resolve(
      answer.ok
        ? { ok: true, data: { parts: answer.parts, coversGroup: answer.coversGroup } }
        : { ok: false, error: 'internal', reference: 'ABC123' },
    ),
}));
vi.mock('../../actions/handover', () => ({ savePresence: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const COMPANIES = {
  1: 'Shakti Supreme',
  2: 'Shakti Motor Pumps',
  3: 'Agro Solar Hub',
  4: 'RCREF',
};
const viewer = (roleKey: StaffRoleKey, ids: number[] = [1, 2, 3, 4]): FirstStepsViewer => {
  const grants = grantsForRole(roleKey);
  return {
    reach: homeReach(
      ids.map((entityId) => ({ entityId, roleKey, grants })),
      ids,
      'me',
      grants,
    ),
    companies: COMPANIES,
    mayWiden: false,
    roles: ids.map(() => roleKey),
  };
};
const say = (
  steps: HomeFirstStepDto[],
  over: Partial<HomeFirstStepsDto> = {},
  ids = [1, 2, 3, 4],
) => {
  answer.parts = ids.map((entityId) => ({
    entityId,
    steps,
    ownLeads: null,
    onStaffList: null,
    ...over,
  }));
};

/** The section as the page draws it, and the words alone. */
async function show(of: FirstStepsViewer, primary = true) {
  const section = createElement(FirstSteps, { viewer: of, primary });
  const english = { locale: 'en', messages: en, timeZone: 'Asia/Kolkata', children: section };
  const stream = await renderToReadableStream(createElement(NextIntlClientProvider, english));
  await stream.allReady;
  const html = await new Response(stream).text();
  const words = html
    .replace(/<[^>]+>/g, ' ')
    .replaceAll('&#x27;', "'")
    .replaceAll('&amp;', '&')
    .replace(/\s+/g, ' ')
    .trim();
  return { html, words };
}

const FIRST_MORNING: HomeFirstStepDto[] = [
  { step: 'company_details', missing: ['address', 'gstin', 'bank'] },
  { step: 'gst_rates', items: 0, withoutRate: 0, anyRate: false, noSplit: ['commercial_epc'] },
  { step: 'people', active: 0, invited: 0, withoutTeam: 0 },
  { step: 'items' },
  { step: 'price_list', inUse: false, drafts: 0, tiersWithout: [] },
  { step: 'hub' },
  { step: 'vendor' },
  { step: 'staff_list', missing: ['shift', 'leave_type', 'person'] },
  { step: 'lead_sources' },
];

beforeEach(() => {
  answer.ok = true;
  answer.coversGroup = true;
});

describe('what comes first', () => {
  it('opens the first two steps of an Executive, and gives each other one line', async () => {
    say(FIRST_MORNING);
    const { html, words } = await show(viewer('executive'));
    expect(words).toContain('What comes first 9');
    expect(words).toContain(
      'You · Missing for Shakti Supreme, Shakti Motor Pumps, Agro Solar Hub and 1 more: address, GST number and bank account.',
    );
    expect(words).toContain(
      'No rate is set, so nothing can be quoted and no purchase order approved.',
    );
    // Two buttons; the rest are the names of what to do, each a link, with who does it.
    expect(html.match(/aria-label="Open: /g)).toHaveLength(2);
    expect(words).toMatch(/Add the items you sell You or the Inventory Manager/);
    expect(words).toMatch(/Start the staff list You or HR/);
    expect(words).not.toContain('Goods have nowhere to arrive');
    // The words of the whole list, which is read in about ten seconds.
    expect(words.split(' ').length).toBeLessThan(120);
  });

  it('is nothing at all once nothing is missing', async () => {
    say([]);
    expect(await show(viewer('executive'))).toMatchObject({ words: '' });
    expect(await somethingComesFirst(viewer('executive'))).toBe(false);
  });

  it('says how far a step is, and what is next', async () => {
    say([
      { step: 'gst_rates', items: 12, withoutRate: 3, anyRate: true, noSplit: ['commercial_epc'] },
      { step: 'price_list', inUse: false, drafts: 1, tiersWithout: [] },
    ]);
    const { words } = await show(viewer('executive'));
    expect(words).toContain('3 of 12 items have no rate, so they can’t be quoted or bought.');
    expect(words).not.toContain('No split');
    expect(words).toContain('One list waits for approval.');

    say([
      { step: 'gst_rates', items: 12, withoutRate: 0, anyRate: true, noSplit: ['commercial_epc'] },
    ]);
    expect((await show(viewer('executive'))).words).toContain(
      'No split of goods and services is set for commercial solar projects',
    );
    say([{ step: 'price_list', inUse: true, drafts: 0, tiersWithout: ['Dealer price'] }], {}, [1]);
    expect((await show(viewer('executive', [1]))).words).toContain(
      'Customers of Shakti Supreme buy at Dealer price, and no such list is in use.',
    );
  });

  it('names the split alone once every item has its rate', async () => {
    const split: HomeFirstStepDto = {
      step: 'gst_rates',
      items: 2,
      withoutRate: 0,
      anyRate: true,
      noSplit: ['commercial_epc'],
    };
    say([split]);
    expect((await show(viewer('executive'))).words).toContain('Set the split for solar You or');
    say([split], {}, [3]);
    expect((await show(viewer('store_manager', [3]))).words).toContain(
      'The split for solar is missing Ask an Executive or Accounts ·',
    );
    // Accounts of one company may not set what every company shares.
    answer.coversGroup = false;
    expect((await show(viewer('accounts', [3]))).words).toContain(
      'The split for solar is missing Ask an Executive who works in every company ·',
    );
  });

  it('tells a converter whom to ask, with no button of somebody else’s', async () => {
    say(
      [
        { step: 'gst_rates', items: 2, withoutRate: 1, anyRate: true, noSplit: [] },
        { step: 'price_list', inUse: false, drafts: 0, tiersWithout: [] },
      ],
      {},
      [3],
    );
    const { html, words } = await show(viewer('tele_caller_lc', [3]));
    expect(words).toContain('What your work still needs');
    expect(words).toContain('GST rates are missing Ask an Executive or Accounts ·');
    expect(words).toContain('A price list is missing Ask an Executive ·');
    expect(html).not.toMatch(/<a |<button/);
  });

  it('says why leads do not come to a person, with their own switch', async () => {
    say([], { ownLeads: { off: true, notSet: true } }, [3]);
    const converter = await show(viewer('tele_caller_lc', [3]));
    expect(converter.words).toContain('Qualified leads do not come to you');
    expect(converter.words).toContain(
      '“Taking new leads” is off for you. You are not set to take qualified leads. Ask your Sales Team Lead.',
    );
    expect(converter.html).toContain('aria-label="Turn it on: taking new leads"');

    say([], { ownLeads: { off: true, notSet: false } }, [1, 3]);
    const caller = await show(viewer('tele_caller_cc', [1, 3]));
    expect(caller.words).toContain('New leads do not come to you');
    expect(caller.words).toContain(
      '“Taking new leads” is off for you in Shakti Supreme and Agro Solar Hub.',
    );

    say([], { ownLeads: { off: false, notSet: true } }, [3]);
    const waits = await show(viewer('tele_caller_lc', [3]));
    expect(waits.html).not.toContain('<button');
  });

  it('names to the team lead who is set to take leads and is away', async () => {
    say([{ step: 'converter', off: ['Priya Sharma'] }], {}, [3]);
    const { words } = await show(viewer('sales_team_lead', [3]));
    expect(words).toContain('Nobody takes qualified leads now');
    expect(words).toContain('Priya Sharma is set to take them but has “Taking new leads” off.');
  });

  it('sends somebody on no staff list to HR', async () => {
    say([], { onStaffList: false }, [3]);
    const { words } = await show(viewer('field_engineer', [3]));
    expect(words).toContain('You are not on the staff list');
    expect(words).toContain('Ask HR to add you.');
  });

  it('says that it could not be read, rather than that nothing is missing', async () => {
    answer.ok = false;
    const { words } = await show(viewer('executive'));
    expect(words).toContain('We couldn’t load what comes first.');
    expect(await somethingComesFirst(viewer('executive'))).toBe(false);
  });
});
