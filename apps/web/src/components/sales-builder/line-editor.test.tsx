import type { QuoteChoiceDto, QuoteLineDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { lineOf, type DraftLine } from './draft-lines';
import { LineEditor } from './line-editor';

const choice = (over: Partial<QuoteChoiceDto> = {}): QuoteChoiceDto => ({
  kind: 'item',
  id: '01990000-0000-7000-8000-000000000001',
  sku: 'PMP-05',
  name: 'Pump 5 HP',
  unit: 'nos',
  price: '12000.00',
  ...over,
});
const answered = (unitPrice: string) =>
  ({ unitPrice, taxableValue: '25000.00' }) as unknown as QuoteLineDto;

function drawn(line: DraftLine, { answer }: { answer?: QuoteLineDto } = {}) {
  const html = renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en}>
      <LineEditor
        form="f"
        line={line}
        worksContractOffered
        checked={false}
        answer={answer}
        stock={undefined}
        old={false}
        onChange={vi.fn()}
        onRemove={vi.fn()}
      />
    </NextIntlClientProvider>,
  );
  return { html, text: html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ') };
}

describe('the price of a line', () => {
  it('is the one its amount is of, and says that it changed since the item was added', () => {
    const { text } = drawn(lineOf(1, choice(), '2'), { answer: answered('12500.00') });
    expect(text).toContain('The price changed from ₹12,000.00 to ₹12,500.00 since you added it.');
    // Once in the rate, once in that sentence; the old one only in the sentence.
    expect(text.split('₹12,500.00')).toHaveLength(3);
    expect(text.split('₹12,000.00')).toHaveLength(2);
  });

  it('is said once while it stands', () => {
    for (const answer of [undefined, answered('12000')]) {
      expect(
        drawn(lineOf(1, choice(), '2'), answer === undefined ? {} : { answer }).text,
      ).not.toContain('The price changed');
    }
  });
});

describe('the switch for supply and installation as one job', () => {
  it('is on for a kit and off for an item', () => {
    expect(drawn(lineOf(1, choice({ kind: 'kit' }), '1')).html).toMatch(
      /role="switch"[^>]*checked=""/,
    );
    expect(drawn(lineOf(1, choice(), '1')).html).not.toMatch(/role="switch"[^>]*checked=""/);
  });
});
