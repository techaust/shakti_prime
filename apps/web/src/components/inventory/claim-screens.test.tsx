import type { ClaimLogDto, ClaimWorkRowDto, WarrantyClaimDto } from '@shakti/contracts';
import { createTranslator, NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import type { ClaimRights } from '../../screens/warranty';
import { ClaimAside, ClaimBadge, ClaimBand, ClaimLog, ClaimSteps } from './claim-record';
import { ClaimWorkList } from './claim-work-list';

// The server's translator reads the request's catalogue; here it is the English one.
vi.mock('next-intl/server', () => ({
  getTranslations: (namespace: string) =>
    Promise.resolve(
      createTranslator({ locale: 'en', messages: en, namespace: namespace as 'warranty' }),
    ),
}));
vi.mock('./claim-tasks', () => ({
  ClaimTaskButton: ({ task, children }: { task: string; children: ReactNode }) => (
    <button data-task={task}>{children}</button>
  ),
}));

const NOW = new Date('2030-03-05T10:00:00.000Z');
const ID = '01990000-0000-7000-8000-00000000d001';
const ALL: ClaimRights = { works: true, sends: true, settles: true };
const NONE: ClaimRights = { works: false, sends: false, settles: false };

const html = (node: ReactNode) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      {node}
    </NextIntlClientProvider>,
  );

const row = (over: Partial<ClaimWorkRowDto> = {}): ClaimWorkRowDto =>
  ({
    id: ID,
    entityId: 1,
    claimNo: 'WC-33',
    customerName: 'Hari Singh Rathore',
    village: 'Phulera',
    state: 'raised',
    waitsFor: 'product',
    itemName: null,
    reportedFault: 'The motor does not start.',
    vendorName: null,
    supplierRmaRef: null,
    settlement: null,
    supplierSerialNo: null,
    rejectedReason: null,
    since: '2030-03-04T10:00:00.000Z',
    days: 1,
    askVendor: false,
    ...over,
  }) as ClaimWorkRowDto;

const listed = async (
  claim: ClaimWorkRowDto,
  rights: ClaimRights,
  view: 'with_us' | 'with_vendor' | 'finished' = 'with_us',
) =>
  html(
    await ClaimWorkList({
      rows: [claim],
      view,
      rightsOf: () => rights,
      companies: { 1: 'First company' },
      now: NOW,
    }),
  );

const WITH_VENDOR = {
  state: 'rma_raised',
  waitsFor: 'vendor_answer',
  itemName: 'Pump controller',
  vendorName: 'Vikas Electricals',
  supplierRmaRef: 'VE-118',
  days: 12,
} as const;

describe('ClaimWorkList', () => {
  it('gives each claim the one button that is the reader’s', async () => {
    const cases = [
      [row(), 'with_us', 'find', 'works'],
      [
        row({ state: 'serial_identified', waitsFor: 'replacement', itemName: 'Pump' }),
        'with_us',
        'replace',
        'works',
      ],
      [
        row({ state: 'replacement_issued', waitsFor: 'send_to_vendor', itemName: 'Pump' }),
        'with_us',
        'send',
        'sends',
      ],
      [row(WITH_VENDOR), 'with_vendor', 'answer', 'settles'],
    ] as const;
    for (const [claim, view, act, right] of cases) {
      expect(await listed(claim, { ...NONE, [right]: true }, view)).toContain(`act=${act}"`);
      expect(await listed(claim, { ...ALL, [right]: false }, view)).not.toContain('act=');
    }
  });

  it('says how long the vendor has had it, with their number', async () => {
    const text = await listed(row(WITH_VENDOR), NONE, 'with_vendor');
    expect(text).toContain('With Vikas Electricals');
    expect(text).toContain('Sent 12 days ago, their number VE-118');
    expect(await listed(row({ ...WITH_VENDOR, days: 0 }), NONE, 'with_vendor')).toContain(
      'Sent today',
    );
  });

  it('asks for the vendor’s answer once it is late', async () => {
    const late = await listed(
      row({ ...WITH_VENDOR, days: 15, askVendor: true }),
      NONE,
      'with_vendor',
    );
    expect(late).toContain('Ask Vikas Electricals for an answer');
    expect(late).toContain('Sent 15 days ago');
    expect(await listed(row(WITH_VENDOR), NONE, 'with_vendor')).not.toContain('Ask Vikas');
  });

  it('says how a finished one ended, and with what', async () => {
    const over = { waitsFor: null, days: null, itemName: 'Pump' } as const;
    const ended = (claim: Partial<ClaimWorkRowDto>) =>
      listed(row({ ...over, ...claim }), ALL, 'finished');
    expect(await ended({ state: 'closed', settlement: 'credit' })).toContain('Vendor gave credit');
    const sent = await ended({
      state: 'closed',
      settlement: 'replacement',
      supplierSerialNo: 'PC-9',
    });
    expect(sent).toContain('Vendor sent a new one');
    expect(sent).toContain('Serial number PC-9');
    const down = await ended({ state: 'rejected', rejectedReason: 'Rain damage' });
    expect(down).toContain('Turned down');
    expect(down).toContain('Rain damage');
    expect(down).not.toContain('act=');
  });

  it('names the product whoever sold the goods named, with its piece still to be found', async () => {
    const known = await listed(row({ itemName: 'Pump controller' }), ALL);
    expect(known).toContain('Which one is it?');
    expect(known).toContain('Pump controller');
    expect(known).toContain('act=find');
    const unknown = await listed(row(), ALL);
    expect(unknown).toContain('Which product is it?');
    expect(unknown).toContain('The store finds its serial number');
  });

  it('says that a customer is not shown, and names the company', async () => {
    const text = await listed(row({ customerName: null, village: null }), NONE);
    expect(text).toContain('Name not shown to you');
    expect(text).toContain('Claim WC-33, First company');
  });
});

