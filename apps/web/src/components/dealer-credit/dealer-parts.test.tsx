import type { DealerStandingDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import en from '../../../messages/en.json';
import { CreditFacts, EarlierFigures, HeldOrders, LimitUse, OldestInvoice } from './dealer-parts';

const words = en.dealerCredit.one;
const dealer = (over: Partial<DealerStandingDto> = {}): DealerStandingDto => ({
  entityId: 2,
  accountId: '01990000-0000-7000-8000-000000000001',
  name: 'Shree Traders',
  town: 'Dausa',
  reasons: [],
  creditLimit: '300000.00',
  creditDays: 30,
  outstanding: '120000.00',
  asOf: '2026-12-23',
  confirmedUnpaid: '30000.00',
  exposure: '150000.00',
  left: '150000.00',
  overBy: null,
  oldestUnpaidInvoiceNo: null,
  oldestUnpaidInvoiceDate: null,
  oldestUnpaidAgeDays: null,
  lateDays: null,
  heldOrders: 0,
  readyOrders: 0,
  fromTally: true,
  enteredByName: null,
  held: [],
  ...over,
});
const held = (n: number) => ({
  orderId: `01990000-0000-7000-8000-00000000020${String(n)}`,
  orderNo: `SO-118${String(n)}`,
  total: '240000.00',
  heldAt: '2026-12-20T06:00:00.000Z',
  reason: 'credit_overdue' as const,
});

const draw = (part: ReactNode) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      {part}
    </NextIntlClientProvider>,
  );
const text = (part: ReactNode) =>
  draw(part)
    .replaceAll(/<[^>]*>/g, ' ')
    .replaceAll(/\s+/g, ' ');

describe('how the limit is used', () => {
  it('says it in words, with what is left', () => {
    const page = text(<LimitUse dealer={dealer()} />);
    expect(page).toContain('₹1,50,000.00 of ₹3,00,000.00');
    expect(page).toContain('₹1,50,000.00 is left.');
  });

  it('says by how much it is over', () => {
    expect(
      text(
        <LimitUse
          dealer={dealer({
            exposure: '325000.00',
            outstanding: '295000.00',
            left: null,
            overBy: '25000.00',
          })}
        />,
      ),
    ).toContain('Over the limit by ₹25,000.00');
  });

  it('has a sentence and no bar with no limit set', () => {
    const page = text(<LimitUse dealer={dealer({ creditLimit: null, left: null })} />);
    expect(page).toContain(words.noLimitTitle);
    expect(page).not.toContain(words.owedAndOrdered);
  });

  it('does not write dues nobody entered as nothing owed', () => {
    const none = dealer({ outstanding: null, asOf: null, fromTally: false });
    for (const part of [
      <LimitUse key="u" dealer={none} />,
      <CreditFacts key="f" dealer={none} />,
    ]) {
      expect(text(part)).toContain(en.dealerCredit.from.none);
    }
  });
});

describe('the orders that wait', () => {
  it('names the one with its amount and reason, and leads to it', () => {
    const page = draw(<HeldOrders dealer={dealer({ heldOrders: 1, held: [held(1)] })} />);
    expect(page).toContain('Order SO-1181 for ₹2,40,000.00 is held');
    expect(page).toContain(words.heldWhy.credit_overdue);
    expect(page).toContain(`href="/orders/2/${held(1).orderId}"`);
  });

  it('lists several, each with its own way, and counts those it does not name', () => {
    const page = draw(<HeldOrders dealer={dealer({ heldOrders: 24, held: [held(1), held(2)] })} />);
    expect(page).toContain('24 orders are held');
    expect(page.match(/href="\/orders\/2\//g)).toHaveLength(2);
  });

  it('says of one whose credit is in order by now that it can be confirmed', () => {
    const ready = { ...held(1), reason: null };
    const one = draw(
      <HeldOrders dealer={dealer({ heldOrders: 1, readyOrders: 1, held: [ready] })} />,
    );
    expect(one).toContain('Order SO-1181 for ₹2,40,000.00 can be confirmed');
    expect(one).toContain(words.heldWhy.none);
    expect(one).not.toContain('is held');
    const both = draw(
      <HeldOrders dealer={dealer({ heldOrders: 2, readyOrders: 1, held: [ready, held(2)] })} />,
    );
    expect(both).toContain('SO-1181 for ₹2,40,000.00, can be confirmed now');
  });

  it('shows no band when none waits', () => {
    expect(draw(<HeldOrders dealer={dealer()} />)).toBe('');
  });
});

it('says where the figure comes from', () => {
  expect(text(<CreditFacts dealer={dealer()} />)).toContain('Tally, 23-12-2026');
  expect(
    text(<CreditFacts dealer={dealer({ fromTally: false, enteredByName: 'Pooja Agarwal' })} />),
  ).toContain('Pooja Agarwal, 23-12-2026');
});

it('says how old the oldest invoice is and by how much it is late, or that there is none', () => {
  const page = text(
    <OldestInvoice
      dealer={dealer({
        oldestUnpaidInvoiceNo: 'INV-0912',
        oldestUnpaidInvoiceDate: '2026-10-31',
        oldestUnpaidAgeDays: 53,
        lateDays: 23,
      })}
    />,
  );
  expect(page).toContain('53 days');
  expect(page).toContain('23 days');
  expect(text(<OldestInvoice dealer={dealer()} />)).toContain(words.noInvoice);
});

it('says that figures of Tally are not kept, and when nothing was entered', () => {
  const none = { accountId: dealer().accountId, entityId: 2, terms: [], outstanding: [] };
  const page = text(<EarlierFigures history={none} fromTally />);
  expect(page).toContain(words.earlierNone);
  expect(page).toContain('Figures from Tally are not kept here');
  expect(text(<EarlierFigures history={none} fromTally={false} />)).not.toContain('Tally');
});
