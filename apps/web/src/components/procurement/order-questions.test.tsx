// @vitest-environment jsdom
import type { ReceiptMovedOnDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { ReverseQuestion } from './order-questions';

const reverse = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock('../../actions/purchase-orders', () => ({ reverseGoodsReceipt: reverse }));

const words = en.procurement.receipts;
// By a name of its own: `errors-catalogue.test.ts` reads every reason written out as an error's.
const why = 'transfer' as const;
const movedOn: ReceiptMovedOnDto = {
  item: 'Solar cable',
  unit: 'metre',
  qty: '20.000',
  serialNo: null,
  reason: why,
  from: 'A1',
  to: 'B2',
  movedAt: '2026-12-24T05:00:00.000Z',
  byHand: true,
};

let root: Root;
let host: HTMLElement;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => {
    root.unmount();
  });
  host.remove();
  reverse.mockReset();
});

/** What the question says once the server refused the reversal with `refusal`. */
async function refusedWith(refusal: object): Promise<string> {
  reverse.mockResolvedValue({ ok: false, error: 'goods_receipt_moved_on', ...refusal });
  act(() => {
    root.render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
        <ReverseQuestion
          receiptId="r"
          grnNo="SS/GRN/8"
          onClose={vi.fn()}
          onDone={vi.fn()}
          returnFocusTo={() => []}
        />
      </NextIntlClientProvider>,
    );
  });
  await vi.waitFor(async () => {
    await act(() => Promise.resolve());
    expect(document.querySelector('textarea, input')).not.toBeNull();
  });
  const box = document.querySelector<HTMLTextAreaElement>('textarea');
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(
      box,
      'Counted wrong',
    );
    box?.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => {
    [...document.querySelectorAll('button')]
      .find((b) => b.textContent === words.reverseConfirm)
      ?.click();
    await Promise.resolve();
  });
  await vi.waitFor(async () => {
    await act(() => Promise.resolve());
    expect(document.querySelector('[role="alert"]')?.textContent).toBeTruthy();
  });
  return document.querySelector('[role="alert"]')?.textContent ?? '';
}

describe('a receipt whose goods moved on', () => {
  it('names the movement to reverse, its goods, its bins and its day', async () => {
    const says = await refusedWith({ movedOn });
    expect(says).toContain(
      '20 metres of Solar cable went from bin A1 to bin B2 on 24-12-2026, after this receipt was saved.',
    );
    expect(says).toContain('Reverse that movement under Stock first, then this receipt.');
  });

  it('asks for an adjustment where nobody can reverse the movement', async () => {
    const says = await refusedWith({
      movedOn: { ...movedOn, to: null, serialNo: 'S-1', byHand: false },
    });
    expect(says).toContain('Solar cable, serial number S-1, left bin A1 on 24-12-2026');
    expect(says).toContain(words.movedOn.byAdjustment);
  });

  it('says the plain sentence to somebody who may not read the stock', async () => {
    expect(await refusedWith({})).toContain(en.errors.goods_receipt_moved_on);
  });
});