const serial: NonNullable<WarrantyClaimDto['serial']> = {
  id: 's1',
  serialNo: 'PC-1',
  state: 'with_customer',
  warrantyUntil: '2031-01-31',
};

const claim = (over: Partial<WarrantyClaimDto> = {}): WarrantyClaimDto => ({
  id: ID,
  entityId: 1,
  claimNo: 'WC-33',
  state: 'raised',
  stateChangedAt: '2030-03-04T10:00:00.000Z',
  createdAt: '2030-03-04T10:00:00.000Z',
  account: { id: 'a1', name: 'Hari Singh Rathore' },
  site: null,
  item: null,
  serial: null,
  reportedFault: 'The motor does not start.',
  replacementSerial: null,
  vendor: null,
  raisedBy: null,
  supplierRmaRef: null,
  settlement: null,
  supplierSerial: null,
  rejectedReason: null,
  vendorWait: null,
  ...over,
});

const found: Partial<WarrantyClaimDto> = {
  item: { id: 'i1', sku: 'PC', name: 'Pump controller' },
  serial,
};
const vendor = { id: 'v1', name: 'Vikas Electricals' };

const band = async (it: WarrantyClaimDto, rights: ClaimRights) => {
  const element = await ClaimBand({
    claim: it,
    customer: it.account.name ?? '',
    rights,
    now: NOW,
  });
  return element === null ? '' : html(element);
};

describe('a claim’s page', () => {
  it('waits for one thing, with its button or who does it', async () => {
    const cases = [
      [claim(), 'find', 'The store finds it'],
      [claim({ ...found, state: 'serial_identified' }), 'replace', 'The store gives it'],
      [claim({ ...found, state: 'replacement_issued' }), 'send', 'The store sends it'],
      [claim({ ...found, state: 'rma_raised', vendor }), 'answer', 'The store records it'],
    ] as const;
    for (const [it, act, who] of cases) {
      expect(await band(it, ALL)).toContain(`data-task="${act}"`);
      const theirs = await band(it, NONE);
      expect(theirs).toContain(who);
      expect(theirs).not.toContain('<button');
    }
    expect(await band(claim({ ...found, state: 'closed' }), ALL)).toBe('');
    const down = claim({ state: 'rejected', rejectedReason: 'Rain damage' });
    expect(await band(down, ALL)).toContain('Rain damage');
  });

  it('says whether the faulty one is here or still with the customer', async () => {
    const out = claim({ ...found, state: 'replacement_issued' });
    expect(await band(out, NONE)).toContain('still with the customer');
    const back = claim({
      ...out,
      serial: { ...serial, state: 'faulty' },
    });
    expect(await band(back, NONE)).toContain('The faulty one is still here');
  });

  it('says since when the vendor has it, and to ask them once it is late', async () => {
    const sent = claim({
      ...found,
      state: 'rma_raised',
      stateChangedAt: '2030-02-18T10:00:00.000Z',
      vendor,
      supplierRmaRef: 'VE-118',
      vendorWait: { days: 14, ask: false },
    });
    // The day keeps together in a span of its own, so the words are read without the tags.
    const wordsOf = async (it: WarrantyClaimDto) =>
      (await band(it, ALL)).replaceAll(/<[^>]*>/g, '');
    expect(await wordsOf(sent)).toMatch(/Sent: 18-02-2030, \d\d:\d\d\. Their number: VE-118\./);
    expect(await band(sent, ALL)).toContain('has not answered yet');
    const late = { ...sent, vendorWait: { days: 15, ask: true } };
    expect(await band(late, ALL)).toContain('has not answered for 15 days');
    expect(await wordsOf(late)).toContain('Sent: 18-02-2030');
    expect(html(await ClaimBadge({ claim: late }))).toContain('Ask Vikas Electricals');
    // The step stands with its day too when the log could not be read.
    expect(html(await ClaimSteps({ claim: sent, log: undefined }))).toContain('18-02-2030');
  });

  it('has a badge for every state, and steps for all but one turned down', async () => {
    for (const state of [
      'raised',
      'serial_identified',
      'replacement_issued',
      'rma_raised',
      'closed',
      'rejected',
    ] as const) {
      expect(html(await ClaimBadge({ claim: claim({ state, vendor }) }))).not.toBe('');
      const steps = await ClaimSteps({ claim: claim({ state }), log: undefined });
      expect(steps === null).toBe(state === 'rejected');
    }
  });

  it('says who raised it, and the product of a claim by whoever sold the goods', async () => {
    const it_ = claim({ item: found.item ?? null, raisedBy: 'Neha Sharma' });
    const log: ClaimLogDto = {
      claimId: ID,
      steps: [{ kind: 'raised', at: '2030-03-01T10:00:00.000Z' }],
      delivery: null,
    };
    expect(html(await ClaimLog({ claim: it_, log, now: NOW }))).toContain('By Neha Sharma.');
    expect(html(await ClaimLog({ claim: claim(), log, now: NOW }))).not.toContain('By ');
    expect(html(await ClaimBadge({ claim: it_ }))).toContain('Which one is it?');
    const aside = async (its: WarrantyClaimDto) =>
      html(await ClaimAside({ claim: its, log, costs: undefined, opensOrder: false }));
    expect(await aside(it_)).toContain('Pump controller');
    expect(await aside(it_)).toContain('Not known yet');
    expect(await aside(claim())).toContain('Not known yet.');
  });

  it('tells what happened, the last first, and how the vendor answered', async () => {
    const log: ClaimLogDto = {
      claimId: ID,
      steps: [
        { kind: 'raised', at: '2030-03-01T10:00:00.000Z' },
        { kind: 'sent_to_vendor', at: '2030-03-02T10:00:00.000Z' },
        { kind: 'settled', at: '2030-03-04T10:00:00.000Z' },
      ],
      delivery: null,
    };
    const it_ = claim({ ...found, state: 'closed', vendor, settlement: 'credit' });
    const text = html(await ClaimLog({ claim: it_, log, now: NOW }));
    expect(text.indexOf('Settled')).toBeLessThan(text.indexOf('Sent to Vikas Electricals'));
    expect(text.indexOf('Sent to Vikas Electricals')).toBeLessThan(text.indexOf('Reported'));
    expect(text).toContain('They gave a credit note.');
  });

  it('shows what it cost only when the costs were read', async () => {
    const it_ = claim({
      ...found,
      state: 'rma_raised',
      vendor,
      replacementSerial: { ...serial, id: 's2', serialNo: 'PC-2' },
    });
    const aside = async (costs?: Parameters<typeof ClaimAside>[0]['costs']) =>
      html(await ClaimAside({ claim: it_, log: undefined, costs, opensOrder: true }));
    const blind = await aside();
    expect(blind).toContain('PC-2');
    expect(blind).not.toMatch(/₹|cost/i);
    const seen = await aside({
      claimId: ID,
      replacementCost: '9650.00',
      supplierCreditAmount: null,
    });
    expect(seen).toContain('₹9,650');
    expect(seen).toContain('Not yet');
  });
});
